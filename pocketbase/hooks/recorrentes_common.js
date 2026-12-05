/**
 * Utilidades dos modelos de lançamentos recorrentes (coleção recorrentes).
 * Carregado por recorrentes_api.js via load('recorrentes_common.js') —
 * no JSVM, símbolos de nível superior do próprio arquivo não são visíveis
 * dentro dos callbacks das rotas; só os de arquivos carregados com load().
 */

var COLECAO_RECORRENTES = 'recorrentes'
var FREQUENCIAS_RECORRENTE = ['semanal', 'mensal', 'anual']
var TIPOS_RECORRENTE = ['receita', 'despesa']

/**
 * Valida o corpo de um modelo recorrente.
 * Obrigatórios: descricao (string), valor (número > 0), data (AAAA-MM-DD),
 * frequencia (semanal|mensal|anual). Opcionais: tipo, categoria, fonteId,
 * cartaoId, ativo.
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
  if (body && body.ativo !== undefined && body.ativo !== null) {
    dados.ativo = body.ativo === true
  }

  return { ok: true, dados: dados }
}

/**
 * Monta um registro de recorrente a partir dos dados validados,
 * resolvendo fonteId -> conta_id, categoria -> categoria_id e cartaoId.
 * proxima_geracao começa em data_inicial (o cron diário avança daí).
 * Retorna { ok: true, registro } ou { ok: false, mensagem }.
 */
function montarRecorrente(app, dados, usuarioId) {
  var modelo = new Record(app.findCollectionByNameOrId(COLECAO_RECORRENTES))

  modelo.set('user_id', usuarioId)
  modelo.set('descricao', dados.descricao)
  modelo.set('valor', dados.valor)
  modelo.set('data_inicial', dados.data)
  modelo.set('proxima_geracao', dados.data)
  if (dados.frequencia) {
    modelo.set('frequencia', dados.frequencia)
  }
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
 */
function aplicarAtualizacaoRecorrente(app, registro, body) {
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
    registro.set('data_inicial', String(body.data))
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

  return null
}
