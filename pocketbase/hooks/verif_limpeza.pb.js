/// Contagem de verificação (temporária, read-only) — protegida pelo apikey.
/// Mostra de QUEM é cada lançamento vindo do WhatsApp: user_id e e-mail.
/// Se o e-mail não for o da conta que o dono usa para entrar, o lançamento
/// existe mas não aparece para ele — é essa a suspeita a testar.
routerAdd('GET', '/backend/v1/whatsapp/contagem-limpeza', (e) => {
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
  var emailDe = function (uid) {
    try {
      return String($app.findRecordById('users', uid).getString('email'))
    } catch (_) {
      return '(nao achou)'
    }
  }
  var whats = []
  try {
    var ws = $app.findRecordsByFilter('lancamentos_user', 'fonte = "whatsapp"', '-created', 20, 0)
    for (var i = 0; i < ws.length; i++) {
      var uid = ws[i].getString('user_id')
      whats.push({
        id: ws[i].id,
        chave: ws[i].getString('chave_externa'),
        desc: ws[i].getString('descricao'),
        valor: ws[i].getFloat('valor'),
        data: ws[i].getString('data'),
        created: ws[i].getString('created'),
        user_id: uid,
        email: emailDe(uid),
        conta_id: ws[i].getString('conta_id'),
        categoria_id: ws[i].getString('categoria_id'),
      })
    }
  } catch (err) {
    console.log('[contagem] ' + err)
  }
  // Quantos lançamentos cada conta tem — para achar a conta real do dono.
  var contas = []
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
      contas.push({ email: us[u].getString('email'), user_id: us[u].id, lancamentos: q })
    }
  } catch (_) {}
  return e.json(200, { ok: true, whatsapp: whats, contas: contas })
})
