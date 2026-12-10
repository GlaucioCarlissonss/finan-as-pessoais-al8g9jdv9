/**
 * Geração IMEDIATA ao salvar o modelo recorrente — evento UPDATE.
 *
 * PEDIDO DO DONO (10/12/2026), textual: "Eu não quero esperar o cron de um
 * determinado horário! Eu quero lançar e ele já criar as recorrências".
 *
 * DEFEITO: a geração dependia só do cron das 03:17 UTC; quem criava um modelo
 * com início no mês corrente salvava e esperava a madrugada.
 *
 * CORREÇÃO: ao gravar o modelo, roda a MESMA rotina do cron
 * (`recorrentes_cron.pb.js`): janela mes_inicio..mes_fim, checagem por
 * `recorrente_id` + dia, catch-up até hoje. O cron CONTINUA como rede de
 * segurança para os dias em que o app não é aberto.
 *
 * POR QUE NO EVENTO DE MODELO: ele dispara em qualquer `$app.save` de
 * `recorrentes` — tela, rotas `/backend/v1/api/recorrentes*` e o próprio cron.
 * Um caminho só; nenhum cliente novo escapa da regra.
 *
 * TRÊS TRAVAS CONTRA RECURSÃO (este hook grava o modelo, e gravar dispara
 * este mesmo hook):
 *   1. o modelo SÓ é gravado quando `proxima_geracao` realmente mudou — na
 *      segunda passada nada é devido e nada é gravado, a corrente para;
 *   2. se a checagem do dia falhar, NÃO grava (senão a falha se repetiria em
 *      cada passada, para sempre);
 *   3. pausado (`ativo = false`) e modelo sem data não geram nem gravam.
 *
 * REGRAS QUE NÃO PODEM FALHAR (pedido da DONA, 10/12/2026): só gera o que já
 * venceu (data <= hoje, dentro da janela; mês futuro fica parado); idempotente
 * nos dois sentidos (salvar de novo não duplica; o cron depois não recria o que
 * a gravação criou); a janela e a regra de competência não mudam.
 *
 * PONTO DE PARTIDA — dois defeitos que a prova local pegou (10/12/2026):
 *   1. o cron parte do ÚLTIMO lançamento gerado; aqui isso sozinho duplicaria o
 *      caminho "recorrência ao salvar o lançamento", em que o modelo nasce com
 *      `proxima_geracao` empurrada e o lançamento só recebe `recorrente_id`
 *      depois. Quando a JANELA NÃO MUDOU, nunca andar para trás da gravada;
 *   2. usar essa data sempre quebrava o outro requisito: editar a janela para o
 *      mês atual não gerava nada. Quando a janela MUDA (é o que `original()`
 *      detecta), a conta manda.
 *
 * JSVM: tudo DENTRO do callback (nível superior não chega ao callback) e nenhum
 * `load()`/`require()`. Todo caminho termina em `e.next()`, no `finally`.
 * Prova: `work/81359/rec/prova_local_rec.py` e o laudo da entrega.
 */
onRecordAfterUpdateSuccess((e) => {
  var app = $app

  try {
    function mesDeData(iso) {
      return iso ? String(iso).slice(0, 7) : ''
    }
    function dataMeioDia(iso) {
      return iso ? String(iso).slice(0, 10) + ' 12:00:00.000Z' : ''
    }
    function dataNoMes(ano, mes, dia) {
      var ultimoDia = new Date(Date.UTC(ano, mes, 0)).getUTCDate()
      var d = dia > ultimoDia ? ultimoDia : dia
      return ano + '-' + (mes < 10 ? '0' + mes : mes) + '-' + (d < 10 ? '0' + d : d)
    }
    function avancar(iso, frequencia) {
      var p = String(iso).slice(0, 10).split('-')
      var ano = parseInt(p[0], 10)
      var mes = parseInt(p[1], 10)
      var dia = parseInt(p[2], 10)
      if (frequencia === 'semanal') {
        var d = new Date(Date.UTC(ano, mes - 1, dia))
        d.setUTCDate(d.getUTCDate() + 7)
        return d.toISOString().slice(0, 10)
      }
      if (frequencia === 'anual') {
        ano += 1
      } else {
        mes += 1
        if (mes > 12) {
          mes = 1
          ano += 1
        }
      }
      return dataNoMes(ano, mes, dia)
    }
    /* Próxima geração depois de `ultimo`, dentro da janela; '' = janela acabou. */
    function proximaGeracao(dataInicial, mesInicio, mesFim, ultimo, frequencia) {
      if (!dataInicial) return ''
      var inicio = mesInicio || mesDeData(dataInicial)
      var atual = String(dataInicial).slice(0, 10)
      var limite = String(ultimo || '').slice(0, 10)
      var passos = 0
      while (mesDeData(atual) < inicio) {
        if (++passos > 4000) return ''
        atual = avancar(atual, frequencia)
      }
      while (limite !== '' && atual <= limite) {
        if (++passos > 4000) return ''
        atual = avancar(atual, frequencia)
      }
      if (mesFim && mesDeData(atual) > mesFim) return ''
      return atual
    }
    function ultimoGerado(idModelo) {
      try {
        var achados = app.findRecordsByFilter(
          'lancamentos_user',
          'recorrente_id = "' + idModelo + '"',
          '-data',
          1,
          0,
        )
        return achados.length > 0 ? String(achados[0].getString('data') || '').slice(0, 10) : ''
      } catch (_) {
        return ''
      }
    }
    /* true/false; null quando a consulta falhou (quem chamou não cria nem grava).
       SQL direto como no cron: o filtro do PocketBase passa por regra de acesso
       e por conversão de data, e uma data que não casasse criaria duplicata. */
    function existeNoDia(idModelo, dia) {
      try {
        var linha = new DynamicModel({ n: 0 })
        app
          .db()
          .newQuery(
            'SELECT count(*) AS n FROM lancamentos_user ' +
              'WHERE recorrente_id = {:id} AND substr(data, 1, 10) = {:dia}',
          )
          .bind({ id: String(idModelo), dia: String(dia) })
          .one(linha)
        return Number(linha.n) > 0
      } catch (erro) {
        console.log('[recorrentes] conta do dia falhou (' + dia + '): ' + erro)
        return null
      }
    }

    var idModelo = String(e.record.id || '')
    if (idModelo === '') return

    /* Leitura fresca do banco: e.record é o que o cliente mandou somado ao que
       o hook de request calculou. */
    var modelo = null
    try {
      modelo = app.findRecordById('recorrentes', idModelo)
    } catch (_) {
      modelo = null
    }
    if (!modelo) return
    if (!modelo.getBool('ativo')) return

    var dataInicial = String(modelo.getString('data_inicial') || '').slice(0, 10)
    if (dataInicial === '') return
    var mesInicio = String(modelo.getString('mes_inicio') || '') || mesDeData(dataInicial)
    var mesFim = String(modelo.getString('mes_fim') || '')
    var frequencia = String(modelo.getString('frequencia') || '') || 'mensal'
    var hoje = new Date().toISOString().slice(0, 10)

    /* No UPDATE a janela pode mudar — é o que separa "salvei de novo" de "mudei
       o mês de início para o mês atual". `original()` é o registro como estava
       antes desta gravação. */
    var mudouJanela = false
    try {
      var orig = e.record.original()
      if (orig) {
        mudouJanela =
          String(orig.getString('data_inicial') || '').slice(0, 10) !== dataInicial ||
          String(orig.getString('mes_inicio') || '') !== mesInicio ||
          String(orig.getString('mes_fim') || '') !== mesFim ||
          String(orig.getString('frequencia') || '') !== frequencia
      }
    } catch (_) {
      mudouJanela = false
    }

    var ultimo = ultimoGerado(idModelo)
    var proxima = proximaGeracao(dataInicial, mesInicio, mesFim, ultimo, frequencia)
    var gravada = String(modelo.getString('proxima_geracao') || '').slice(0, 10)
    if (!mudouJanela && gravada !== '' && (proxima === '' || gravada > proxima)) {
      proxima = gravada
    }

    var criados = 0
    var pulados = 0
    var falhouConta = false
    var guarda = 0

    while (proxima !== '' && proxima <= hoje && guarda < 400) {
      guarda++
      var existe = existeNoDia(idModelo, proxima)
      if (existe === null) {
        falhouConta = true
        break
      }
      if (!existe) {
        var registro = new Record(app.findCollectionByNameOrId('lancamentos_user'))
        registro.set('user_id', modelo.getString('user_id'))
        registro.set('data', dataMeioDia(proxima))
        registro.set('descricao', modelo.getString('descricao'))
        registro.set('valor', modelo.getFloat('valor'))
        registro.set('tipo', modelo.getString('tipo'))
        registro.set('recorrente_id', idModelo)
        var categoriaId = modelo.getString('categoria_id')
        if (categoriaId !== '') registro.set('categoria_id', categoriaId)
        var contaId = modelo.getString('conta_id')
        if (contaId !== '') registro.set('conta_id', contaId)
        var cartaoId = modelo.getString('cartao_id')
        if (cartaoId !== '') registro.set('cartao_id', cartaoId)
        app.save(registro)
        criados++
      } else {
        pulados++
      }
      ultimo = proxima
      proxima = proximaGeracao(dataInicial, mesInicio, mesFim, ultimo, frequencia)
    }

    /* GRAVA SÓ SE MUDOU (trava 1) e nunca quando a conta do dia falhou (trava 2). */
    var desejada = String(proxima || '').slice(0, 10)
    var mesVazio = String(modelo.getString('mes_inicio') || '') === ''
    if (!falhouConta && (gravada !== desejada || mesVazio)) {
      if (mesVazio) modelo.set('mes_inicio', mesInicio)
      modelo.set('proxima_geracao', dataMeioDia(proxima))
      app.save(modelo)
    }

    if (criados > 0 || pulados > 0 || falhouConta) {
      console.log(
        '[recorrentes] ao salvar (update) ' +
          idModelo +
          ': ' +
          criados +
          ' criado(s); ' +
          pulados +
          ' já existente(s); próxima ' +
          (desejada || 'janela encerrada') +
          (falhouConta ? ' (conta do dia falhou: NÃO avançou)' : ''),
      )
    }
  } catch (erro) {
    /* O salvamento NUNCA falha por causa da geração: o cron é a rede de
       segurança. Sem este catch, o erro derrubaria a resposta de um save que já
       foi para o banco. */
    console.log(
      '[recorrentes] geração ao salvar (update) falhou em ' + String(e.record.id) + ': ' + erro,
    )
  } finally {
    /* Todo caminho passa por aqui: sem e.next() os outros hooks after-success
       (inclusive o realtime das telas abertas) não rodam. */
    e.next()
  }
}, 'recorrentes')
