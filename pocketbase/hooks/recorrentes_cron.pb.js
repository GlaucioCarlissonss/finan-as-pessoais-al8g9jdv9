/**
 * Cron diário de lançamentos recorrentes (03:17 UTC).
 *
 * IDEMPOTÊNCIA (regra do dono, 09/12/2026): "a recorrência não pode gerar de
 * novo o mês que acabou de ser salvo". A chave é `recorrente_id` + o DIA de
 * `data`. Antes de criar, o job pergunta ao banco; se já existe lançamento do
 * modelo naquele dia, NÃO cria e AVANÇA.
 *
 * A pergunta é feita em SQL direto (`count(*)` com `substr(data, 1, 10)`) e não
 * por `findRecordsByFilter`: ali há regra de acesso e conversão de data no meio,
 * e uma data que não casasse criaria a duplicata exatamente no dia que devia ser
 * pulado. O `substr` também deixa a conta independente de fuso e milissegundo.
 *
 * PROVA (09/12/2026, PocketBase 0.36.7 local rodando ESTE arquivo e o hook da
 * coleção, cron disparado por POST /api/crons/gerar-recorrentes duas vezes):
 * mês salvo devido e marcado -> 1 lançamento; o mesmo caso SEM a marca -> 2, que
 * é o defeito que a marca evita. Detalhe em
 * artifacts/entrega-81359-recorrencia-ao-salvar-09-12.md.
 *
 * O arquivo antes se chamava recorrentes_cron.js (sem `.pb.js`) e abria com
 * `load('...')`. O log de crons mostra que o job RODAVA (07, 08 e 09/12, em 1–13 ms)
 * e saía sem gerar nada: as recorrências do dono estavam com proxima_geracao
 * VAZIA, e o filtro `proxima_geracao <= hoje` nunca casa com campo vazio.
 *
 * GERAÇÃO: para cada modelo ativo com proxima_geracao <= hoje, cria os
 * lançamentos devidos em lancamentos_user dentro da JANELA DE MESES do modelo
 * (mes_inicio..mes_fim, inclusive; mes_fim '' = nunca), com catch-up até hoje.
 * Janela terminada = proxima_geracao vazia e o modelo para.
 *
 * JSVM: todo o código fica DENTRO do handler (declarações de nível superior não
 * chegam ao callback) e não se usa `load()` nem `require` — nenhum dos dois
 * funciona neste runtime para arquivos do projeto.
 */
cronAdd('gerar-recorrentes', '17 3 * * *', () => {
  var app = $app

  function mesDeData(iso) {
    return iso ? String(iso).slice(0, 7) : ''
  }
  function dataMeioDia(iso) {
    return iso ? String(iso).slice(0, 10) + ' 12:00:00.000Z' : ''
  }
  function dataNoMes(ano, mes, dia) {
    var ultimoDia = new Date(Date.UTC(ano, mes, 0)).getUTCDate()
    var d = dia > ultimoDia ? ultimoDia : dia
    var m = mes < 10 ? '0' + mes : '' + mes
    var dd = d < 10 ? '0' + d : '' + d
    return ano + '-' + m + '-' + dd
  }
  function avancar(iso, frequencia) {
    var partes = String(iso).slice(0, 10).split('-')
    var ano = parseInt(partes[0], 10)
    var mes = parseInt(partes[1], 10)
    var dia = parseInt(partes[2], 10)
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
  /** Primeira geração não feita dentro da janela; '' quando a janela terminou. */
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

  /**
   * Já existe lançamento DESTE modelo NO dia `dia` (AAAA-MM-DD)?
   * `true` / `false`; `null` quando a consulta falhou (quem chamou não cria).
   */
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
      console.log('cron gerar-recorrentes: conta do dia falhou (' + dia + '): ' + erro)
      return null
    }
  }

  var hoje = new Date().toISOString().slice(0, 10)
  var modelos = []
  try {
    modelos = app.findRecordsByFilter(
      'recorrentes',
      'ativo = true && proxima_geracao <= "' + hoje + ' 23:59:59.000Z"',
      'proxima_geracao',
      500,
      0,
    )
  } catch (erroBusca) {
    console.log('cron gerar-recorrentes: erro ao buscar modelos: ' + erroBusca)
    return
  }
  if (modelos.length === 0) return

  var criados = 0
  var pulados = 0
  for (var i = 0; i < modelos.length; i++) {
    var modelo = modelos[i]
    try {
      var dataInicial = String(modelo.getString('data_inicial') || '').slice(0, 10)
      var mesInicio = String(modelo.getString('mes_inicio') || '') || mesDeData(dataInicial)
      var mesFim = String(modelo.getString('mes_fim') || '')
      var frequencia = String(modelo.getString('frequencia') || '') || 'mensal'
      var ultimo = ultimoGerado(modelo.id)
      var proxima = proximaGeracao(dataInicial, mesInicio, mesFim, ultimo, frequencia)

      var guarda = 0
      while (proxima !== '' && proxima <= hoje && guarda < 400) {
        guarda++
        var existe = existeNoDia(modelo.id, proxima)
        if (existe === null) break // não sei: não cria e não avança (tenta amanhã)
        if (!existe) {
          var registro = new Record(app.findCollectionByNameOrId('lancamentos_user'))
          registro.set('user_id', modelo.getString('user_id'))
          registro.set('data', dataMeioDia(proxima))
          registro.set('descricao', modelo.getString('descricao'))
          registro.set('valor', modelo.getFloat('valor'))
          registro.set('tipo', modelo.getString('tipo'))
          registro.set('recorrente_id', modelo.id)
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

      modelo.set('proxima_geracao', dataMeioDia(proxima))
      if (String(modelo.getString('mes_inicio') || '') === '') modelo.set('mes_inicio', mesInicio)
      app.save(modelo)
    } catch (erroModelo) {
      console.log('cron gerar-recorrentes: erro no modelo ' + modelo.id + ': ' + erroModelo)
    }
  }

  console.log(
    'cron gerar-recorrentes: ' +
      modelos.length +
      ' modelo(s); ' +
      criados +
      ' lançamento(s) criado(s); ' +
      pulados +
      ' já existente(s).',
  )
})
