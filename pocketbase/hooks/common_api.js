/**
 * Utilidades compartilhadas da API REST (/backend/v1/api/) para N8N.
 * Cada arquivo de rota carrega este arquivo via load('common_api.js').
 */

var API_BASE_PATH = '/backend/v1/api/'

var COLECAO_LANCAMENTOS = 'lancamentos_user'
var COLECAO_CONTAS = 'contas'
var COLECAO_CATEGORIAS = 'categorias_user'

/** Mapa { id: nome } das contas referenciadas pelos lançamentos listados. */
function carregarNomesContas(app, registros) {
  var nomes = {}
  var vistos = {}
  for (var i = 0; i < registros.length; i++) {
    var contaId = ''
    try {
      contaId = registros[i].getString('conta_id') || ''
    } catch (_) {
      contaId = ''
    }
    if (contaId === '' || vistos[contaId]) {
      continue
    }
    vistos[contaId] = true
    var conta = buscarPorId(app, COLECAO_CONTAS, contaId)
    if (conta) {
      nomes[contaId] = conta.getString('nome')
    }
  }
  return nomes
}

/** Nome de uma conta pelo id (string vazia quando não existe). */
function nomeConta(app, contaId) {
  if (!contaId) {
    return ''
  }
  var conta = buscarPorId(app, COLECAO_CONTAS, contaId)
  return conta ? conta.getString('nome') : ''
}

/**
 * Primeiro usuário do banco — dono dos registros criados via API
 * (as coleções exigem user_id e a API do N8N não tem sessão de usuário).
 */
function primeiroUsuario(app) {
  try {
    var users = app.findRecordsByFilter('users', '', 'created', 1, 0)
    return users.length > 0 ? users[0] : null
  } catch (_) {
    return null
  }
}

function responderJson(e, status, corpo) {
  return e.json(status, corpo)
}

function respostaOk(e, status, data, extra) {
  var corpo = { success: true, data: data }
  if (extra) {
    for (var chave in extra) {
      if (Object.prototype.hasOwnProperty.call(extra, chave)) {
        corpo[chave] = extra[chave]
      }
    }
  }
  return responderJson(e, status, corpo)
}

function respostaErro(e, status, mensagem) {
  return responderJson(e, status, { success: false, error: mensagem })
}

/**
 * Autenticação por chave de API.
 * A chave esperada vem do secret API_N8N_KEY, lido por nome (nunca hardcode).
 * Se o secret não existir ou o header x-api-key não bater, retorna 401.
 * Retorna true quando autenticado; quando não, já escreve a resposta 401.
 */
function autenticar(e) {
  var chaveEsperada = ''
  try {
    chaveEsperada = $os.getenv('API_N8N_KEY') || ''
  } catch (_) {
    chaveEsperada = ''
  }

  var chaveRecebida = ''
  try {
    chaveRecebida = e.request.header.get('x-api-key') || ''
  } catch (_) {
    chaveRecebida = ''
  }

  if (chaveEsperada === '' || chaveRecebida === '' || chaveRecebida !== chaveEsperada) {
    respostaErro(e, 401, 'Chave de API inválida ou ausente.')
    return false
  }
  return true
}

/** Lê o body JSON da requisição (objeto simples). */
function lerBody(e) {
  try {
    var info = e.requestInfo()
    var body = info && info.body
    if (body && typeof body === 'object') {
      return body
    }
  } catch (_) {}
  return {}
}

/** Lê o valor de um query param (string vazia quando ausente). */
function queryParam(e, nome) {
  try {
    var valor = e.request.url.query().get(nome)
    return valor === null || valor === undefined ? '' : String(valor)
  } catch (_) {
    return ''
  }
}

/** Limita um inteiro entre mínimo e máximo (fallback no padrão). */
function limitarInt(valor, padrao, minimo, maximo) {
  var n = parseInt(valor, 10)
  if (isNaN(n) || n < minimo) {
    n = padrao
  }
  if (n > maximo) {
    n = maximo
  }
  return n
}

/**
 * URL base para montar links de arquivos (…/api/files/).
 * Usa PB_INSTANCE_URL quando existir; cai para SITE_URL e, por fim,
 * devolve caminho relativo.
 */
function urlBaseArquivos() {
  var base = ''
  try {
    base = $os.getenv('PB_INSTANCE_URL') || ''
  } catch (_) {
    base = ''
  }
  if (base === '') {
    try {
      base = $os.getenv('SITE_URL') || ''
    } catch (_) {
      base = ''
    }
  }
  base = String(base).replace(/\/+$/, '')
  return base + '/api/files/'
}

/**
 * Dados do anexo de um lançamento, para as respostas da API.
 * Retorna { nome, url } — nome/arquivo do PocketBase ou anexo_url (URL externa,
 * que tem prioridade na exibição). Campos vazios quando o lançamento não tem anexo.
 */
function dadosAnexo(registro) {
  var resultado = { nome: '', url: '' }
  try {
    var urlExterna = registro.getString('anexo_url') || ''
    var arquivo = registro.getString('anexo') || ''
    if (urlExterna !== '') {
      resultado.nome = urlExterna
      resultado.url = urlExterna
    } else if (arquivo !== '') {
      resultado.nome = arquivo
      resultado.url =
        urlBaseArquivos() + COLECAO_LANCAMENTOS + '/' + registro.getString('id') + '/' + arquivo
    }
  } catch (_) {
    return { nome: '', url: '' }
  }
  return resultado
}

/** Acrescenta anexo e anexo_url ao objeto de resposta de um lançamento. */
function aplicarAnexoNaResposta(registro, obj) {
  var anexo = dadosAnexo(registro)
  obj.anexo = { nome: anexo.nome, url: anexo.url }
  obj.anexo_url = anexo.nome !== '' ? anexo.url : ''
  return obj
}

/** Converte um registro do PocketBase em objeto JSON simples. */
function registroParaObjeto(registro) {
  try {
    return JSON.parse(toString(registro))
  } catch (_) {
    return { id: registro.getString('id') }
  }
}

/** Busca um registro por id; devolve null quando não existe. */
function buscarPorId(app, colecao, id) {
  if (!id || typeof id !== 'string') {
    return null
  }
  try {
    return app.findRecordById(colecao, id)
  } catch (_) {
    return null
  }
}

/** Conta registros com filtro; devolve 0 em caso de falha de filtro. */
function contar(app, colecao, filtro) {
  try {
    if (filtro) {
      return app.countRecords(colecao, filtro)
    }
    return app.countRecords(colecao)
  } catch (_) {
    return 0
  }
}

/**
 * Valida o corpo de um lançamento (receita/despesa).
 * Campos obrigatórios: descricao (string), valor (número > 0), data (string),
 * fonteId (string). Campos opcionais do schema: categoria, observacao, pago,
 * anexoUrl (URL externa do anexo, salva em anexo_url).
 * formaPagamento/recorrencia são aceitos e silenciosamente ignorados.
 * Retorna { ok: true, dados } ou { ok: false, mensagem }.
 */
function validarLancamento(body, obrigatorio) {
  var validacaoAnexo = validarAnexoUrl(body)
  if (!validacaoAnexo.ok) {
    return validacaoAnexo
  }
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

  var fonteId =
    body && body.fonteId !== undefined && body.fonteId !== null ? String(body.fonteId) : ''
  if (obrigatorio && fonteId.trim() === '') {
    faltando.push('fonteId')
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
  if (fonteId !== '') {
    dados.fonteId = fonteId
  }

  if (
    body &&
    body.categoria !== undefined &&
    body.categoria !== null &&
    String(body.categoria) !== ''
  ) {
    dados.categoria = String(body.categoria)
  }
  if (
    body &&
    body.observacao !== undefined &&
    body.observacao !== null &&
    String(body.observacao) !== ''
  ) {
    dados.observacao = String(body.observacao)
  }
  if (body && body.pago !== undefined && body.pago !== null) {
    dados.pago = body.pago === true
  }
  if (validacaoAnexo.valor !== '') {
    dados.anexo_url = validacaoAnexo.valor
  }

  return { ok: true, dados: dados }
}

/**
 * Monta um registro de lançamento a partir dos dados validados,
 * resolvendo fonteId -> conta_id e categoria -> categoria_id.
 * Retorna { ok: true, registro } ou { ok: false, mensagem }.
 */
function montarLancamento(app, body, dadosValidados, tipo) {
  var lancamento = new Record(app.findCollectionByNameOrId(COLECAO_LANCAMENTOS))

  lancamento.set('tipo', tipo)

  if (dadosValidados.descricao) {
    lancamento.set('descricao', dadosValidados.descricao)
  }
  if (typeof dadosValidados.valor === 'number') {
    lancamento.set('valor', dadosValidados.valor)
  }
  if (dadosValidados.data) {
    lancamento.set('data', dadosValidados.data)
  }
  if (dadosValidados.observacao) {
    lancamento.set('observacao', dadosValidados.observacao)
  }
  if (dadosValidados.pago !== undefined) {
    lancamento.set('pago', dadosValidados.pago)
  }
  if (dadosValidados.anexo_url) {
    lancamento.set('anexo_url', dadosValidados.anexo_url)
  }

  var fonteId = dadosValidados.fonteId
  if (fonteId) {
    var conta = buscarPorId(app, COLECAO_CONTAS, fonteId)
    if (!conta) {
      return { ok: false, mensagem: 'A fonte (conta) informada não existe: ' + fonteId + '.' }
    }
    lancamento.set('conta_id', conta.id)
    lancamento.set('user_id', conta.getString('user_id'))
  }

  var categoriaId = dadosValidados.categoria
  if (categoriaId) {
    var categoria = buscarPorId(app, COLECAO_CATEGORIAS, categoriaId)
    if (!categoria) {
      return { ok: false, mensagem: 'A categoria informada não existe: ' + categoriaId + '.' }
    }
    lancamento.set('categoria_id', categoria.id)
  }

  return { ok: true, registro: lancamento }
}

/**
 * Valida o campo opcional anexoUrl (URL externa do anexo, ex.: link do Drive).
 * Retorna { ok: true, valor } — valor vazio quando não enviado.
 * Ou { ok: false, mensagem } quando o valor não é uma URL http(s) válida.
 */
function validarAnexoUrl(body) {
  if (!body || body.anexoUrl === undefined || body.anexoUrl === null) {
    return { ok: true, valor: '' }
  }
  var url = String(body.anexoUrl).trim()
  if (url === '') {
    return { ok: true, valor: '' }
  }
  if (!/^https?:\/\/\S+$/.test(url)) {
    return { ok: false, mensagem: 'O campo anexoUrl deve ser uma URL válida (http/https).' }
  }
  return { ok: true, valor: url }
}

/**
 * Aceita e valida o campo opcional anexoUrl (URL externa do anexo, ex.: link
 * do Drive) no body de criação/atualização de um lançamento.
 * Retorna { ok: true, valor } — valor vazio quando não enviado.
 * Ou { ok: false, mensagem } quando o valor não é uma URL http(s) válida.
 */
function validarAnexoUrl(body) {
  if (!body || body.anexoUrl === undefined || body.anexoUrl === null) {
    return { ok: true, valor: '' }
  }
  var url = String(body.anexoUrl).trim()
  if (url === '') {
    return { ok: true, valor: '' }
  }
  if (!/^https?:\/\/\S+$/.test(url)) {
    return { ok: false, mensagem: 'O campo anexoUrl deve ser uma URL válida (http/https).' }
  }
  return { ok: true, valor: url }
}

/**
 * Atualiza os campos informados no body de um lançamento existente.
 * Campos opcionais que o N8N manda mas o schema não tem (formaPagamento,
 * recorrencia) são aceitos e silenciosamente ignorados.
 */
function aplicarAtualizacaoLancamento(app, registro, body) {
  var validacaoAnexo = validarAnexoUrl(body)
  if (!validacaoAnexo.ok) {
    return validacaoAnexo.mensagem
  }
  if (validacaoAnexo.valor !== '') {
    registro.set('anexo_url', validacaoAnexo.valor)
  }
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
    registro.set('data', String(body.data))
  }
  if (body.observacao !== undefined && body.observacao !== null) {
    registro.set('observacao', String(body.observacao))
  }
  if (body.pago !== undefined && body.pago !== null) {
    registro.set('pago', body.pago === true)
  }

  if (body.fonteId !== undefined && body.fonteId !== null && String(body.fonteId).trim() !== '') {
    var fonteId = String(body.fonteId)
    var conta = buscarPorId(app, COLECAO_CONTAS, fonteId)
    if (!conta) {
      return 'A fonte (conta) informada não existe: ' + fonteId + '.'
    }
    registro.set('conta_id', conta.id)
  }

  if (
    body.categoria !== undefined &&
    body.categoria !== null &&
    String(body.categoria).trim() !== ''
  ) {
    var categoria = buscarPorId(app, COLECAO_CATEGORIAS, String(body.categoria))
    if (!categoria) {
      return 'A categoria informada não existe: ' + String(body.categoria) + '.'
    }
    registro.set('categoria_id', categoria.id)
  }

  return null // sem erro
}

/**
 * Valida o corpo de uma fonte (conta).
 * nome é obrigatório; tipo deve ser corrente|poupanca|carteira|outros (quando enviado).
 */
function validarFonte(body, obrigatorio) {
  var nome = body && body.nome !== undefined && body.nome !== null ? String(body.nome) : ''
  if (obrigatorio && nome.trim() === '') {
    return { ok: false, mensagem: 'Campos obrigatórios ausentes ou inválidos: nome.' }
  }

  var dados = {}
  if (nome !== '') {
    dados.nome = nome
  }

  if (body && body.tipo !== undefined && body.tipo !== null && String(body.tipo).trim() !== '') {
    var tipo = String(body.tipo)
    if (tipo !== 'corrente' && tipo !== 'poupanca' && tipo !== 'carteira' && tipo !== 'outros') {
      return {
        ok: false,
        mensagem: 'O campo tipo deve ser um dos valores: corrente, poupanca, carteira, outros.',
      }
    }
    dados.tipo = tipo
  }

  if (body && body.cor !== undefined && body.cor !== null && String(body.cor) !== '') {
    dados.cor = String(body.cor)
  }
  if (body && body.icone !== undefined && body.icone !== null && String(body.icone) !== '') {
    dados.icone = String(body.icone)
  }
  if (body && body.saldoInicial !== undefined && body.saldoInicial !== null) {
    var saldo = body.saldoInicial
    if (typeof saldo !== 'number' || isNaN(saldo)) {
      return { ok: false, mensagem: 'O campo saldoInicial deve ser um número.' }
    }
    dados.saldo_inicial = saldo
  }
  if (
    body &&
    body.saldo_inicial !== undefined &&
    body.saldo_inicial !== null &&
    typeof body.saldo_inicial === 'number' &&
    !isNaN(body.saldo_inicial)
  ) {
    dados.saldo_inicial = body.saldo_inicial
  }

  return { ok: true, dados: dados }
}

/** Aplica os campos enviados na atualização de uma fonte (conta). */
function aplicarAtualizacaoFonte(body, registro) {
  if (body.nome !== undefined && body.nome !== null && String(body.nome).trim() !== '') {
    registro.set('nome', String(body.nome))
  }
  if (body.tipo !== undefined && body.tipo !== null && String(body.tipo).trim() !== '') {
    var tipo = String(body.tipo)
    if (tipo !== 'corrente' && tipo !== 'poupanca' && tipo !== 'carteira' && tipo !== 'outros') {
      return 'O campo tipo deve ser um dos valores: corrente, poupanca, carteira, outros.'
    }
    registro.set('tipo', tipo)
  }
  if (body.cor !== undefined && body.cor !== null) {
    registro.set('cor', String(body.cor))
  }
  if (body.icone !== undefined && body.icone !== null) {
    registro.set('icone', String(body.icone))
  }
  if (body.saldoInicial !== undefined && body.saldoInicial !== null) {
    if (typeof body.saldoInicial !== 'number' || isNaN(body.saldoInicial)) {
      return 'O campo saldoInicial deve ser um número.'
    }
    registro.set('saldo_inicial', body.saldoInicial)
  }
  if (body.saldo_inicial !== undefined && body.saldo_inicial !== null) {
    if (typeof body.saldo_inicial !== 'number' || isNaN(body.saldo_inicial)) {
      return 'O campo saldo_inicial também deve ser um número.'
    }
    registro.set('saldo_inicial', body.saldo_inicial)
  }
  return null
}
