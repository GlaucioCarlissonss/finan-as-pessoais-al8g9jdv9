/**
 * Cron diário de lançamentos recorrentes.
 *
 * Varre a coleção recorrentes (ativo = true e proxima_geracao <= hoje) e, para
 * cada modelo, cria o lançamento em lancamentos_user com os dados do modelo
 * (data = proxima_geracao, recorrente_id = id do modelo), avançando
 * proxima_geracao conforme a frequência até alcançar hoje (catch-up).
 *
 * IDEMPOTÊNCIA: antes de criar, verifica se já existe lançamento com
 * recorrente_id = modelo E data = proxima_geracao; se existir, só avança.
 * Há também um índice único (recorrente_id, data) em lancamentos_user como
 * segunda barreira contra duplicidade.
 *
 * IMPORTANTE (JSVM): o handler do cron roda em outro executor, sem acesso a
 * variáveis de fora — todo o código fica dentro do handler, usando $app.
 */

cronAdd('gerar-recorrentes', '17 3 * * *', () => {
  var app = $app

  // "AAAA-MM-DD" de hoje (UTC).
  function hojeISO() {
    return new Date().toISOString().slice(0, 10)
  }

  /** Parte "AAAA-MM-DD" de uma data (aceita ISO ou "AAAA-MM-DD HH:mm:ss.SSSZ"). */
  function paraISO(data) {
    return String(data).slice(0, 10)
  }

  /** "AAAA-MM-DD" a partir de ano/mes/dia (com dois dígitos). */
  function formatar(ano, mes, dia) {
    var m = mes < 10 ? '0' + mes : '' + mes
    var d = dia < 10 ? '0' + dia : '' + dia
    return ano + '-' + m + '-' + d
  }

  /**
   * Avança uma data "AAAA-MM-DD" conforme a frequência.
   * semanal: +7 dias; mensal: +1 mês (dia limitado ao último do mês);
   * anual: +1 ano (29/fev vira 28/fev). Qualquer outro valor: +1 mês.
   */
  function avancarData(iso, frequencia) {
    var partes = iso.split('-')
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
    var ultimoDia = new Date(Date.UTC(ano, mes, 0)).getUTCDate()
    if (dia > ultimoDia) {
      dia = ultimoDia
    }
    return formatar(ano, mes, dia)
  }

  /** Já existe lançamento gerado deste modelo nesta data? */
  function lancamentoExiste(idModelo, dataISO) {
    var filtro =
      'recorrente_id = "' +
      idModelo +
      '" && data >= "' +
      dataISO +
      ' 00:00:00.000Z" && data <= "' +
      dataISO +
      ' 23:59:59.000Z"'
    try {
      return app.findRecordsByFilter('lancamentos_user', filtro, '', 1, 0).length > 0
    } catch (_) {
      return false
    }
  }

  /** Cria o lançamento do modelo para a data indicada. */
  function criarLancamento(modelo, dataISO) {
    var registro = new Record(app.findCollectionByNameOrId('lancamentos_user'))
    registro.set('user_id', modelo.getString('user_id'))
    registro.set('data', dataISO)
    registro.set('descricao', modelo.getString('descricao'))
    registro.set('valor', modelo.getFloat('valor'))
    registro.set('tipo', modelo.getString('tipo'))
    registro.set('recorrente_id', modelo.id)
    var categoriaId = modelo.getString('categoria_id')
    if (categoriaId !== '') {
      registro.set('categoria_id', categoriaId)
    }
    var contaId = modelo.getString('conta_id')
    if (contaId !== '') {
      registro.set('conta_id', contaId)
    }
    var cartaoId = modelo.getString('cartao_id')
    if (cartaoId !== '') {
      registro.set('cartao_id', cartaoId)
    }
    app.save(registro)
  }

  var hoje = hojeISO()
  var filtro = 'ativo = true && proxima_geracao <= "' + hoje + ' 23:59:59.000Z"'
  var modelos = []
  try {
    modelos = app.findRecordsByFilter('recorrentes', filtro, 'proxima_geracao', 500, 0)
  } catch (erroBusca) {
    console.log('cron gerar-recorrentes: erro ao buscar modelos: ' + erroBusca)
    return
  }

  if (modelos.length === 0) {
    return
  }

  var criados = 0
  var avancados = 0
  for (var i = 0; i < modelos.length; i++) {
    var modelo = modelos[i]
    // try/catch POR MODELO: um erro não para os demais.
    try {
      var frequencia = modelo.getString('frequencia')
      var proxima = paraISO(modelo.getDateTime('proxima_geracao'))
      var guarda = 0
      while (proxima <= hoje && guarda < 400) {
        guarda++
        if (!lancamentoExiste(modelo.id, proxima)) {
          try {
            criarLancamento(modelo, proxima)
            criados++
          } catch (erroCriar) {
            console.log(
              'cron gerar-recorrentes: erro ao criar lançamento do modelo ' +
                modelo.id +
                ' em ' +
                proxima +
                ': ' +
                erroCriar,
            )
          }
        }
        proxima = avancarData(proxima, frequencia)
        avancados++
      }
      modelo.set('proxima_geracao', proxima)
      try {
        app.save(modelo)
      } catch (erroSalvar) {
        console.log(
          'cron gerar-recorrentes: erro ao salvar modelo ' + modelo.id + ': ' + erroSalvar,
        )
      }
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
      avancados +
      ' geração(ões) avançada(s).',
  )
})
