/// Operações do financeiro: EXPORTAR e IMPORTAR lançamentos.
///
/// GET  /backend/v1/whatsapp/exportar?pagina=N&porPagina=M   — backup read-only
/// POST /backend/v1/whatsapp/importar            (apikey) — importa linhas
///
/// AUTORIZAÇÃO DO EXPORTAR (corrigido em 08/12/2026, pedido do dono):
///   antes só aceitava o header `apikey` com o secret EVOLUTION_WEBHOOK_KEY, e
///   quem chama de fora (o n8n, a conferência) recebia 401 sem saber por quê.
///   Agora são três caminhos, cada um com escopo próprio:
///     1. `apikey` = EVOLUTION_WEBHOOK_KEY  -> tudo (backup);
///     2. `x-api-key` = API_N8N_KEY         -> tudo (mesma chave das outras rotas do n8n);
///     3. sessão de usuário logado           -> SÓ os lançamentos dele.
///   Nenhuma chave aparece no código: são lidas por nome do ambiente.
///
/// PAGINAÇÃO (defeito medido): a rota carregava a base INTEIRA em memória e
/// devolvia 200 itens por página; com 600+ lançamentos isso passou a estourar
/// em 503. Agora a contagem e a página são lidas no banco (`countRecords` +
/// `findRecordsByFilter` com offset) e `porPagina` aceita até 500.
///
/// A importação tem dois modos:
///   {"simular": true,  "linhas": [...]}  -> só valida e devolve o que faria
///   {"simular": false, "linhas": [...]}  -> grava as linhas válidas
/// Sem "simular", o padrão é SIMULAR (nada é gravado).
routerAdd('GET', '/backend/v1/whatsapp/exportar', (e) => {
  var env = function (n) {
    try {
      return $os.getenv(n) || ''
    } catch (_) {
      return ''
    }
  }
  var header = function (n) {
    try {
      return e.request.header.get(n) || ''
    } catch (_) {
      return ''
    }
  }

  var chaveWebhook = env('EVOLUTION_WEBHOOK_KEY')
  var chaveN8n = env('API_N8N_KEY')
  var porWebhook = chaveWebhook !== '' && header('apikey') === chaveWebhook
  var porN8n = chaveN8n !== '' && header('x-api-key') === chaveN8n

  // Sessão de usuário: escopo reduzido ao próprio dono dos lançamentos.
  var usuarioSessao = ''
  try {
    if (e.auth && e.auth.id) usuarioSessao = String(e.auth.id)
  } catch (_) {
    usuarioSessao = ''
  }

  if (!porWebhook && !porN8n && usuarioSessao === '') {
    return e.json(401, {
      ok: false,
      erro: 'nao autorizado',
      como_autorizar:
        'header apikey (EVOLUTION_WEBHOOK_KEY), header x-api-key (API_N8N_KEY) ou sessão do app',
    })
  }

  var q = e.request.url.query()
  var pagina = parseInt(q.get('pagina') || '1', 10)
  if (!pagina || pagina < 1) pagina = 1
  var porPagina = parseInt(q.get('porPagina') || '200', 10)
  if (!porPagina || porPagina < 1) porPagina = 200
  if (porPagina > 500) porPagina = 500

  var filtro = usuarioSessao !== '' ? 'user_id = "' + usuarioSessao + '"' : ''

  // countRecords só aceita filtro como expressão dbx neste runtime (string dá
  // erro "could not convert ... to dbx.Expression"). Para a sessão do app, a
  // contagem vem do próprio recorte: a página devolvida é a fonte do "tem_mais".
  var total = 0
  if (filtro === '') {
    try {
      total = $app.countRecords('lancamentos_user')
    } catch (errCont) {
      return e.json(500, { ok: false, erro: 'contagem: ' + String(errCont) })
    }
  }

  var ini = (pagina - 1) * porPagina
  var pagina_ = []
  try {
    pagina_ =
      filtro === ''
        ? $app.findRecordsByFilter('lancamentos_user', '', 'created', porPagina, ini)
        : $app.findRecordsByFilter('lancamentos_user', filtro, 'created', porPagina, ini)
  } catch (err) {
    return e.json(500, { ok: false, erro: 'leitura: ' + String(err) })
  }

  var emails = {}
  try {
    var us = $app.findRecordsByFilter('users', '', 'created', 200, 0)
    for (var u = 0; u < us.length; u++) emails[us[u].id] = us[u].getString('email')
  } catch (_) {}

  var itens = []
  for (var i = 0; i < pagina_.length; i++) {
    var r = pagina_[i]
    var uid = r.getString('user_id')
    itens.push({
      id: r.id,
      user_id: uid,
      email: emails[uid] || '',
      data: r.getString('data'),
      data_consumo: r.getString('data_consumo'),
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

  // Catálogo só na primeira página e só para quem vê a base inteira.
  var extra = {}
  if (pagina === 1 && usuarioSessao === '') {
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
      var ct = $app.findRecordsByFilter('cartoes_fatura', '', 'created', 500, 0)
      for (var t = 0; t < ct.length; t++) {
        cartoes.push({
          id: ct[t].id,
          user_id: ct[t].getString('user_id'),
          nome: ct[t].getString('nome'),
          final: ct[t].getString('final'),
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
    paginas: Math.max(1, Math.ceil(total / porPagina)),
    tem_mais: ini + itens.length < total,
    escopo: usuarioSessao !== '' ? 'proprios' : 'completo',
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
  var simular = corpo.simular !== false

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
  var idCartoes = porNome('cartoes_fatura')
  var fechamentos = {}
  try {
    var cfs = $app.findRecordsByFilter('cartoes_fatura', 'user_id = "' + uid + '"', '', 200, 0)
    for (var cf = 0; cf < cfs.length; cf++)
      fechamentos[cfs[cf].id] = cfs[cf].getInt('dia_fechamento') || 0
  } catch (_) {}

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
    var iso = s.match(/^(\d{4})-(\d{2})-(\d{2})/)
    if (iso) return iso[1] + '-' + iso[2] + '-' + iso[3] + ' 12:00:00.000Z'
    return null
  }
  // Competência: 1º dia do mês da fatura (compra depois do fechamento -> mês seguinte).
  var competenciaIso = function (dataConsumo, fechamento) {
    var s = String(dataConsumo)
    var ano = parseInt(s.slice(0, 4), 10)
    var mes = parseInt(s.slice(5, 7), 10)
    var dia = parseInt(s.slice(8, 10), 10)
    if (!ano || !mes || !dia) return s
    if (fechamento >= 1 && dia > fechamento) {
      mes += 1
      if (mes > 12) {
        mes = 1
        ano += 1
      }
    }
    var p2 = function (n) {
      return (n < 10 ? '0' : '') + n
    }
    return ano + '-' + p2(mes) + '-01 12:00:00.000Z'
  }

  var validas = []
  var erros = []
  for (var i = 0; i < linhas.length; i++) {
    var L = linhas[i] || {}
    var n = i + 1
    var problemas = []

    var dt = dataIso(L.data_consumo || L.data)
    if (!dt) problemas.push('data inválida (use dd/mm/aaaa)')

    var va = num(L.valor)
    if (va === null) problemas.push('valor inválido')

    var tp = String(L.tipo || '')
      .trim()
      .toLowerCase()
    if (tp !== 'despesa' && tp !== 'receita') {
      tp = 'despesa'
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
      data_consumo: dt,
      data: L.data
        ? dataIso(L.data) || competenciaIso(dt, cartaoId ? fechamentos[cartaoId] || 0 : 0)
        : competenciaIso(dt, cartaoId ? fechamentos[cartaoId] || 0 : 0),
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
      reg.set('data_consumo', V.data_consumo)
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
