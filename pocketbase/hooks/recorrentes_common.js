/**
 * Utilidades dos modelos de lançamentos recorrentes (coleção recorrentes).
 * Carregado por recorrentes_api.js, recorrentes_colecao.pb.js e
 * recorrentes_prova.pb.js via load(...) — no JSVM, símbolos de nível superior
 * do próprio arquivo não são visíveis dentro dos callbacks; só os de arquivos
 * carregados com load().
 *
 * REGRA DE GERAÇÃO (ordem do dono, 09/12/2026):
 * o modelo tem uma JANELA DE MESES — `mes_inicio` e `mes_fim` ('' = nunca
 * termina), inclusive nos dois. `data_inicial` guarda o dia do lançamento.
 * A próxima geração é sempre a primeira data da janela que ainda não foi
 * gerada; se a janela terminou, não há próxima (campo vazio) e o modelo para.
 */

var COLECAO_RECORRENTES = 'recorrentes'
var COLECAO_LANCAMENTOS_RECORRENTE = 'lancamentos_user'
var FREQUENCIAS_RECORRENTE = ['semanal', 'mensal', 'anual']
var TIPOS_RECORRENTE = ['receita', 'despesa']

/**
 * Valida o corpo de um modelo recorrente.
 * Obrigatórios: descricao (string), valor (número > 0), data (AAAA-MM-DD),
 * frequencia (semanal|mensal|anual). Opcionais: tipo, categoria, fonteId,
 * cartaoId, ativo, mesInicio, mesFim.
 * Retorna { ok: true, dados } ou { ok: false, mensagem }.
 */
function validarRecorrente(body, obrigatorio) {
  var faltando = []

  var descricao =
    body && body.descricao !== undefined && body.descricao !== null ? String(body.descricao) : ''
  if (obrigatorio && descricao.trim() === '') {
    faltando.push('descricao')
  }

  var valor = body ? body.valor : undefined
  if (obrigatorio && (typeof valor !== 'number' || isNaN(valor) || valor <= 0)) {
    faltando.push('valor')
  }

  var data = body && body.data !== undefined && body.data !== null ? String(body.data) : ''
  if (obrigatorio && data.trim() === '') {
    faltando.push('data')
  }

  var frequencia =
    body && body.frequencia !== undefined && body.frequencia !== null ? String(body.frequencia) : ''
  if (obrigatorio && frequencia.trim() === '') {
    faltando.push('frequencia')
  }

  if (faltando.length > 0) {
    return {
      ok: false,
      mensagem: 'Campos obrigatórios ausentes ou inválidos: ' + faltando.join(', ') + '.',
    }
  }

  var dados = {}
  if (descricao !== '') {
    dados.descricao = descricao
  }
  if (typeof valor === 'number' && !isNaN(valor) && valor > 0) {
    dados.valor = valor
  }
  if (data !== '') {
    dados.data = data
  }
  if (frequencia !== '') {
    if (FREQUENCIAS_RECORRENTE.indexOf(frequencia) === -1) {
      return {
        ok: false,
        mensagem: 'O campo frequencia deve ser um dos valores: semanal, mensal, anual.',
      }
    }
    dados.frequencia = frequencia
  }

  if (body && body.tipo !== undefined && body.tipo !== null && String(body.tipo).trim() !== '') {
    var tipo = String(body.tipo)
    if (TIPOS_RECORRENTE.indexOf(tipo) === -1) {
      return {
        ok: false,
        mensagem: 'O campo tipo deve ser um dos valores: receita, despesa.',
      }
    }
    dados.tipo = tipo
  }
  if (
    body &&
    body.categoria !== undefined &&
    body.categoria !== null &&
    String(body.categoria) !== ''
  ) {
    dados.categoria = String(body.categoria)
  }
  if (body && body.fonteId !== undefined && body.fonteId !== null && String(body.fonteId) !== '') {
    dados.fonteId = String(body.fonteId)
  }
  if (
    body &&
    body.cartaoId !== undefined &&
    body.cartaoId !== null &&
    String(body.cartaoId) !== ''
  ) {
    dados.cartaoId = String(body.cartaoId)
  }
  if (body && body.mesInicio !== undefined && body.mesInicio !== null) {
    dados.mesInicio = String(body.mesInicio).trim()
  }
  if (body && body.mesFim !== undefined && body.mesFim !== null) {
    dados.mesFim = String(body.mesFim).trim()
  }
  if (body && body.ativo !== undefined && body.ativo !== null) {
    dados.ativo = body.ativo === true
  }

  // Janela de meses: vazio no início = mês de data_inicial; vazio no fim = nunca.
  if (!janelaValida(dados.mesInicio || '', dados.mesFim || '')) {
    return {
      ok: false,
      mensagem:
        'Janela de meses inválida: use AAAA-MM no início e no fim, e o fim não pode ser anterior ao início.',
    }
  }

  return { ok: true, dados: dados }
}

/**
 * Monta um registro de recorrente a partir dos dados validados,
 * resolvendo fonteId -> conta_id, categoria -> categoria_id e cartaoId.
 * data_inicial e proxima_geracao saem daqui SEMPRE preenchidas: a próxima
 * geração é a primeira data da janela (o cron avança daí).
 * Retorna { ok: true, registro } ou { ok: false, mensagem }.
 */
function montarRecorrente(app, dados, usuarioId) {
  var modelo = new Record(app.findCollectionByNameOrId(COLECAO_RECORRENTES))

  var frequencia = dados.frequencia || 'mensal'
  var mesInicio = dados.mesInicio || mesDeData(dados.data)
  var mesFim = dados.mesFim || ''
  var primeira = proximaGeracao(dados.data, mesInicio, mesFim, '', frequencia)

  modelo.set('user_id', usuarioId)
  modelo.set('descricao', dados.descricao)
  modelo.set('valor', dados.valor)
  modelo.set('data_inicial', dataMeioDia(dados.data))
  modelo.set('proxima_geracao', dataMeioDia(primeira))
  modelo.set('frequencia', frequencia)
  modelo.set('mes_inicio', mesInicio)
  modelo.set('mes_fim', mesFim)
  if (dados.tipo) {
    modelo.set('tipo', dados.tipo)
  }
  if (dados.ativo !== undefined) {
    modelo.set('ativo', dados.ativo)
  } else {
    modelo.set('ativo', true)
  }

  if (dados.fonteId) {
    var conta = buscarPorId(app, COLECAO_CONTAS, dados.fonteId)
    if (!conta) {
      return { ok: false, mensagem: 'A fonte (conta) informada não existe: ' + dados.fonteId + '.' }
    }
    modelo.set('conta_id', conta.id)
  }

  if (dados.categoria) {
    var categoria = buscarPorId(app, COLECAO_CATEGORIAS, dados.categoria)
    if (!categoria) {
      return {
        ok: false,
        mensagem: 'A categoria informada não existe: ' + dados.categoria + '.',
      }
    }
    modelo.set('categoria_id', categoria.id)
  }

  if (dados.cartaoId) {
    var cartao = buscarPorId(app, 'cartoes_fatura', dados.cartaoId)
    if (!cartao) {
      return {
        ok: false,
        mensagem: 'O cartão informado não existe: ' + dados.cartaoId + '.',
      }
    }
    modelo.set('cartao_id', cartao.id)
  }

  return { ok: true, registro: modelo }
}

/**
 * Aplica no registro os campos enviados na atualização (todos opcionais;
 * relações com string vazia limpam o campo). Devolve mensagem de erro ou null.
 * Quando data_inicial, frequência, mês de início ou mês de fim mudam, a
 * proxima_geracao é RECALCULADA a partir do último lançamento já gerado.
 */
function aplicarAtualizacaoRecorrente(app, registro, body) {
  var regraMudou = false

  if (
    body.descricao !== undefined &&
    body.descricao !== null &&
    String(body.descricao).trim() !== ''
  ) {
    registro.set('descricao', String(body.descricao))
  }
  if (body.valor !== undefined && body.valor !== null) {
    if (typeof body.valor !== 'number' || isNaN(body.valor) || body.valor <= 0) {
      return 'O campo valor deve ser um número maior que zero.'
    }
    registro.set('valor', body.valor)
  }
  if (body.data !== undefined && body.data !== null && String(body.data).trim() !== '') {
    registro.set('data_inicial', dataMeioDia(String(body.data).trim()))
    regraMudou = true
  }
  if (
    body.frequencia !== undefined &&
    body.frequencia !== null &&
    String(body.frequencia).trim() !== ''
  ) {
    var frequencia = String(body.frequencia)
    if (FREQUENCIAS_RECORRENTE.indexOf(frequencia) === -1) {
      return 'O campo frequencia deve ser um dos valores: semanal, mensal, anual.'
    }
    registro.set('frequencia', frequencia)
    regraMudou = true
  }
  if (body.tipo !== undefined && body.tipo !== null && String(body.tipo).trim() !== '') {
    var tipo = String(body.tipo)
    if (TIPOS_RECORRENTE.indexOf(tipo) === -1) {
      return 'O campo tipo deve ser um dos valores: receita, despesa.'
    }
    registro.set('tipo', tipo)
  }
  if (body.ativo !== undefined && body.ativo !== null) {
    registro.set('ativo', body.ativo === true)
  }

  if (body.mesInicio !== undefined && body.mesInicio !== null) {
    var janelaInicio = String(body.mesInicio).trim()
    var janelaFim =
      body.mesFim !== undefined && body.mesFim !== null
        ? String(body.mesFim).trim()
        : registro.getString('mes_fim')
    if (!janelaValida(janelaInicio, janelaFim)) {
      return 'Janela de meses inválida: use AAAA-MM no início e no fim, e o fim não pode ser anterior ao início.'
    }
    registro.set('mes_inicio', janelaInicio)
    registro.set('mes_fim', janelaFim)
    regraMudou = true
  } else if (body.mesFim !== undefined && body.mesFim !== null) {
    var soFim = String(body.mesFim).trim()
    if (!janelaValida(registro.getString('mes_inicio'), soFim)) {
      return 'Janela de meses inválida: use AAAA-MM no início e no fim, e o fim não pode ser anterior ao início.'
    }
    registro.set('mes_fim', soFim)
    regraMudou = true
  }

  if (body.fonteId !== undefined && body.fonteId !== null) {
    if (String(body.fonteId).trim() === '') {
      registro.set('conta_id', '')
    } else {
      var conta = buscarPorId(app, COLECAO_CONTAS, String(body.fonteId))
      if (!conta) {
        return 'A fonte (conta) informada não existe: ' + String(body.fonteId) + '.'
      }
      registro.set('conta_id', conta.id)
    }
  }

  if (body.categoria !== undefined && body.categoria !== null) {
    if (String(body.categoria).trim() === '') {
      registro.set('categoria_id', '')
    } else {
      var categoria = buscarPorId(app, COLECAO_CATEGORIAS, String(body.categoria))
      if (!categoria) {
        return 'A categoria informada não existe: ' + String(body.categoria) + '.'
      }
      registro.set('categoria_id', categoria.id)
    }
  }

  if (body.cartaoId !== undefined && body.cartaoId !== null) {
    if (String(body.cartaoId).trim() === '') {
      registro.set('cartao_id', '')
    } else {
      var cartao = buscarPorId(app, 'cartoes_fatura', String(body.cartaoId))
      if (!cartao) {
        return 'O cartão informado não existe: ' + String(body.cartaoId) + '.'
      }
      registro.set('cartao_id', cartao.id)
    }
  }

  if (regraMudou) {
    recalcularProximaGeracao(app, registro)
  }

  return null
}

/* ---- Janela de meses (mês de início e mês de fim) e próxima geração ------- */

/** 'AAAA-MM' de uma data 'AAAA-MM-DD...' ('' quando vazia). */
function mesDeData(iso) {
  return iso ? String(iso).slice(0, 7) : ''
}

/**
 * Data do PocketBase a partir de 'AAAA-MM-DD', SEMPRE ao meio-dia UTC:
 * meia-noite UTC volta um dia em fuso negativo (Brasil).
 */
function dataMeioDia(iso) {
  return iso ? String(iso).slice(0, 10) + ' 12:00:00.000Z' : ''
}

/** 'AAAA-MM-DD' de ano/mês/dia, com o dia limitado ao último dia do mês. */
function dataNoMes(ano, mes, dia) {
  var ultimoDia = new Date(Date.UTC(ano, mes, 0)).getUTCDate()
  var d = dia > ultimoDia ? ultimoDia : dia
  var m = mes < 10 ? '0' + mes : '' + mes
  var dd = d < 10 ? '0' + d : '' + d
  return ano + '-' + m + '-' + dd
}

/**
 * Avança uma data 'AAAA-MM-DD' conforme a frequência.
 * semanal: +7 dias; mensal: +1 mês (dia limitado ao último do mês);
 * anual: +1 ano (29/fev vira 28/fev). Qualquer outro valor: +1 mês.
 */
function avancarDataISO(iso, frequencia) {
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

/**
 * Primeira geração que ainda NÃO foi feita, dentro da janela de meses
 * [mesInicio, mesFim] — inclusive nos dois; mesFim '' = sem limite.
 *
 * - nunca antes de data_inicial (o dia do lançamento é o dela);
 * - pula tudo o que já foi gerado (`ultimo`, '' quando nada);
 * - devolve '' quando a janela já terminou: não há mais o que gerar.
 */
function proximaGeracao(dataInicial, mesInicio, mesFim, ultimo, frequencia) {
  if (!dataInicial) {
    return ''
  }
  var inicio = mesInicio || mesDeData(dataInicial)
  var atual = String(dataInicial).slice(0, 10)
  var limite = String(ultimo || '').slice(0, 10)
  var passos = 0
  while (mesDeData(atual) < inicio) {
    if (++passos > 4000) {
      return ''
    }
    atual = avancarDataISO(atual, frequencia)
  }
  while (limite !== '' && atual <= limite) {
    if (++passos > 4000) {
      return ''
    }
    atual = avancarDataISO(atual, frequencia)
  }
  if (mesFim && mesDeData(atual) > mesFim) {
    return ''
  }
  return atual
}

/** Janela válida: meses AAAA-MM (vazios permitidos) e fim nunca antes do início. */
function janelaValida(mesInicio, mesFim) {
  var formato = /^\d{4}-(0[1-9]|1[0-2])$/
  if (mesInicio && !formato.test(mesInicio)) {
    return false
  }
  if (mesFim && !formato.test(mesFim)) {
    return false
  }
  if (mesInicio && mesFim && mesFim < mesInicio) {
    return false
  }
  return true
}

/** Janela do modelo, com o mês de início caindo para o mês de data_inicial. */
function janelaDoModelo(registro) {
  var dataInicial = String(registro.getString('data_inicial') || '').slice(0, 10)
  return {
    dataInicial: dataInicial,
    mesInicio: String(registro.getString('mes_inicio') || '') || mesDeData(dataInicial),
    mesFim: String(registro.getString('mes_fim') || ''),
    frequencia: String(registro.getString('frequencia') || '') || 'mensal',
  }
}

/** Data ('AAAA-MM-DD') do último lançamento gerado por este modelo ('' nada). */
function ultimaGeracaoDoModelo(app, idModelo) {
  try {
    var achados = app.findRecordsByFilter(
      COLECAO_LANCAMENTOS_RECORRENTE,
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
 * Recalcula `proxima_geracao` do registro a partir da janela e do último
 * lançamento já gerado. Não salva — quem chama decide (o hook e a rota salvam).
 * Devolve a data 'AAAA-MM-DD' calculada ('' = janela terminou).
 */
function recalcularProximaGeracao(app, registro) {
  var j = janelaDoModelo(registro)
  var ultimo = ultimaGeracaoDoModelo(app, registro.id)
  var proxima = proximaGeracao(j.dataInicial, j.mesInicio, j.mesFim, ultimo, j.frequencia)
  registro.set('mes_inicio', j.mesInicio)
  registro.set('mes_fim', j.mesFim)
  registro.set('proxima_geracao', dataMeioDia(proxima))
  return proxima
}

/** Já existe lançamento gerado deste modelo nesta data? */
function lancamentoDoModeloExiste(app, idModelo, dataISO) {
  var filtro =
    'recorrente_id = "' +
    idModelo +
    '" && data >= "' +
    dataISO +
    ' 00:00:00.000Z" && data <= "' +
    dataISO +
    ' 23:59:59.000Z"'
  try {
    return app.findRecordsByFilter(COLECAO_LANCAMENTOS_RECORRENTE, filtro, '', 1, 0).length > 0
  } catch (_) {
    return false
  }
}

/** Cria o lançamento do modelo para a data indicada (meio-dia UTC). */
function criarLancamentoDoModelo(app, modelo, dataISO) {
  var registro = new Record(app.findCollectionByNameOrId(COLECAO_LANCAMENTOS_RECORRENTE))
  registro.set('user_id', modelo.getString('user_id'))
  registro.set('data', dataMeioDia(dataISO))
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

/**
 * Gera os lançamentos devidos até `hoje` ('AAAA-MM-DD') para UM modelo.
 * Idempotente: não cria duas vezes para a mesma data (checagem + índice).
 * Devolve { criados, proxima, ultimo } — proxima '' = janela terminou.
 * NÃO salva o modelo; o chamador grava `proxima_geracao`.
 */
function gerarDevidos(app, modelo, hoje) {
  var j = janelaDoModelo(modelo)
  var ultimo = ultimaGeracaoDoModelo(app, modelo.id)
  var proxima = proximaGeracao(j.dataInicial, j.mesInicio, j.mesFim, ultimo, j.frequencia)
  var criados = 0
  var guarda = 0
  while (proxima !== '' && proxima <= hoje && guarda < 400) {
    guarda++
    if (!lancamentoDoModeloExiste(app, modelo.id, proxima)) {
      criarLancamentoDoModelo(app, modelo, proxima)
      criados++
    }
    ultimo = proxima
    proxima = proximaGeracao(j.dataInicial, j.mesInicio, j.mesFim, ultimo, j.frequencia)
  }
  return { criados: criados, proxima: proxima, ultimo: ultimo }
}
