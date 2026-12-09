/// Compartilhamento da carteira com níveis de permissão — pedido do dono
/// (08/12/2026): "cadastro de usuário para que as informações possam ser
/// compartilhadas com níveis de permissões".
///
/// Rotas (todas com sessão de usuário; nenhuma aceita chave de serviço):
///   GET  /backend/v1/compartilhar            -> o que eu compartilhei, o que
///                                               compartilharam comigo e as
///                                               carteiras em que posso escrever
///   POST /backend/v1/compartilhar/criar      -> convida por e-mail (dono, ou
///                                               administrador da carteira)
///   POST /backend/v1/compartilhar/papel      -> muda papel/escopo (SÓ o dono)
///   POST /backend/v1/compartilhar/revogar    -> revoga (dono ou administrador)
///   POST /backend/v1/compartilhar/aceitar    -> o convidado aceita
///
/// Por que isso existe separado da regra de coleção: a regra de coleção
/// (migração 0044) é quem MANDA — ela recusa o dado de quem não tem convite
/// ativo, mesmo por curl. Estas rotas só administram o convite e avisam a
/// pessoa por e-mail. Nenhuma delas devolve lançamento.
///
/// Regra de papel (as duas frases do dono juntas):
///   - "administrador: tudo, inclusive usuários"  -> administrador convida e
///     remove pessoas daquela carteira;
///   - "só ele muda papéis"                       -> trocar papel (e escopo) é
///     SÓ do dono. Administrador não promove nem se promove.
///
/// JSVM: cada callback roda num pool sem enxergar funções de topo — por isso
/// todo auxiliar é declarado DENTRO de cada callback.

var CARTOES_MSG = ''

routerAdd('GET', '/backend/v1/compartilhar', (e) => {
  var TAG = '[compartilhar:listar]'
  var uid = ''
  try {
    uid = e.auth ? String(e.auth.id) : ''
  } catch (_) {
    uid = ''
  }
  if (uid === '') return e.json(401, { ok: false, erro: 'sessao necessaria' })

  var listar = function (filtro) {
    try {
      return $app.findRecordsByFilter('compartilhamentos', filtro, '-created', 200, 0)
    } catch (err) {
      console.error(TAG + ' ' + String(err))
      return []
    }
  }
  var emailDe = function (id) {
    try {
      return String($app.findRecordById('users', id).getString('email'))
    } catch (_) {
      return ''
    }
  }
  var nomeDe = function (id) {
    try {
      return String($app.findRecordById('users', id).getString('name'))
    } catch (_) {
      return ''
    }
  }
  var paraObjeto = function (r) {
    var convidado = r.getString('convidado_id')
    var dono = r.getString('dono_id')
    return {
      id: r.id,
      dono_id: dono,
      dono_email: emailDe(dono),
      dono_nome: nomeDe(dono),
      convidado_id: convidado,
      convidado_email: convidado ? emailDe(convidado) : r.getString('email'),
      convidado_nome: convidado ? nomeDe(convidado) : r.getString('nome'),
      papel: r.getString('papel'),
      status: r.getString('status'),
      todas_contas: r.getBool('todas_contas'),
      todos_cartoes: r.getBool('todos_cartoes'),
      contas: r.getStringSlice('contas'),
      cartoes: r.getStringSlice('cartoes'),
      periodo_de: r.getString('periodo_de'),
      periodo_ate: r.getString('periodo_ate'),
      created: r.getString('created'),
    }
  }

  var comoDono = []
  var rs = listar('dono_id = "' + uid + '"')
  for (var i = 0; i < rs.length; i++) comoDono.push(paraObjeto(rs[i]))

  var comoConvidado = []
  var rs2 = listar(
    'status != "revogado" && (convidado_id = "' +
      uid +
      '" || (convidado_id = "" && email = "' +
      String(e.auth.getString('email') || '').toLowerCase() +
      '"))',
  )
  for (var j = 0; j < rs2.length; j++) comoConvidado.push(paraObjeto(rs2[j]))

  // Carteiras em que posso escrever (editor/administrador) — o front usa para
  // oferecer "lançar na carteira de X".
  var carteiras = []
  for (var k = 0; k < comoConvidado.length; k++) {
    var c = comoConvidado[k]
    if (c.status !== 'ativo') continue
    carteiras.push({
      dono_id: c.dono_id,
      nome: c.dono_nome || c.dono_email,
      papel: c.papel,
      pode_escrever: c.papel === 'editor' || c.papel === 'administrador',
      compartilhamento_id: c.id,
    })
  }

  return e.json(200, {
    ok: true,
    como_dono: comoDono,
    como_convidado: comoConvidado,
    carteiras: carteiras,
  })
})

routerAdd('POST', '/backend/v1/compartilhar/criar', (e) => {
  var TAG = '[compartilhar:criar]'
  var uid = ''
  try {
    uid = e.auth ? String(e.auth.id) : ''
  } catch (_) {
    uid = ''
  }
  if (uid === '') return e.json(401, { ok: false, erro: 'sessao necessaria' })

  var aspas = function (v) {
    return String(v).replace(/\\/g, '\\\\').replace(/"/g, '\\"')
  }

  var body = {}
  try {
    var info = e.requestInfo()
    if (info && info.body && typeof info.body === 'object') body = info.body
  } catch (_) {
    body = {}
  }

  // Carteira alvo: a minha, ou uma em que sou administrador.
  var carteira = String(body.carteira || '').trim() || uid
  var souAdministrador = false
  if (carteira !== uid) {
    try {
      var adm = $app.findRecordsByFilter(
        'compartilhamentos',
        'dono_id = "' +
          aspas(carteira) +
          '" && convidado_id = "' +
          aspas(uid) +
          '" && status = "ativo" && papel = "administrador"',
        '',
        1,
        0,
      )
      souAdministrador = adm.length > 0
    } catch (_) {
      souAdministrador = false
    }
    if (!souAdministrador) {
      return e.json(403, { ok: false, erro: 'voce nao administra essa carteira' })
    }
  }

  var email = String(body.email || '')
    .trim()
    .toLowerCase()
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) {
    return e.json(400, { ok: false, erro: 'e-mail invalido' })
  }
  var meuEmail = ''
  try {
    meuEmail = String(e.auth.getString('email') || '').toLowerCase()
  } catch (_) {
    meuEmail = ''
  }
  if (email === meuEmail)
    return e.json(400, { ok: false, erro: 'nao e possivel convidar voce mesmo' })

  var papel = String(body.papel || 'visualizador').trim()
  if (papel !== 'visualizador' && papel !== 'editor' && papel !== 'administrador') {
    return e.json(400, { ok: false, erro: 'papel deve ser visualizador, editor ou administrador' })
  }

  // Escopo: listas explícitas de contas/cartões OU "todas".
  var lerLista = function (v) {
    if (!v) return []
    if (typeof v === 'string') return [v]
    var out = []
    for (var i = 0; i < v.length; i++) out.push(String(v[i]))
    return out
  }
  var contas = lerLista(body.contas)
  var cartoes = lerLista(body.cartoes)
  var todasContas = body.todas_contas === true || contas.length === 0
  var todosCartoes = body.todos_cartoes === true || cartoes.length === 0

  // Toda conta/cartão do escopo tem de ser da carteira: convite que aponta
  // para dado de terceiro não entra.
  var confere = function (colecao, ids) {
    for (var i = 0; i < ids.length; i++) {
      var ok = false
      try {
        var r = $app.findRecordById(colecao, ids[i])
        ok = r.getString('user_id') === carteira
      } catch (_) {
        ok = false
      }
      if (!ok) return false
    }
    return true
  }
  if (!confere('contas', contas)) return e.json(400, { ok: false, erro: 'conta fora da carteira' })
  if (!confere('cartoes_fatura', cartoes))
    return e.json(400, { ok: false, erro: 'cartao fora da carteira' })

  // Período: guardado no formato do campo `data` (meio-dia UTC), com o fim no
  // último instante do dia — senão o lançamento do dia final ficaria de fora.
  var normaliza = function (v, fim) {
    var s = String(v || '').trim()
    if (s === '') return ''
    var m = s.match(/^(\d{4})-(\d{2})-(\d{2})/)
    if (!m) return ''
    if (fim) return m[1] + '-' + m[2] + '-' + m[3] + ' 23:59:59.999Z'
    return m[1] + '-' + m[2] + '-' + m[3] + ' 00:00:00.000Z'
  }
  var periodoDe = normaliza(body.periodo_de, false)
  var periodoAte = normaliza(body.periodo_ate, true)
  if (periodoDe !== '' && periodoAte !== '' && periodoDe > periodoAte) {
    return e.json(400, { ok: false, erro: 'periodo inicial depois do final' })
  }

  // Convite já existente para o mesmo e-mail nessa carteira: atualiza em vez de
  // duplicar (o índice único parcial também impediria o duplicado).
  var convidadoId = ''
  try {
    convidadoId = String($app.findAuthRecordByEmail('users', email).id)
  } catch (_) {
    convidadoId = ''
  }

  var existente = null
  try {
    var achados = $app.findRecordsByFilter(
      'compartilhamentos',
      'dono_id = "' +
        aspas(carteira) +
        '" && email = "' +
        aspas(email) +
        '" && status != "revogado"',
      '',
      1,
      0,
    )
    if (achados.length > 0) existente = achados[0]
  } catch (_) {
    existente = null
  }

  var registro = existente
  if (!registro) {
    registro = new Record($app.findCollectionByNameOrId('compartilhamentos'))
    registro.set('dono_id', carteira)
    registro.set('email', email)
  }
  registro.set('convidado_id', convidadoId)
  registro.set(
    'nome',
    String(body.nome || '')
      .trim()
      .slice(0, 120),
  )
  registro.set('papel', papel)
  registro.set('status', convidadoId !== '' ? 'ativo' : 'pendente')
  registro.set('todas_contas', todasContas)
  registro.set('todos_cartoes', todosCartoes)
  registro.set('contas', todasContas ? [] : contas)
  registro.set('cartoes', todosCartoes ? [] : cartoes)
  registro.set('periodo_de', periodoDe)
  registro.set('periodo_ate', periodoAte)

  try {
    $app.save(registro)
  } catch (err) {
    console.error(TAG + ' save: ' + String(err))
    return e.json(400, { ok: false, erro: 'nao foi possivel salvar o convite: ' + String(err) })
  }

  // E-mail — falha de e-mail NÃO desfaz o convite (o convite já vale; a
  // pessoa vê o aviso na tela ao entrar).
  var emailEnviado = false
  var avisoEmail = ''
  try {
    var site = ''
    try {
      site = String($os.getenv('SITE_URL') || '').replace(/\/+$/, '')
    } catch (_) {
      site = ''
    }
    var quem = ''
    try {
      quem = String(e.auth.getString('name') || e.auth.getString('email') || '')
    } catch (_) {
      quem = ''
    }
    var papelTxt =
      papel === 'visualizador'
        ? 'Visualizador (só lê)'
        : papel === 'editor'
          ? 'Editor (lança e edita)'
          : 'Administrador (tudo)'
    var msg = new MailerMessage({
      from: {
        address: String($app.settings().meta.senderAddress),
        name: String($app.settings().meta.senderName),
      },
      to: [{ address: email }],
      subject: quem + ' compartilhou a carteira financeira com você',
      html:
        '<div style="font-family:Arial,sans-serif;color:#1a1a1a;max-width:480px;margin:0 auto">' +
        '<h2 style="font-size:18px;margin:0 0 12px">Convite para o Meu Bolso</h2>' +
        '<p style="font-size:14px;line-height:1.5">' +
        quem +
        ' deu a você acesso de <strong>' +
        papelTxt +
        '</strong> à carteira financeira dele.</p>' +
        '<p style="font-size:14px;line-height:1.5">Entre no app e aceite o convite.</p>' +
        '<p><a href="' +
        (site || '#') +
        '/compartilhar" style="display:inline-block;padding:10px 20px;background:#1E2A4A;color:#fff;border-radius:6px;text-decoration:none">Abrir o Meu Bolso</a></p>' +
        '<p style="font-size:12px;color:#666">Se não reconhece este convite, ignore esta mensagem.</p>' +
        '</div>',
    })
    $app.newMailClient().send(msg)
    emailEnviado = true
  } catch (err) {
    avisoEmail = String(err)
    console.error(TAG + ' email: ' + avisoEmail)
  }

  return e.json(200, {
    ok: true,
    id: registro.id,
    status: registro.getString('status'),
    convidado_tem_conta: convidadoId !== '',
    email_enviado: emailEnviado,
    aviso_email: avisoEmail,
  })
})

routerAdd('POST', '/backend/v1/compartilhar/papel', (e) => {
  var TAG = '[compartilhar:papel]'
  var uid = ''
  try {
    uid = e.auth ? String(e.auth.id) : ''
  } catch (_) {
    uid = ''
  }
  if (uid === '') return e.json(401, { ok: false, erro: 'sessao necessaria' })

  var body = {}
  try {
    var info = e.requestInfo()
    if (info && info.body && typeof info.body === 'object') body = info.body
  } catch (_) {
    body = {}
  }
  var id = String(body.id || '')
  if (id === '') return e.json(400, { ok: false, erro: 'id obrigatorio' })

  var reg = null
  try {
    reg = $app.findRecordById('compartilhamentos', id)
  } catch (_) {
    reg = null
  }
  if (!reg) return e.json(404, { ok: false, erro: 'convite nao encontrado' })

  // SÓ O DONO muda papel e escopo (frase literal do pedido). Administrador
  // convida e remove, mas não promove ninguém — nem a si mesmo.
  if (reg.getString('dono_id') !== uid) {
    return e.json(403, { ok: false, erro: 'somente o dono da carteira muda papeis' })
  }

  var papel = String(body.papel || '').trim()
  if (papel !== '' && papel !== 'visualizador' && papel !== 'editor' && papel !== 'administrador') {
    return e.json(400, { ok: false, erro: 'papel invalido' })
  }
  if (papel !== '') reg.set('papel', papel)

  if (body.todas_contas !== undefined) reg.set('todas_contas', body.todas_contas === true)
  if (body.todos_cartoes !== undefined) reg.set('todos_cartoes', body.todos_cartoes === true)
  if (body.contas !== undefined) {
    var cs = []
    if (body.contas && typeof body.contas.length === 'number') {
      for (var i = 0; i < body.contas.length; i++) cs.push(String(body.contas[i]))
    }
    var okc = true
    for (var j = 0; j < cs.length; j++) {
      try {
        if ($app.findRecordById('contas', cs[j]).getString('user_id') !== uid) okc = false
      } catch (_) {
        okc = false
      }
    }
    if (!okc) return e.json(400, { ok: false, erro: 'conta fora da carteira' })
    reg.set('contas', cs)
  }
  if (body.cartoes !== undefined) {
    var ks = []
    if (body.cartoes && typeof body.cartoes.length === 'number') {
      for (var m = 0; m < body.cartoes.length; m++) ks.push(String(body.cartoes[m]))
    }
    var okk = true
    for (var n = 0; n < ks.length; n++) {
      try {
        if ($app.findRecordById('cartoes_fatura', ks[n]).getString('user_id') !== uid) okk = false
      } catch (_) {
        okk = false
      }
    }
    if (!okk) return e.json(400, { ok: false, erro: 'cartao fora da carteira' })
    reg.set('cartoes', ks)
  }

  var normaliza = function (v, fim) {
    var s = String(v || '').trim()
    if (s === '') return ''
    var m = s.match(/^(\d{4})-(\d{2})-(\d{2})/)
    if (!m) return ''
    if (fim) return m[1] + '-' + m[2] + '-' + m[3] + ' 23:59:59.999Z'
    return m[1] + '-' + m[2] + '-' + m[3] + ' 00:00:00.000Z'
  }
  if (body.periodo_de !== undefined) reg.set('periodo_de', normaliza(body.periodo_de, false))
  if (body.periodo_ate !== undefined) reg.set('periodo_ate', normaliza(body.periodo_ate, true))
  if (body.status !== undefined) {
    var st = String(body.status)
    if (st === 'ativo' || st === 'revogado' || st === 'pendente') reg.set('status', st)
  }

  try {
    $app.save(reg)
  } catch (err) {
    console.error(TAG + ' ' + String(err))
    return e.json(400, { ok: false, erro: String(err) })
  }
  return e.json(200, {
    ok: true,
    id: reg.id,
    papel: reg.getString('papel'),
    status: reg.getString('status'),
  })
})

routerAdd('POST', '/backend/v1/compartilhar/revogar', (e) => {
  var uid = ''
  try {
    uid = e.auth ? String(e.auth.id) : ''
  } catch (_) {
    uid = ''
  }
  if (uid === '') return e.json(401, { ok: false, erro: 'sessao necessaria' })

  var body = {}
  try {
    var info = e.requestInfo()
    if (info && info.body && typeof info.body === 'object') body = info.body
  } catch (_) {
    body = {}
  }
  var id = String(body.id || '')
  var reg = null
  try {
    reg = $app.findRecordById('compartilhamentos', id)
  } catch (_) {
    reg = null
  }
  if (!reg) return e.json(404, { ok: false, erro: 'convite nao encontrado' })

  var dono = reg.getString('dono_id')
  var pode = dono === uid
  if (!pode) {
    // administrador da carteira também remove pessoas ("tudo, inclusive usuários")
    try {
      var adm = $app.findRecordsByFilter(
        'compartilhamentos',
        'dono_id = "' +
          dono +
          '" && convidado_id = "' +
          uid +
          '" && status = "ativo" && papel = "administrador"',
        '',
        1,
        0,
      )
      pode = adm.length > 0
    } catch (_) {
      pode = false
    }
  }
  // O convidado também pode sair da carteira sozinho.
  if (!pode && reg.getString('convidado_id') === uid) pode = true
  if (!pode) return e.json(403, { ok: false, erro: 'sem permissao para revogar' })

  reg.set('status', 'revogado')
  try {
    $app.save(reg)
  } catch (err) {
    return e.json(400, { ok: false, erro: String(err) })
  }
  return e.json(200, { ok: true, id: reg.id, status: 'revogado' })
})

routerAdd('POST', '/backend/v1/compartilhar/aceitar', (e) => {
  var uid = ''
  var email = ''
  try {
    uid = e.auth ? String(e.auth.id) : ''
    email = e.auth ? String(e.auth.getString('email') || '').toLowerCase() : ''
  } catch (_) {
    uid = ''
  }
  if (uid === '') return e.json(401, { ok: false, erro: 'sessao necessaria' })

  var body = {}
  try {
    var info = e.requestInfo()
    if (info && info.body && typeof info.body === 'object') body = info.body
  } catch (_) {
    body = {}
  }
  var id = String(body.id || '')
  var reg = null
  try {
    reg = $app.findRecordById('compartilhamentos', id)
  } catch (_) {
    reg = null
  }
  if (!reg) return e.json(404, { ok: false, erro: 'convite nao encontrado' })

  // Só aceita convite endereçado a mim: pelo id do convidado ou pelo e-mail.
  var meu = reg.getString('convidado_id') === uid
  var porEmail =
    reg.getString('convidado_id') === '' && String(reg.getString('email')).toLowerCase() === email
  if (!meu && !porEmail) return e.json(403, { ok: false, erro: 'este convite nao e seu' })
  if (reg.getString('status') === 'revogado') {
    return e.json(400, { ok: false, erro: 'convite revogado' })
  }

  reg.set('convidado_id', uid)
  reg.set('status', 'ativo')
  if (!reg.getString('email')) reg.set('email', email)
  try {
    $app.save(reg)
  } catch (err) {
    return e.json(400, { ok: false, erro: String(err) })
  }
  return e.json(200, {
    ok: true,
    id: reg.id,
    papel: reg.getString('papel'),
    dono_id: reg.getString('dono_id'),
  })
})
