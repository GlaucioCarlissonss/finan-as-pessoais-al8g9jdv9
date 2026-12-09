/**
 * Cron diário de lançamentos recorrentes (03:17 UTC).
 *
 * O arquivo antes se chamava recorrentes_cron.js (sem `.pb.js`) e abria com
 * `load('...')`. O log de crons mostra que o job RODAVA (07, 08 e 09/12, em 1–13 ms)
 * e saía sem gerar nada: as recorrências do dono estavam com proxima_geracao
 * VAZIA, e o filtro `proxima_geracao <= hoje` nunca casa com campo vazio. A
 * regra agora vive dentro do handler, sem load/require (nenhum dos dois carrega
 * arquivo do projeto neste runtime — medido em 09/12/2026).
 *
 * GERAÇÃO: para cada modelo ativo com proxima_geracao <= hoje, cria os
 * lançamentos devidos em lancamentos_user dentro da JANELA DE MESES do modelo
 * (mes_inicio..mes_fim, inclusive; mes_fim '' = nunca), com catch-up até hoje.
 * Janela terminada = proxima_geracao vazia e o modelo para.
 *
 * IDEMPOTÊNCIA: não cria duas vezes para a mesma data (checagem por
 * recorrente_id + data; o cálculo parte sempre do último já gerado).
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
        var existe = false
        try {
          existe =
            app.findRecordsByFilter(
              'lancamentos_user',
              'recorrente_id = "' +
                modelo.id +
                '" && data >= "' +
                proxima +
                ' 00:00:00.000Z" && data <= "' +
                proxima +
                ' 23:59:59.000Z"',
              '',
              1,
              0,
            ).length > 0
        } catch (_) {
          existe = false
        }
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
      ' lançamento(s) criado(s).',
  )
})
