/// Operações do financeiro: EXPORTAR e IMPORTAR lançamentos.
///
/// GET  /backend/v1/whatsapp/exportar?pagina=N   (apikey) — backup read-only
/// POST /backend/v1/whatsapp/importar            (apikey) — importa linhas
///
/// A importação tem dois modos:
///   {"simular": true,  "linhas": [...]}  -> só valida e devolve o que faria
///   {"simular": false, "linhas": [...]}  -> grava as linhas válidas
/// Sem "simular", o padrão é SIMULAR (nada é gravado). Nunca grava sem pedido
/// explícito — foi assim que um teste meu virou lançamento real em 05/12.
///
/// Cada linha traz NOMES (não ids): categoria/conta/cartão são resolvidos para
/// o id da conta do usuário dono. Linha com erro não derruba as outras: volta
/// na resposta com o motivo.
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
  // Duas chaves aceitas, por motivo medido em 08/12: o backup é operado também
  // pelo n8n, que já usa x-api-key (API_N8N_KEY) nas outras rotas. A chave do
  // webhook continua sendo a principal. Nenhuma das duas aparece no código:
  // vêm de secret, lidas por nome.
  var chaveN8n = ''
  try {
    chaveN8n = $os.getenv('API_N8N_KEY') || ''
  } catch (_) {
    chaveN8n = ''
  }
  var recebidaN8n = ''
  try {
    recebidaN8n = e.request.header.get('x-api-key') || ''
  } catch (_) {
    recebidaN8n = ''
  }
  var autorizado = (chave && recebida === chave) || (chaveN8n && recebidaN8n === chaveN8n)
  if (!autorizado) {
    return e.json(401, { ok: false, erro: 'nao autorizado' })
  }

  var q = e.request.url.query()
  var pagina = parseInt(q.get('pagina') || '1', 10)
  if (!pagina || pagina < 1) pagina = 1
  // porPagina configurável (padrão 200, teto 500). O limite fixo de 200 com a base
  // inteira carregada em memória era o que estourava em 503.
  var porPagina = parseInt(q.get('porPagina') || '200', 10)
  if (!porPagina || porPagina < 1) porPagina = 200
  if (porPagina > 500) porPagina = 500

  // Contagem e página lidas no BANCO: carregar 100.000 registros para devolver
  // 200 era o custo que derrubava a requisição.
  var total = 0
  try {
    total = $app.countRecords('lancamentos_user')
  } catch (errCont) {
    return e.json(500, { ok: false, erro: 'contagem: ' + String(errCont) })
  }
  var ini = (pagina - 1) * porPagina
  var todos = []
  try {
    todos = $app.findRecordsByFilter('lancamentos_user', '', 'created', porPagina, ini)
  } catch (err) {
    return e.json(500, { ok: false, erro: 'leitura: ' + String(err) })
  }

  var emails = {}
  try {
    var us = $app.findRecordsByFilter('users', '', 'created', 100, 0)
    for (var u = 0; u < us.length; u++) emails[us[u].id] = us[u].getString('email')
  } catch (_) {}

  var itens = []
  for (var i = 0; i < todos.length; i++) {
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
      parcela_num: r.getInt('parcela_num'),
      parcela_total: r.getInt('parcela_total'),
      parcela_texto: r.getString('parcela_texto'),
      valor_total_compra: r.getFloat('valor_total_compra'),
    })
  }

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
    total: total,
    pagina: pagina,
    porPagina: porPagina,
    tem_mais: ini + todos.length < total,
    itens: itens,
    catalogo: extra,
  })
})

routerAdd('POST', '/backend/v1/whatsapp/importar', (e) => {
  var env = function (n) {
    try {
      return $os.getenv(n) || ''
    } catch (_) {
      return ''
    }
  }
  var chave = env('EVOLUTION_WEBHOOK_KEY')
  var recebida = ''
  try {
    recebida = e.request.header.get('apikey') || ''
  } catch (_) {
    recebida = ''
  }
  if (!chave || recebida !== chave) {
    return e.json(401, { ok: false, erro: 'nao autorizado' })
  }

  var corpo = {}
  try {
    var info = e.requestInfo()
    corpo = (info && info.body) || {}
  } catch (_) {
    corpo = {}
  }
  // Dono: o mapa da instância, ou o e-mail informado no corpo.
  var emailDono = String(corpo.email || '')
  if (!emailDono) {
    try {
      var mapa = JSON.parse(env('WHATSAPP_FIN_USUARIOS') || '{}')
      emailDono = mapa['grupo-bhc'] || ''
    } catch (_) {
      emailDono = ''
    }
  }
  var dono = null
  try {
    dono = $app.findAuthRecordByEmail('users', emailDono)
  } catch (_) {
    dono = null
  }
  if (!dono) {
    return e.json(400, { ok: false, erro: 'conta não encontrada: ' + emailDono })
  }
  var uid = dono.id

  var linhas = corpo.linhas || []
  if (!linhas.length) {
    return e.json(400, { ok: false, erro: 'nenhuma linha recebida' })
  }
  var simular = corpo.simular !== false // padrão: SIMULAR

  // Índices por nome (minúsculo) dentro da conta do dono.
  var porNome = function (col, filtroExtra) {
    var m = {}
    try {
      var rs = $app.findRecordsByFilter(
        col,
        'user_id = "' + uid + '"' + (filtroExtra || ''),
        '',
        1000,
        0,
      )
      for (var i = 0; i < rs.length; i++) {
        m[String(rs[i].getString('nome')).trim().toLowerCase()] = rs[i].id
      }
    } catch (_) {}
    return m
  }
  var idCatDespesa = porNome('categorias_user', ' && tipo = "despesa"')
  var idCatReceita = porNome('categorias_user', ' && tipo = "receita"')
  var idContas = porNome('contas')
  // A tela e o lançamento usam cartoes_fatura; 'cartoes' é a coleção LEGADA e
  // não serve: a rota resolvia "Cartão Carrefour" para um registro de 'cartoes'
  // (5lagvq36coxwbq8) que a tela não enxerga, e a despesa ficava sem cartão.
  var idCartoes = porNome('cartoes_fatura')

  var contaPadrao = ''
  try {
    var cs = $app.findRecordsByFilter('contas', 'user_id = "' + uid + '"', 'created', 1, 0)
    if (cs.length > 0) contaPadrao = cs[0].id
  } catch (_) {}

  var num = function (bruto) {
    var s = String(bruto == null ? '' : bruto).trim()
    if (s === '') return null
    s = s.replace(/R\$\s*/gi, '').replace(/\s/g, '')
    if (s.indexOf(',') >= 0) s = s.replace(/\./g, '').replace(',', '.')
    var n = parseFloat(s)
    if (isNaN(n) || n <= 0) return null
    return Math.round(n * 100) / 100
  }
  var dataIso = function (bruto) {
    var s = String(bruto == null ? '' : bruto).trim()
    if (s === '') return null
    var m = s.match(/^(\d{1,2})[\/\-.](\d{1,2})[\/\-.](\d{2,4})$/)
    if (m) {
      var d = parseInt(m[1], 10),
        mo = parseInt(m[2], 10),
        a = parseInt(m[3], 10)
      if (a < 100) a = 2000 + a
      if (d < 1 || d > 31 || mo < 1 || mo > 12) return null
      var ultimo = new Date(Date.UTC(a, mo, 0)).getUTCDate()
      if (d > ultimo) return null
      var p2 = function (n) {
        return (n < 10 ? '0' : '') + n
      }
      return a + '-' + p2(mo) + '-' + p2(d) + ' 12:00:00.000Z'
    }
    // já em ISO (yyyy-mm-dd)
    var iso = s.match(/^(\d{4})-(\d{2})-(\d{2})/)
    if (iso) return iso[1] + '-' + iso[2] + '-' + iso[3] + ' 12:00:00.000Z'
    return null
  }

  var validas = []
  var erros = []
  for (var i = 0; i < linhas.length; i++) {
    var L = linhas[i] || {}
    var n = i + 1
    var problemas = []

    var dt = dataIso(L.data)
    if (!dt) problemas.push('data inválida (use dd/mm/aaaa)')

    var va = num(L.valor)
    if (va === null) problemas.push('valor inválido')

    var tp = String(L.tipo || '')
      .trim()
      .toLowerCase()
    if (tp !== 'despesa' && tp !== 'receita') {
      tp = 'despesa' // padrão silencioso? não: marca como aviso
      if (String(L.tipo || '').trim() === '') tp = 'despesa'
      else problemas.push('tipo deve ser despesa ou receita')
    }

    var desc = String(L.descricao || '').trim()
    if (desc === '') problemas.push('descrição vazia')

    var catId = ''
    var nomeCat = String(L.categoria || '').trim()
    if (nomeCat !== '') {
      var mapa2 = tp === 'receita' ? idCatReceita : idCatDespesa
      catId = mapa2[nomeCat.toLowerCase()] || ''
      if (!catId) problemas.push('categoria não existe: ' + nomeCat)
    }

    var contaId = contaPadrao
    var nomeConta = String(L.conta || '').trim()
    if (nomeConta !== '') {
      contaId = idContas[nomeConta.toLowerCase()] || ''
      if (!contaId) problemas.push('conta não existe: ' + nomeConta)
    }

    var cartaoId = ''
    var nomeCartao = String(L.cartao || '').trim()
    if (nomeCartao !== '') {
      cartaoId = idCartoes[nomeCartao.toLowerCase()] || ''
      if (!cartaoId) problemas.push('cartão não existe: ' + nomeCartao)
    }

    var pagoTxt = String(L.pago == null ? '' : L.pago)
      .trim()
      .toLowerCase()
    var pago = true
    if (pagoTxt === 'nao' || pagoTxt === 'não' || pagoTxt === 'false' || pagoTxt === '0')
      pago = false

    if (problemas.length > 0) {
      erros.push({ linha: n, problemas: problemas, descricao: desc, valor: L.valor })
      continue
    }

    validas.push({
      linha: n,
      data: dt,
      descricao: desc.slice(0, 140),
      valor: va,
      tipo: tp,
      categoria_id: catId,
      conta_id: contaId,
      cartao_id: cartaoId,
      pago: pago,
      observacao: String(L.observacao || '').slice(0, 300),
      parcela_num: L.parcela_num ? parseInt(L.parcela_num, 10) : null,
      parcela_total: L.parcela_total ? parseInt(L.parcela_total, 10) : null,
      parcela_texto: String(L.parcela_texto || '').slice(0, 20),
      valor_total_compra: L.valor_total_compra
        ? Math.round(Number(L.valor_total_compra) * 100) / 100
        : null,
    })
  }

  if (simular) {
    return e.json(200, {
      ok: true,
      simulado: true,
      recebidas: linhas.length,
      validas: validas.length,
      com_erro: erros.length,
      erros: erros,
      amostra: validas.slice(0, 5),
    })
  }

  var gravadas = 0
  var falhas = []
  var col = $app.findCollectionByNameOrId('lancamentos_user')
  for (var v = 0; v < validas.length; v++) {
    var V = validas[v]
    try {
      var reg = new Record(col)
      reg.set('user_id', uid)
      reg.set('data', V.data)
      reg.set('descricao', V.descricao)
      reg.set('valor', V.valor)
      reg.set('tipo', V.tipo)
      reg.set('pago', V.pago)
      if (V.categoria_id) reg.set('categoria_id', V.categoria_id)
      if (V.conta_id) reg.set('conta_id', V.conta_id)
      if (V.cartao_id) reg.set('cartao_id', V.cartao_id)
      if (V.observacao) reg.set('observacao', V.observacao)
      if (V.parcela_num) reg.set('parcela_num', V.parcela_num)
      if (V.parcela_total) reg.set('parcela_total', V.parcela_total)
      if (V.parcela_texto) reg.set('parcela_texto', V.parcela_texto)
      if (V.valor_total_compra) reg.set('valor_total_compra', V.valor_total_compra)
      reg.set('fonte', 'importacao')
      $app.save(reg)
      gravadas += 1
    } catch (err) {
      falhas.push({ linha: V.linha, erro: String(err) })
    }
  }

  return e.json(200, {
    ok: true,
    simulado: false,
    recebidas: linhas.length,
    gravadas: gravadas,
    com_erro: erros.length,
    erros: erros,
    falhas: falhas,
  })
})
