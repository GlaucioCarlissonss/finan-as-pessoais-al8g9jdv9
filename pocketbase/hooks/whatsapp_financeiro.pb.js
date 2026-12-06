/// Financeiro (81359) — POST /backend/v1/whatsapp/webhook (entrada pela Evolution).
///
/// Auth: header `apikey` == secret EVOLUTION_WEBHOOK_KEY. Sem secret -> 503.
/// Grava em lancamentos_user: user_id (dono da instância, nunca do corpo),
/// data, valor, tipo, descricao, pago=true, chave_externa='wa:<key.id>',
/// fonte='whatsapp'.
/// Idempotência: índice único parcial (user_id, chave_externa); reentrega devolve
/// 200 {duplicado:true}.
/// Sem valor ou com dois valores: não vira lançamento, fica em
/// entradas_whatsapp (nao_entendido) com o texto cru e o motivo.
///
/// JSVM: os callbacks rodam em pool separado e NÃO enxergam funções de topo —
/// por isso todo auxiliar é declarado DENTRO do callback.
/// Corpo da requisição: e.requestInfo().body (e.request.body é ReadCloser).

routerAdd('POST', '/backend/v1/whatsapp/webhook', (e) => {
  var env = function (n) {
    try {
      return $os.getenv(n) || ''
    } catch (_) {
      return ''
    }
  }
  var aspas = function (v) {
    return String(v).replace(/\\/g, '\\\\').replace(/"/g, '\\"')
  }
  var pad2 = function (n) {
    return (n < 10 ? '0' : '') + n
  }
  var dataIso = function (a, m, d) {
    return a + '-' + pad2(m) + '-' + pad2(d) + ' 12:00:00.000Z'
  }
  var numero = function (bruto) {
    var s = String(bruto).replace(/[^\d.,]/g, '')
    if (s === '') return null
    if (s.indexOf(',') >= 0) {
      s = s.replace(/\./g, '').replace(',', '.')
    } else if (s.indexOf('.') >= 0) {
      var p = s.split('.')
      if (p.length > 2 || p[p.length - 1].length === 3) s = s.replace(/\./g, '')
    }
    var n = parseFloat(s)
    if (isNaN(n) || n <= 0 || n >= 100000000) return null
    return Math.round(n * 100) / 100
  }
  var valores = function (texto) {
    var t = String(texto)
    t = t.replace(/\b\d{1,2}\/\d{1,2}(\/\d{2,4})?\b/g, ' ')
    t = t.replace(/\b\d{1,2}:\d{2}(:\d{2})?\b/g, ' ')
    t = t.replace(/\b\d{1,2}\s?h(\s?\d{2})?\b/gi, ' ')
    t = t.replace(/\(\d{2}\)\s?\d{4,5}[-\s]?\d{4}/g, ' ')
    t = t.replace(/\b\d{4,5}[-\s]\d{4}\b/g, ' ')
    t = t.replace(/\b\d{10,13}\b/g, ' ')
    t = t.replace(/\b(19|20)\d{2}\b/g, ' ')
    var achados = []
    var re = /\d+(?:[.,]\d+)*/g
    var m
    while ((m = re.exec(t)) !== null) {
      var n = numero(m[0])
      if (n !== null) achados.push(n)
    }
    return achados
  }
  var ehReceita = function (texto) {
    return /\b(recebi|recebido|receita|entrou|caiu|sal[aá]rio|pagaram|depositaram|reembolso|estorno|vendi|venda)\b/i.test(
      String(texto),
    )
  }
  var descricao = function (texto) {
    var t = String(texto).replace(/R\$/gi, ' ').replace(/reais/gi, ' ').replace(/\s+/g, ' ').trim()
    return (t === '' ? 'Lançamento via WhatsApp' : t).slice(0, 140)
  }
  var textoDe = function (msg) {
    if (!msg) return ''
    var t = msg.conversation || ''
    if (!t && msg.extendedTextMessage) t = msg.extendedTextMessage.text || ''
    if (!t && msg.imageMessage) t = msg.imageMessage.caption || '[foto]'
    if (!t && msg.documentMessage) t = msg.documentMessage.caption || '[documento]'
    if (!t && msg.audioMessage) t = '[áudio]'
    if (!t && msg.videoMessage) t = msg.videoMessage.caption || '[vídeo]'
    return String(t || '')
  }
  var dataDe = function (texto, tsBruto) {
    var m = String(texto).match(/\b(\d{1,2})\/(\d{1,2})(?:\/(\d{2,4}))?\b/)
    var base = new Date()
    var ts = parseInt(tsBruto, 10)
    if (!isNaN(ts) && ts > 1000000000) base = new Date(ts * 1000)
    var ano = base.getUTCFullYear()
    if (m) {
      var d = parseInt(m[1], 10)
      var mo = parseInt(m[2], 10)
      var an = m[3] ? parseInt(m[3], 10) : 0
      if (an > 0) ano = an < 100 ? 2000 + an : an
      if (d >= 1 && d <= 31 && mo >= 1 && mo <= 12) {
        if (d <= new Date(Date.UTC(ano, mo, 0)).getUTCDate()) return dataIso(ano, mo, d)
      }
    }
    return dataIso(base.getUTCFullYear(), base.getUTCMonth() + 1, base.getUTCDate())
  }
  var donoDe = function (instancia) {
    var mapa = {}
    var bruto = env('WHATSAPP_FIN_USUARIOS')
    if (bruto) {
      try {
        mapa = JSON.parse(bruto)
      } catch (_) {
        mapa = {}
      }
    }
    // Só o mapa explícito decide de quem é a mensagem. Sem mapa o webhook NÃO
    // grava: a versão anterior usava "primeiro usuário do banco" e gravou na
    // conta errada (teste@financas.app) em vez da conta com a base.
    var email = mapa[instancia] || ''
    if (!email) return null
    try {
      return $app.findAuthRecordByEmail('users', email)
    } catch (_) {
      return null
    }
  }
  var contaDe = function (uid) {
    var cs = $app.findRecordsByFilter('contas', 'user_id = "' + aspas(uid) + '"', 'created', 1, 0)
    return cs.length > 0 ? cs[0].id : ''
  }
  var categoriaDe = function (uid, texto, tipo) {
    var cats = $app.findRecordsByFilter(
      'categorias_user',
      'user_id = "' + aspas(uid) + '" && tipo = "' + aspas(tipo) + '"',
      'ordem',
      200,
      0,
    )
    var alvo = String(texto).toLowerCase()
    for (var i = 0; i < cats.length; i++) {
      var nome = String(cats[i].getString('nome') || '').toLowerCase()
      if (nome.length >= 3 && alvo.indexOf(nome) >= 0) return cats[i].id
    }
    return ''
  }
  var registrar = function (uid, inst, tel, txt, idMsg, status, motivo, lanc, val, dt, tp) {
    try {
      var r = new Record($app.findCollectionByNameOrId('entradas_whatsapp'))
      r.set('user_id', uid)
      r.set('instancia', String(inst || '').slice(0, 80))
      r.set('telefone', String(tel || '').slice(0, 30))
      r.set('texto', String(txt || '').slice(0, 1000))
      r.set('evolution_id', String(idMsg || '').slice(0, 120))
      r.set('status', status)
      if (motivo) r.set('motivo', String(motivo).slice(0, 200))
      if (lanc) r.set('lancamento_id', String(lanc).slice(0, 20))
      if (typeof val === 'number') r.set('valor_interpretado', val)
      if (dt) r.set('data_interpretada', dt)
      if (tp) r.set('tipo_interpretado', tp)
      $app.save(r)
    } catch (err) {
      console.error('[whatsapp-fin] entradas_whatsapp: ' + String(err))
    }
  }

  var chave = env('EVOLUTION_WEBHOOK_KEY')
  if (!chave) {
    return e.json(503, { ok: false, erro: 'nao_configurado' })
  }
  var recebida = ''
  try {
    recebida = e.request.header.get('apikey') || ''
  } catch (_) {
    recebida = ''
  }
  if (!recebida || recebida !== chave) {
    return e.json(401, { ok: false, erro: 'Webhook não autorizado.' })
  }

  var dados = {}
  try {
    var info = e.requestInfo()
    dados = (info && info.body) || {}
  } catch (_) {
    dados = {}
  }
  var evento = String(dados.event || '')
  if (evento.indexOf('messages.upsert') !== 0) {
    return e.json(200, { ok: true, ignorado: evento || '(sem evento)' })
  }

  var instancia = String(dados.instance || dados.instanceName || '')
  var k = (dados.data && dados.data.key) || {}
  var remetente = String(k.remoteJid || '')
  if (!remetente || remetente.indexOf('@g.us') > 0 || remetente.indexOf('@status') === 0) {
    return e.json(200, { ok: true, ignorado: 'grupo ou status' })
  }
  // O titular falando consigo mesmo: fromMe=true é a forma principal de uso
  // (o dono manda "padaria 32,50" do próprio celular). Antes isso era
  // descartado e o desenho aprovado em 05/12 não funcionava.
  // Terceiro só entra se o telefone estiver na whitelist da instância.
  var deCasa = k.fromMe === true
  if (!deCasa) {
    var listaPermitidos = ''
    try {
      listaPermitidos = $os.getenv('WHATSAPP_TELEFONES_PERMITIDOS') || ''
    } catch (_) {
      listaPermitidos = ''
    }
    var telefoneLigado = String(remetente).split('@')[0]
    var liberado = false
    var itensLista = listaPermitidos.split(',')
    for (var il = 0; il < itensLista.length; il++) {
      var digitos = String(itensLista[il]).replace(/[^0-9]/g, '')
      if (digitos !== '' && digitos === telefoneLigado) liberado = true
    }
    if (!liberado) {
      return e.json(200, {
        ok: true,
        ignorado: 'numero nao autorizado',
        telefone: telefoneLigado,
      })
    }
  }
  var idMsg = String(k.id || '').replace(/[^A-Za-z0-9_.:\-]/g, '')
  if (!idMsg) {
    console.error('[whatsapp-fin] sem key.id — instancia=' + instancia)
    return e.json(200, { ok: true, ignorado: 'sem key.id' })
  }
  var tele = remetente.split('@')[0]
  var texto = textoDe(dados.data && dados.data.message)
  if (texto === '') {
    return e.json(200, { ok: true, ignorado: 'sem texto' })
  }

  var dono = donoDe(instancia)
  if (!dono) {
    return e.json(200, { ok: false, ignorado: 'sem_usuario_dono' })
  }
  var uid = dono.id
  var chaveExt = 'wa:' + idMsg

  var ja = $app.findRecordsByFilter(
    'lancamentos_user',
    'user_id = "' + aspas(uid) + '" && chave_externa = "' + aspas(chaveExt) + '"',
    '',
    1,
    0,
  )
  if (ja.length > 0) {
    return e.json(200, { ok: true, duplicado: true, id: ja[0].id })
  }

  var vals = valores(texto)
  var unicos = []
  for (var i = 0; i < vals.length; i++) {
    if (unicos.indexOf(vals[i]) < 0) unicos.push(vals[i])
  }
  if (unicos.length === 0) {
    registrar(uid, instancia, tele, texto, idMsg, 'nao_entendido', 'sem valor identificado')
    return e.json(200, { ok: true, ignorado: 'sem_valor' })
  }
  if (unicos.length > 1) {
    registrar(
      uid,
      instancia,
      tele,
      texto,
      idMsg,
      'nao_entendido',
      'mais de um valor: ' + unicos.join(' / '),
    )
    return e.json(200, { ok: true, ignorado: 'valores_ambiguos', valores: unicos })
  }

  var valor = unicos[0]
  var tipo = ehReceita(texto) ? 'receita' : 'despesa'
  var dt = dataDe(texto, dados.data && dados.data.messageTimestamp)
  var reg = new Record($app.findCollectionByNameOrId('lancamentos_user'))
  reg.set('user_id', uid)
  reg.set('data', dt)
  reg.set('valor', valor)
  reg.set('tipo', tipo)
  reg.set('descricao', descricao(texto))
  reg.set('pago', true)
  reg.set('chave_externa', chaveExt)
  reg.set('fonte', 'whatsapp')
  reg.set('observacao', ('WhatsApp ' + instancia + ': ' + texto).slice(0, 300))
  var conta = contaDe(uid)
  if (conta) reg.set('conta_id', conta)
  var cat = categoriaDe(uid, texto, tipo)
  if (cat) reg.set('categoria_id', cat)

  try {
    $app.save(reg)
  } catch (err) {
    var msg = String(err)
    if (msg.indexOf('UNIQUE') >= 0 || msg.indexOf('unique') >= 0) {
      return e.json(200, { ok: true, duplicado: true })
    }
    console.error('[whatsapp-fin] gravar ' + chaveExt + ': ' + msg)
    return e.json(500, { ok: false, erro: 'falha_gravacao' })
  }

  registrar(uid, instancia, tele, texto, idMsg, 'recebido', '', reg.id, valor, dt, tipo)
  return e.json(200, {
    ok: true,
    id: reg.id,
    instancia: instancia,
    valor: valor,
    tipo: tipo,
    data: dt,
    chave_externa: chaveExt,
  })
})

routerAdd('GET', '/backend/v1/whatsapp/diagnostico', (e) => {
  if (!e.requestInfo().auth) {
    return e.json(401, { ok: false, erro: 'Sessão necessária.' })
  }
  var temChave = false
  try {
    temChave = ($os.getenv('EVOLUTION_WEBHOOK_KEY') || '') !== ''
  } catch (_) {}
  var total = 0
  try {
    total = $app.findRecordsByFilter('lancamentos_user', '', '', 5000, 0).length
  } catch (_) {}
  var whats = 0
  try {
    whats = $app.findRecordsByFilter('lancamentos_user', 'fonte = "whatsapp"', '', 5000, 0).length
  } catch (_) {}
  var entradas = 0
  try {
    entradas = $app.findRecordsByFilter('entradas_whatsapp', '', '', 5000, 0).length
  } catch (_) {}
  var naoEntendidas = 0
  try {
    naoEntendidas = $app.findRecordsByFilter(
      'entradas_whatsapp',
      'status = "nao_entendido"',
      '',
      5000,
      0,
    ).length
  } catch (_) {}
  // Última linha recebida pelo WhatsApp — prova de persistência (sem o texto).
  var ultima = null
  try {
    var ls = $app.findRecordsByFilter('lancamentos_user', 'fonte = "whatsapp"', '-created', 1, 0)
    if (ls.length > 0) {
      var r = ls[0]
      var email = ''
      try {
        email = String($app.findRecordById('users', r.getString('user_id')).getString('email'))
      } catch (_) {}
      ultima = {
        id: r.id,
        data: r.getString('data'),
        valor: r.getFloat('valor'),
        tipo: r.getString('tipo'),
        chave_externa: r.getString('chave_externa'),
        user_id: r.getString('user_id'),
        usuario_email: email,
        created: r.getString('created'),
      }
    }
  } catch (_) {}
  return e.json(200, {
    ok: true,
    chave_configurada: temChave,
    rota: '/backend/v1/whatsapp/webhook',
    mapa_configurado: ($os.getenv('WHATSAPP_FIN_USUARIOS') || '') !== '',
    contas: (function () {
      var lista = []
      try {
        var us = $app.findRecordsByFilter('users', '', 'created', 50, 0)
        for (var u = 0; u < us.length; u++) {
          var q = 0
          try {
            q = $app.findRecordsByFilter(
              'lancamentos_user',
              'user_id = "' + us[u].id + '"',
              '',
              5000,
              0,
            ).length
          } catch (_) {}
          lista.push({ email: us[u].getString('email'), user_id: us[u].id, lancamentos: q })
        }
      } catch (_) {}
      return lista
    })(),
    lancamentos_total: total,
    lancamentos_whatsapp: whats,
    entradas_whatsapp: entradas,
    entradas_nao_entendidas: naoEntendidas,
    ultima_whatsapp: ultima,
  })
})
