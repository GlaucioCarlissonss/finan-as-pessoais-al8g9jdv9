/**
 * Endpoints CRUD de /backend/v1/api/receitas — lançamentos com tipo="receita".
 * Autenticação: header x-api-key com o valor do secret API_N8N_KEY.
 * Carrega utilidades de common_api.js.
 */

try {
  load('common_api.js')
} catch (_) {}

routerAdd('GET', API_BASE_PATH + 'receitas', (e) => {
  try {
    if (!autenticar(e)) {
      return
    }

    var app = e.app
    var query = e.request.url.query()

    var limit = limitarInt(query.get('limit'), 50, 1, 200)
    var offset = limitarInt(query.get('offset'), 0, 0, 2147483647)
    var fonte = query.get('fonte') || ''
    var dataInicio = query.get('dataInicio') || ''
    var dataFim = query.get('dataFim') || ''

    var filtro = "tipo = 'receita'"
    if (fonte !== '') {
      filtro += ' && conta_id = "' + fonte.replace(/"/g, '\\"') + '"'
    }
    if (dataInicio !== '') {
      filtro += ' && data >= "' + dataInicio.replace(/"/g, '\\"') + '"'
    }
    if (dataFim !== '') {
      filtro += ' && data <= "' + dataFim.replace(/"/g, '\\"') + '"'
    }

    var total = contar(app, COLECAO_LANCAMENTOS, filtro)
    var registros = app.findRecordsByFilter(
      COLECAO_LANCAMENTOS,
      filtro,
      '-data,-created',
      limit,
      offset,
    )

    var nomes = carregarNomesContas(app, registros)
    var itens = []
    for (var i = 0; i < registros.length; i++) {
      var obj = registroParaObjeto(registros[i])
      obj.conta_nome = nomes[registros[i].getString('conta_id')] || ''
      aplicarAnexoNaResposta(registros[i], obj)
      itens.push(obj)
    }

    return respostaOk(e, 200, itens, { total: total })
  } catch (erro) {
    console.log('GET /backend/v1/api/receitas erro: ' + erro)
    return respostaErro(e, 500, 'Erro interno ao listar receitas.')
  }
})

routerAdd('POST', API_BASE_PATH + 'receitas', (e) => {
  try {
    if (!autenticar(e)) {
      return
    }

    var app = e.app
    var body = lerBody(e)

    var validacao = validarLancamento(body, true)
    if (!validacao.ok) {
      return respostaErro(e, 400, validacao.mensagem)
    }

    var montagem = montarLancamento(app, body, validacao.dados, 'receita')
    if (!montagem.ok) {
      return respostaErro(e, 400, montagem.mensagem)
    }

    try {
      app.save(montagem.registro)
    } catch (erroSalvar) {
      console.log('POST /backend/v1/api/receitas erro ao salvar: ' + erroSalvar)
      return respostaErro(e, 400, 'Não foi possível criar a receita. Verifique os dados enviados.')
    }

    var salvo = buscarPorId(app, COLECAO_LANCAMENTOS, montagem.registro.id)
    var obj = registroParaObjeto(salvo || montagem.registro)
    obj.conta_nome = nomeConta(app, obj.conta_id || '')
    aplicarAnexoNaResposta(salvo || montagem.registro, obj)
    return respostaOk(e, 201, obj)
  } catch (erro) {
    console.log('POST /backend/v1/api/receitas erro: ' + erro)
    return respostaErro(e, 500, 'Erro interno ao criar receita.')
  }
})

routerAdd('PUT', API_BASE_PATH + 'receitas', (e) => {
  try {
    if (!autenticar(e)) {
      return
    }

    var app = e.app
    var body = lerBody(e)

    var id = body && body.id ? String(body.id) : ''
    if (id === '') {
      return respostaErro(e, 400, 'O campo id é obrigatório para atualizar um lançamento.')
    }

    var registro = buscarPorId(app, COLECAO_LANCAMENTOS, id)
    if (!registro) {
      return respostaErro(e, 404, 'Lançamento não encontrado.')
    }

    var erroValidacao = aplicarAtualizacaoLancamento(app, registro, body)
    if (erroValidacao) {
      return respostaErro(e, 400, erroValidacao)
    }

    try {
      app.save(registro)
    } catch (erroSalvar) {
      console.log('PUT /backend/v1/api/receitas erro ao salvar: ' + erroSalvar)
      return respostaErro(
        e,
        400,
        'Não foi possível atualizar a receita. Verifique os dados enviados.',
      )
    }

    var atualizado = buscarPorId(app, COLECAO_LANCAMENTOS, registro.id)
    var obj = registroParaObjeto(atualizado || registro)
    obj.conta_nome = nomeConta(app, obj.conta_id || '')
    aplicarAnexoNaResposta(atualizado || registro, obj)
    return respostaOk(e, 200, obj)
  } catch (erro) {
    console.log('PUT /backend/v1/api/receitas erro: ' + erro)
    return respostaErro(e, 500, 'Erro interno ao atualizar receita.')
  }
})

routerAdd('DELETE', API_BASE_PATH + 'receitas', (e) => {
  try {
    if (!autenticar(e)) {
      return
    }

    var app = e.app
    var body = lerBody(e)

    var id = body && body.id ? String(body.id) : queryParam(e, 'id')
    if (id === '') {
      return respostaErro(e, 400, 'O campo id é obrigatório para excluir um lançamento.')
    }

    var registro = buscarPorId(app, COLECAO_LANCAMENTOS, id)
    if (!registro) {
      return respostaErro(e, 404, 'Lançamento não encontrado.')
    }

    try {
      app.delete(registro)
    } catch (erroExcluir) {
      console.log('DELETE /backend/v1/api/receitas erro ao excluir: ' + erroExcluir)
      return respostaErro(e, 500, 'Erro interno ao excluir a receita.')
    }

    return respostaOk(e, 200, null, { mensagem: 'Lançamento excluído com sucesso.' })
  } catch (erro) {
    console.log('DELETE /backend/v1/api/receitas erro: ' + erro)
    return respostaErro(e, 500, 'Erro interno ao excluir receita.')
  }
})
