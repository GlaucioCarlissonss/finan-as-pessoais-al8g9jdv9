/// Exportação READ-ONLY para backup antes da limpeza (protegida pelo apikey).
///
/// Devolve os lançamentos de TODAS as contas, paginados, com todos os campos.
/// Não escreve nada. Também lista contas, categorias e cartões para montar o
/// modelo de importação com os nomes reais.
routerAdd('GET', '/backend/v1/whatsapp/exportar', (e) => {
  var chave = ''
  try {
    chave = $os.getenv('EVOLUTION_WEBHOOK_KEY') || ''
  } catch (_) {
    chave = ''
  }
  var recebida = ''
  try {
    recebida = e.request.header.get('apikey') || ''
  } catch (_) {
    recebida = ''
  }
  if (!chave || recebida !== chave) {
    return e.json(401, { ok: false, erro: 'nao autorizado' })
  }

  var q = e.request.url.query()
  var pagina = parseInt(q.get('pagina') || '1', 10)
  if (!pagina || pagina < 1) pagina = 1
  var porPagina = 200

  var total = 0
  try {
    total = $app.findRecordsByFilter('lancamentos_user', '', '', 1, 0).length
  } catch (_) {}
  // Contagem real sem trazer registros: usa a lista completa.
  var todos = []
  try {
    todos = $app.findRecordsByFilter('lancamentos_user', '', 'created', 100000, 0)
  } catch (err) {
    return e.json(500, { ok: false, erro: 'leitura: ' + String(err) })
  }

  // Mapa de e-mails para eu saber de quem é cada linha.
  var emails = {}
  try {
    var us = $app.findRecordsByFilter('users', '', 'created', 100, 0)
    for (var u = 0; u < us.length; u++) {
      emails[us[u].id] = us[u].getString('email')
    }
  } catch (_) {}

  var ini = (pagina - 1) * porPagina
  var itens = []
  for (var i = ini; i < ini + porPagina && i < todos.length; i++) {
    var r = todos[i]
    var uid = r.getString('user_id')
    itens.push({
      id: r.id,
      user_id: uid,
      email: emails[uid] || '',
      data: r.getString('data'),
      descricao: r.getString('descricao'),
      valor: r.getFloat('valor'),
      tipo: r.getString('tipo'),
      categoria_id: r.getString('categoria_id'),
      conta_id: r.getString('conta_id'),
      cartao_id: r.getString('cartao_id'),
      pago: r.getBool('pago'),
      tags: r.getString('tags'),
      observacao: r.getString('observacao'),
      recorrente_id: r.getString('recorrente_id'),
      chave_externa: r.getString('chave_externa'),
      fonte: r.getString('fonte'),
      created: r.getString('created'),
      updated: r.getString('updated'),
    })
  }

  // A primeira página leva os catálogos, para não repetir em cada chamada.
  var extra = {}
  if (pagina === 1) {
    var contas = []
    try {
      var cs = $app.findRecordsByFilter('contas', '', 'created', 500, 0)
      for (var c = 0; c < cs.length; c++) {
        contas.push({
          id: cs[c].id,
          user_id: cs[c].getString('user_id'),
          nome: cs[c].getString('nome'),
          tipo: cs[c].getString('tipo'),
        })
      }
    } catch (_) {}
    var categorias = []
    try {
      var ks = $app.findRecordsByFilter('categorias_user', '', 'ordem', 1000, 0)
      for (var k = 0; k < ks.length; k++) {
        categorias.push({
          id: ks[k].id,
          user_id: ks[k].getString('user_id'),
          nome: ks[k].getString('nome'),
          tipo: ks[k].getString('tipo'),
        })
      }
    } catch (_) {}
    var cartoes = []
    try {
      var ct = $app.findRecordsByFilter('cartoes', '', 'created', 500, 0)
      for (var t = 0; t < ct.length; t++) {
        cartoes.push({
          id: ct[t].id,
          user_id: ct[t].getString('user_id'),
          nome: ct[t].getString('nome'),
        })
      }
    } catch (_) {}
    extra = { contas: contas, categorias: categorias, cartoes: cartoes, usuarios: emails }
  }

  return e.json(200, {
    ok: true,
    total: todos.length,
    pagina: pagina,
    porPagina: porPagina,
    itens: itens,
    catalogo: extra,
  })
})
