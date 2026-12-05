/**
 * Endpoints CRUD de /backend/v1/api/recorrentes — modelos de lançamentos
 * automáticos (coleção recorrentes).
 *
 * POST cria o modelo e calcula proxima_geracao = data_inicial; o cron diário
 * (recorrentes_cron.js) gera os lançamentos quando chegar o dia.
 *
 * Autenticação: header x-api-key com o valor do secret API_N8N_KEY.
 * Utilidades compartilhadas em recorrentes_common.js (carregado via load() —
 * declarações de nível superior deste arquivo NÃO são visíveis nos callbacks).
 */

try {
  load('common_api.js')
  load('recorrentes_common.js')
} catch (_) {}

routerAdd('GET', API_BASE_PATH + 'recorrentes', (e) => {
  try {
    if (!autenticar(e)) {
      return
    }

    var app = e.app
    var query = e.request.url.query()

    var limit = limitarInt(query.get('limit'), 50, 1, 200)
    var offset = limitarInt(query.get('offset'), 0, 0, 2147483647)
    var ativo = query.get('ativo') || ''
    var frequencia = query.get('frequencia') || ''

    var filtro = ''
    if (ativo !== '') {
      filtro += 'ativo = ' + (ativo === 'true' || ativo === '1' ? 'true' : 'false')
    }
    if (frequencia !== '') {
      if (filtro !== '') {
        filtro += ' && '
      }
      filtro += 'frequencia = "' + frequencia.replace(/"/g, '\\"') + '"'
    }

    var total = contar(app, COLECAO_RECORRENTES, filtro)
    var registros = app.findRecordsByFilter(COLECAO_RECORRENTES, filtro, '-created', limit, offset)

    var itens = []
    for (var i = 0; i < registros.length; i++) {
      itens.push(registroParaObjeto(registros[i]))
    }

    return respostaOk(e, 200, itens, { total: total })
  } catch (erro) {
    console.log('GET /backend/v1/api/recorrentes erro: ' + erro)
    return respostaErro(e, 500, 'Erro interno ao listar lançamentos recorrentes.')
  }
})

routerAdd('POST', API_BASE_PATH + 'recorrentes', (e) => {
  try {
    if (!autenticar(e)) {
      return
    }

    var app = e.app
    var body = lerBody(e)

    var validacao = validarRecorrente(body, true)
    if (!validacao.ok) {
      return respostaErro(e, 400, validacao.mensagem)
    }

    var usuario = primeiroUsuario(app)
    if (!usuario) {
      return respostaErro(
        e,
        400,
        'Nenhum usuário encontrado no banco para vincular o lançamento recorrente.',
      )
    }

    var montagem = montarRecorrente(app, validacao.dados, usuario.id)
    if (!montagem.ok) {
      return respostaErro(e, 400, montagem.mensagem)
    }

    try {
      app.save(montagem.registro)
    } catch (erroSalvar) {
      console.log('POST /backend/v1/api/recorrentes erro ao salvar: ' + erroSalvar)
      return respostaErro(
        e,
        400,
        'Não foi possível criar o lançamento recorrente. Verifique os dados enviados.',
      )
    }

    var salvo = buscarPorId(app, COLECAO_RECORRENTES, montagem.registro.id)
    return respostaOk(e, 201, registroParaObjeto(salvo || montagem.registro))
  } catch (erro) {
    console.log('POST /backend/v1/api/recorrentes erro: ' + erro)
    return respostaErro(e, 500, 'Erro interno ao criar lançamento recorrente.')
  }
})

routerAdd('PUT', API_BASE_PATH + 'recorrentes', (e) => {
  try {
    if (!autenticar(e)) {
      return
    }

    var app = e.app
    var body = lerBody(e)

    var id = body && body.id ? String(body.id) : queryParam(e, 'id')
    if (id === '') {
      return respostaErro(
        e,
        400,
        'O campo id é obrigatório para atualizar um lançamento recorrente.',
      )
    }

    var registro = buscarPorId(app, COLECAO_RECORRENTES, id)
    if (!registro) {
      return respostaErro(e, 404, 'Lançamento recorrente não encontrado.')
    }

    var erroValidacao = aplicarAtualizacaoRecorrente(app, registro, body)
    if (erroValidacao) {
      return respostaErro(e, 400, erroValidacao)
    }

    try {
      app.save(registro)
    } catch (erroSalvar) {
      console.log('PUT /backend/v1/api/recorrentes erro ao salvar: ' + erroSalvar)
      return respostaErro(
        e,
        400,
        'Não foi possível atualizar o lançamento recorrente. Verifique os dados enviados.',
      )
    }

    var atualizado = buscarPorId(app, COLECAO_RECORRENTES, registro.id)
    return respostaOk(e, 200, registroParaObjeto(atualizado || registro))
  } catch (erro) {
    console.log('PUT /backend/v1/api/recorrentes erro: ' + erro)
    return respostaErro(e, 500, 'Erro interno ao atualizar lançamento recorrente.')
  }
})

routerAdd('DELETE', API_BASE_PATH + 'recorrentes', (e) => {
  try {
    if (!autenticar(e)) {
      return
    }

    var app = e.app
    var body = lerBody(e)

    var id = body && body.id ? String(body.id) : queryParam(e, 'id')
    if (id === '') {
      return respostaErro(e, 400, 'O campo id é obrigatório para excluir um lançamento recorrente.')
    }

    var registro = buscarPorId(app, COLECAO_RECORRENTES, id)
    if (!registro) {
      return respostaErro(e, 404, 'Lançamento recorrente não encontrado.')
    }

    try {
      app.delete(registro)
    } catch (erroExcluir) {
      console.log('DELETE /backend/v1/api/recorrentes erro ao excluir: ' + erroExcluir)
      return respostaErro(e, 500, 'Erro interno ao excluir o lançamento recorrente.')
    }

    return respostaOk(e, 200, null, { mensagem: 'Lançamento recorrente excluído com sucesso.' })
  } catch (erro) {
    console.log('DELETE /backend/v1/api/recorrentes erro: ' + erro)
    return respostaErro(e, 500, 'Erro interno ao excluir lançamento recorrente.')
  }
})
