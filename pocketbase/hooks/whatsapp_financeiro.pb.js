/// Financeiro (Skip 81359) — entrada de lançamentos por WhatsApp.
///
/// Rota pública (chamada pela Evolution API da VPS):
///   POST /backend/v1/whatsapp/webhook
///
/// Autenticação: header `apikey` igual ao secret EVOLUTION_WEBHOOK_KEY.
/// Sem secret configurado a rota responde 503 (fail-closed): sem secret não há
/// como distinguir a Evolution de um estranho.
///
/// O que grava: uma linha em `lancamentos_user` com
///   user_id       → dono da instância (nunca vem do corpo da requisição)
///   data          → data citada na mensagem, senão a da mensagem, senão hoje
///   valor         → número interpretado do texto
///   tipo          → receita (verbo de entrada) ou despesa
///   descricao     → texto limpo, máx 140
///   pago          → true (a mensagem relata algo que já aconteceu)
///   chave_externa → 'wa:<key.id>'  (idempotência)
///   fonte         → 'whatsapp'
///
/// Idempotência: índice único parcial (user_id, chave_externa) WHERE chave_externa != ''.
/// Reentrega da Evolution devolve 200 {duplicado:true} e não grava de novo.
///
/// Recusas (respondem 200, gravam em entradas_whatsapp e NÃO viram lançamento,
/// para a Evolution não reentregar em loop):
///   - mensagem de grupo (@g.us), status@broadcast, fromMe=true
///   - sem key.id (não há como deduplicar)
///   - sem valor no texto      → {ignorado:'sem_valor'}
///   - mais de um valor        → {ignorado:'valores_ambiguos', valores:[...]}
///
/// JSVM do PocketBase: corpo lê-se com e.requestInfo().body; sem rest params.

var FIN_LANC = 'lancamentos_user'
var FIN_CHAVE_PREFIXO = 'wa:'

function finEnv(nome) {
  try {
    return $os.getenv(nome) || ''
  } catch (_) {
    return ''
  }
}

function finBody(e) {
  try {
    var info = e.requestInfo()
    var b = info && info.body
    return b && typeof b === 'object' ? b : {}
  } catch (_) {
    return {}
  }
}

/** Escapa um valor para uso dentro de um literal "..." em filtro do PocketBase. */
function finAspas(v) {
  return String(v).replace(/\\/g, '\\\\').replace(/"/g, '\\"')
}

/** Só aceita caracteres seguros de id de mensagem (o id vem de fora). */
function finChaveLimpa(id) {
  return String(id || '').replace(/[^A-Za-z0-9_.:\-]/g, '')
}

function finPad2(n) {
  return (n < 10 ? '0' : '') + n
}

/** Data no formato do PocketBase, sempre ao meio-dia UTC (nunca vira o dia anterior). */
function finDataIso(ano, mes, dia) {
  return String(ano) + '-' + finPad2(mes) + '-' + finPad2(dia) + ' 12:00:00.000Z'
}

/**
 * Acha a data citada no texto (dd/mm ou dd/mm/aaaa). Sem data no texto, usa a
 * data da mensagem (messageTimestamp em segundos) e, sem ela, hoje.
 */
function finData(texto, timestampSegundos) {
  var m = String(texto).match(/\b(\d{1,2})\/(\d{1,2})(?:\/(\d{2,4}))?\b/)
  var base = new Date()
  if (timestampSegundos && !isNaN(parseInt(timestampSegundos, 10))) {
    var ts = parseInt(timestampSegundos, 10)
    if (ts > 1000000000) base = new Date(ts * 1000)
  }
  var ano = base.getUTCFullYear()
  if (m) {
    var dia = parseInt(m[1], 10)
    var mes = parseInt(m[2], 10)
    var anoTexto = m[3] ? parseInt(m[3], 10) : 0
    if (anoTexto > 0) ano = anoTexto < 100 ? 2000 + anoTexto : anoTexto
    if (dia >= 1 && dia <= 31 && mes >= 1 && mes <= 12) {
      // 31/02 não existe: só aceita o dia que o mês realmente tem.
      var ultimoDia = new Date(Date.UTC(ano, mes, 0)).getUTCDate()
      if (dia <= ultimoDia) return finDataIso(ano, mes, dia)
    }
  }
  return finDataIso(base.getUTCFullYear(), base.getUTCMonth() + 1, base.getUTCDate())
}

/** Converte um número escrito em português ("1.234,56", "45,90", "45.90"). */
function finNumero(bruto) {
  var s = String(bruto).replace(/[^\d.,]/g, '')
  if (s === '') return null
  var temVirgula = s.indexOf(',') >= 0
  var temPonto = s.indexOf('.') >= 0
  if (temVirgula) {
    s = s.replace(/\./g, '').replace(',', '.')
  } else if (temPonto) {
    var partes = s.split('.')
    var ultima = partes[partes.length - 1]
    if (partes.length > 2 || ultima.length === 3) {
      // 1.234 ou 1.234.567 = separador de milhar
      s = s.replace(/\./g, '')
    }
  }
  var n = parseFloat(s)
  if (isNaN(n) || n <= 0 || n >= 100000000) return null
  return Math.round(n * 100) / 100
}

/**
 * Todos os valores plausíveis do texto. Datas, horas, telefones e anos são
 * removidos antes, para "paguei 45 no dia 05/12 às 14h" achar só o 45.
 */
function finValores(texto) {
  var t = String(texto)
  t = t.replace(/\b\d{1,2}\/\d{1,2}(\/\d{2,4})?\b/g, ' ') // datas 05/12
  t = t.replace(/\b\d{1,2}:\d{2}(:\d{2})?\b/g, ' ') // horas 14:30
  t = t.replace(/\b\d{1,2}\s?h(\s?\d{2})?\b/gi, ' ') // horas 14h / 14h30
  t = t.replace(/\(\d{2}\)\s?\d{4,5}[-\s]?\d{4}/g, ' ') // telefone (21) 99999-9999
  t = t.replace(/\b\d{4,5}[-\s]\d{4}\b/g, ' ') // telefone 99999-9999
  t = t.replace(/\b\d{10,13}\b/g, ' ') // telefone cru
  t = t.replace(/\b(19|20)\d{2}\b/g, ' ') // ano solto (2026)
  var achados = []
  var re = /\d+(?:[.,]\d+)*/g
  var m
  while ((m = re.exec(t)) !== null) {
    var n = finNumero(m[0])
    if (n !== null) achados.push(n)
  }
  return achados
}

function finReceita(texto) {
  return /\b(recebi|recebido|receita|entrou|caiu|sal[aá]rio|pagaram|depositaram|reembolso|estorno|vendi|venda)\b/i.test(
    String(texto),
  )
}

/** Texto limpo para a descrição: sem R$, sem repetição de espaço, máx 140. */
function finDescricao(texto) {
  var t = String(texto).replace(/R\$/gi, ' ').replace(/reais/gi, ' ').replace(/\s+/g, ' ').trim()
  if (t === '') t = 'Lançamento via WhatsApp'
  return t.slice(0, 140)
}

/** Texto da mensagem, na mesma cascata do módulo de TI. */
function finTexto(msg) {
  if (!msg) return ''
  var t = msg.conversation || ''
  if (!t && msg.extendedTextMessage) t = msg.extendedTextMessage.text || ''
  if (!t && msg.imageMessage) t = msg.imageMessage.caption || '[foto]'
  if (!t && msg.documentMessage) t = msg.documentMessage.caption || '[documento]'
  if (!t && msg.audioMessage) t = '[áudio]'
  if (!t && msg.videoMessage) t = msg.videoMessage.caption || '[vídeo]'
  return String(t || '')
}

/**
 * Dono da instância. Nunca vem do corpo da requisição: aceitar user_id no body
 * seria escrever na conta de qualquer um.
 * Ordem: secret WHATSAPP_FIN_USUARIOS (JSON {"instancia":"email"}) → primeiro
 * usuário do banco (o app é pessoal do dono).
 */
function finDono(app, instancia) {
  var mapa = {}
  var bruto = finEnv('WHATSAPP_FIN_USUARIOS')
  if (bruto) {
    try {
      mapa = JSON.parse(bruto)
    } catch (_) {
      mapa = {}
    }
  }
  var email = mapa[instancia] || ''
  if (email) {
    try {
      return app.findAuthRecordByEmail('users', email)
    } catch (_) {
      return null
    }
  }
  try {
    var us = app.findRecordsByFilter('users', '', 'created', 1, 0)
    return us.length > 0 ? us[0] : null
  } catch (_) {
    return null
  }
}

/** Conta padrão do dono (a primeira), para o lançamento não ficar sem caixa. */
function finConta(app, uid) {
  try {
    var cs = app.findRecordsByFilter('contas', 'user_id = "' + finAspas(uid) + '"', 'created', 1, 0)
    return cs.length > 0 ? cs[0].id : ''
  } catch (_) {
    return ''
  }
}

/** Categoria do dono que case o texto (senão vazio — não inventa categoria). */
function finCategoria(app, uid, texto, tipo) {
  try {
    var cats = app.findRecordsByFilter(
      'categorias_user',
      'user_id = "' + finAspas(uid) + '" && tipo = "' + finAspas(tipo) + '"',
      'ordem',
      200,
      0,
    )
    var alvo = String(texto).toLowerCase()
    for (var i = 0; i < cats.length; i++) {
      var nome = String(cats[i].getString('nome') || '').toLowerCase()
      if (nome.length >= 3 && alvo.indexOf(nome) >= 0) return cats[i].id
    }
  } catch (_) {}
  return ''
}

/** Registra a mensagem crua em entradas_whatsapp. Nunca derruba o webhook. */
function finRegistrar(
  app,
  uid,
  instancia,
  telefone,
  texto,
  idMensagem,
  status,
  motivo,
  lancId,
  valor,
  dataIso,
  tipo,
) {
  try {
    var col = app.findCollectionByNameOrId('entradas_whatsapp')
    var r = new Record(col)
    r.set('user_id', uid)
    r.set('instancia', String(instancia || '').slice(0, 80))
    r.set('telefone', String(telefone || '').slice(0, 30))
    r.set('texto', String(texto || '').slice(0, 1000))
    r.set('evolution_id', String(idMensagem || '').slice(0, 120))
    r.set('status', status)
    if (motivo) r.set('motivo', String(motivo).slice(0, 200))
    if (lancId) r.set('lancamento_id', String(lancId).slice(0, 20))
    if (typeof valor === 'number') r.set('valor_interpretado', valor)
    if (dataIso) r.set('data_interpretada', dataIso)
    if (tipo) r.set('tipo_interpretado', tipo)
    app.save(r)
  } catch (err) {
    try {
      console.error('[whatsapp-fin] entradas_whatsapp falhou: ' + String(err))
    } catch (_) {}
  }
}

// ---------------------------------------------------------------------------
// POST /backend/v1/whatsapp/webhook
// ---------------------------------------------------------------------------
routerAdd('POST', '/backend/v1/whatsapp/webhook', (e) => {
  var chaveEsperada = finEnv('EVOLUTION_WEBHOOK_KEY')
  if (!chaveEsperada) {
    return e.json(503, {
      ok: false,
      erro: 'nao_configurado',
      mensagem: 'Secret EVOLUTION_WEBHOOK_KEY não preenchido no backend.',
    })
  }
  var recebida = ''
  try {
    recebida = e.request.header.get('apikey') || ''
  } catch (_) {
    recebida = ''
  }
  if (!recebida || recebida !== chaveEsperada) {
    return e.json(401, { ok: false, erro: 'Webhook não autorizado.' })
  }

  var dados = finBody(e)
  var evento = String(dados.event || '')
  if (evento.indexOf('messages.upsert') !== 0) {
    return e.json(200, { ok: true, ignorado: evento || '(sem evento)' })
  }

  var instancia = String(dados.instance || dados.instanceName || '')
  var chave = (dados.data && dados.data.key) || {}
  var remetente = String(chave.remoteJid || '')
  if (!remetente || remetente.indexOf('@g.us') > 0 || remetente.indexOf('@status') === 0) {
    return e.json(200, { ok: true, ignorado: 'grupo ou status' })
  }
  if (chave.fromMe === true) {
    return e.json(200, { ok: true, ignorado: 'mensagem enviada por nós' })
  }
  var idMensagem = finChaveLimpa(chave.id)
  if (!idMensagem) {
    // Sem id não há como deduplicar: gravar duplicaria a cada reentrega.
    try {
      console.error('[whatsapp-fin] mensagem sem key.id descartada — instancia=' + instancia)
    } catch (_) {}
    return e.json(200, { ok: true, ignorado: 'sem key.id' })
  }

  var telefone = remetente.split('@')[0]
  var texto = finTexto(dados.data && dados.data.message)
  if (texto === '') {
    return e.json(200, { ok: true, ignorado: 'sem texto' })
  }

  var dono = finDono($app, instancia)
  if (!dono) {
    return e.json(200, { ok: false, ignorado: 'sem_usuario_dono', instancia: instancia })
  }
  var uid = dono.id
  var chaveExterna = FIN_CHAVE_PREFIXO + idMensagem

  // Dedup explícita, antes de qualquer escrita (o índice único é a 2ª camada).
  try {
    var ja = $app.findRecordsByFilter(
      FIN_LANC,
      'user_id = "' + finAspas(uid) + '" && chave_externa = "' + finAspas(chaveExterna) + '"',
      '',
      1,
      0,
    )
    if (ja.length > 0) {
      return e.json(200, { ok: true, duplicado: true, id: ja[0].id })
    }
  } catch (_) {}

  var valores = finValores(texto)
  var distintos = []
  for (var i = 0; i < valores.length; i++) {
    if (distintos.indexOf(valores[i]) < 0) distintos.push(valores[i])
  }

  if (distintos.length === 0) {
    // Não vira lançamento, mas não some: fica na conferência com o motivo.
    finRegistrar(
      $app,
      uid,
      instancia,
      telefone,
      texto,
      idMensagem,
      'nao_entendido',
      'sem valor identificado',
    )
    return e.json(200, { ok: true, ignorado: 'sem_valor' })
  }
  if (distintos.length > 1) {
    // "45 no mercado e 30 no posto": separar seria adivinhar. Guarda o cru.
    finRegistrar(
      $app,
      uid,
      instancia,
      telefone,
      texto,
      idMensagem,
      'nao_entendido',
      'mais de um valor: ' + distintos.join(' / '),
    )
    return e.json(200, { ok: true, ignorado: 'valores_ambiguos', valores: distintos })
  }

  var valor = distintos[0]
  var tipo = finReceita(texto) ? 'receita' : 'despesa'
  var dataIso = finData(texto, dados.data && dados.data.messageTimestamp)

  var colecao = $app.findCollectionByNameOrId(FIN_LANC)
  var reg = new Record(colecao)
  reg.set('user_id', uid)
  reg.set('data', dataIso)
  reg.set('valor', valor)
  reg.set('tipo', tipo)
  reg.set('descricao', finDescricao(texto))
  reg.set('pago', true)
  reg.set('chave_externa', chaveExterna)
  reg.set('fonte', 'whatsapp')
  reg.set('observacao', ('WhatsApp ' + instancia + ': ' + texto).slice(0, 300))
  var contaId = finConta($app, uid)
  if (contaId) reg.set('conta_id', contaId)
  var categoriaId = finCategoria($app, uid, texto, tipo)
  if (categoriaId) reg.set('categoria_id', categoriaId)

  try {
    $app.save(reg)
  } catch (err) {
    var msg = String(err)
    if (msg.indexOf('UNIQUE') >= 0 || msg.indexOf('unique') >= 0) {
      return e.json(200, { ok: true, duplicado: true })
    }
    try {
      console.error('[whatsapp-fin] falha ao gravar ' + chaveExterna + ': ' + msg)
    } catch (_) {}
    // 500 de propósito: a Evolution reentrega e a dedup protege a 2ª tentativa.
    return e.json(500, { ok: false, erro: 'falha_gravacao' })
  }

  finRegistrar(
    $app,
    uid,
    instancia,
    telefone,
    texto,
    idMensagem,
    'recebido',
    '',
    reg.id,
    valor,
    dataIso,
    tipo,
  )

  return e.json(200, {
    ok: true,
    id: reg.id,
    instancia: instancia,
    valor: valor,
    tipo: tipo,
    data: dataIso,
    chave_externa: chaveExterna,
  })
})

// ---------------------------------------------------------------------------
// GET /backend/v1/whatsapp/diagnostico — só sessão; mostra o que está ligado.
// Serve para provar a rota sem escrever nada.
// ---------------------------------------------------------------------------
routerAdd('GET', '/backend/v1/whatsapp/diagnostico', (e) => {
  if (!e.requestInfo().auth) {
    return e.json(401, { ok: false, erro: 'Sessão necessária.' })
  }
  var total = 0
  var doWhats = 0
  try {
    total = $app.countRecords(FIN_LANC)
    doWhats = $app.countRecords(FIN_LANC, "fonte = 'whatsapp'")
  } catch (_) {}
  return e.json(200, {
    ok: true,
    chave_configurada: finEnv('EVOLUTION_WEBHOOK_KEY') !== '',
    rota: '/backend/v1/whatsapp/webhook',
    lancamentos_total: total,
    lancamentos_whatsapp: doWhats,
  })
})
