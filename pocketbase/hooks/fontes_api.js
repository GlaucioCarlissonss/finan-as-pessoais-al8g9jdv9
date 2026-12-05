/**
 * Endpoints CRUD de /backend/v1/api/fontes — operam sobre a coleção `contas`.
 * Autenticação: header x-api-key com o valor do secret API_N8N_KEY.
 * Carrega utilidades de common_api.js.
 */

try {
  load('common_api.js')
} catch (_) {}

routerAdd('GET', API_BASE_PATH + 'fontes', (e) => {
  try {
    if (!autenticar(e)) {
      return
    }

    var app = e.app
    var query = e.request.url.query()

    var limit = limitarInt(query.get('limit'), 50, 1, 200)
    var offset = limitarInt(query.get('offset'), 0, 0, 2147483647)

    var total = contar(app, COLECAO_CONTAS, '')
    var registros = app.findRecordsByFilter(COLECAO_CONTAS, '', 'nome', limit, offset)

    var itens = []
    for (var i = 0; i < registros.length; i++) {
      itens.push(registroParaObjeto(registros[i]))
    }

    return respostaOk(e, 200, itens, { total: total })
  } catch (erro) {
    console.log('GET /backend/v1/api/fontes erro: ' + erro)
    return respostaErro(e, 500, 'Erro interno ao listar fontes.')
  }
})

routerAdd('POST', API_BASE_PATH + 'fontes', (e) => {
  try {
    if (!autenticar(e)) {
      return
    }

    var app = e.app
    var body = lerBody(e)

    var validacao = validarFonte(body, true)
    if (!validacao.ok) {
      return respostaErro(e, 400, validacao.mensagem)
    }

    var colecao = app.findCollectionByNameOrId(COLECAO_CONTAS)
    var fonte = new Record(colecao)

    if (validacao.dados.nome) {
      fonte.set('nome', validacao.dados.nome)
    }
    if (validacao.dados.tipo) {
      fonte.set('tipo', validacao.dados.tipo)
    }
    if (validacao.dados.cor) {
      fonte.set('cor', validacao.dados.cor)
    }
    if (validacao.dados.icone) {
      fonte.set('icone', validacao.dados.icone)
    }
    if (validacao.dados.saldo_inicial !== undefined) {
      fonte.set('saldo_inicial', validacao.dados.saldo_inicial)
    }

    var usuario = primeiroUsuario(app)
    if (!usuario) {
      return respostaErro(e, 400, 'Nenhum usuário encontrado no banco para vincular a fonte.')
    }
    fonte.set('user_id', usuario.id)

    try {
      app.save(fonte)
    } catch (erroSalvar) {
      console.log('POST /backend/v1/api/fontes erro ao salvar: ' + erroSalvar)
      return respostaErro(e, 400, 'Não foi possível criar a fonte. Verifique os dados enviados.')
    }

    var salvo = buscarPorId(app, COLECAO_CONTAS, fonte.id)
    return respostaOk(e, 201, registroParaObjeto(salvo || fonte))
  } catch (erro) {
    console.log('POST /backend/v1/api/fontes erro: ' + erro)
    return respostaErro(e, 500, 'Erro interno ao criar fonte.')
  }
})

routerAdd('PUT', API_BASE_PATH + 'fontes', (e) => {
  try {
    if (!autenticar(e)) {
      return
    }

    var app = e.app
    var body = lerBody(e)

    var id = body && body.id ? String(body.id) : ''
    if (id === '') {
      return respostaErro(e, 400, 'O campo id é obrigatório para atualizar uma fonte.')
    }

    var registro = buscarPorId(app, COLECAO_CONTAS, id)
    if (!registro) {
      return respostaErro(e, 404, 'Fonte não encontrada.')
    }

    var erroValidacao = aplicarAtualizacaoFonte(body, registro)
    if (erroValidacao) {
      return respostaErro(e, 400, erroValidacao)
    }

    try {
      app.save(registro)
    } catch (erroSalvar) {
      console.log('PUT /backend/v1/api/fontes erro ao salvar: ' + erroSalvar)
      return respostaErro(
        e,
        400,
        'Não foi possível atualizar a fonte. Verifique os dados enviados.',
      )
    }

    var atualizado = buscarPorId(app, COLECAO_CONTAS, registro.id)
    return respostaOk(e, 200, registroParaObjeto(atualizado || registro))
  } catch (erro) {
    console.log('PUT /backend/v1/api/fontes erro: ' + erro)
    return respostaErro(e, 500, 'Erro interno ao atualizar fonte.')
  }
})

routerAdd('DELETE', API_BASE_PATH + 'fontes', (e) => {
  try {
    if (!autenticar(e)) {
      return
    }

    var app = e.app
    var body = lerBody(e)

    var id = body && body.id ? String(body.id) : queryParam(e, 'id')
    if (id === '') {
      return respostaErro(e, 400, 'O campo id é obrigatório para excluir uma fonte.')
    }

    var registro = buscarPorId(app, COLECAO_CONTAS, id)
    if (!registro) {
      return respostaErro(e, 404, 'Fonte não encontrada.')
    }

    // 409 quando ainda existem lançamentos vinculados a esta conta.
    var totalVinculados = contar(
      app,
      COLECAO_LANCAMENTOS,
      'conta_id = "' + registro.id.replace(/"/g, '\\"') + '"',
    )
    if (totalVinculados > 0) {
      return respostaErro(
        e,
        409,
        'Não é possível excluir: existem lançamentos vinculados a esta fonte.',
      )
    }

    try {
      app.delete(registro)
    } catch (erroExcluir) {
      console.log('DELETE /backend/v1/api/fontes erro ao excluir: ' + erroExcluir)
      return respostaErro(e, 500, 'Erro interno ao excluir a fonte.')
    }

    return respostaOk(e, 200, null, { mensagem: 'Fonte excluída com sucesso.' })
  } catch (erro) {
    console.log('DELETE /backend/v1/api/fontes erro: ' + erro)
    return respostaErro(e, 500, 'Erro interno ao excluir fonte.')
  }
})
