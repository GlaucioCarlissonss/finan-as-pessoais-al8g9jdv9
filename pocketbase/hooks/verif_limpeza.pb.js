/// Contagem de verificação (temporária, read-only) — protegida pelo apikey.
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
  var contar = function (filtro) {
    try {
      return $app.findRecordsByFilter('lancamentos_user', filtro, '', 5000, 0).length
    } catch (_) {
      return -1
    }
  }
  var whats = []
  try {
    var ws = $app.findRecordsByFilter('lancamentos_user', 'fonte = "whatsapp"', '-created', 10, 0)
    for (var i = 0; i < ws.length; i++) {
      whats.push({
        chave: ws[i].getString('chave_externa'),
        valor: ws[i].getFloat('valor'),
        tipo: ws[i].getString('tipo'),
        desc: ws[i].getString('descricao'),
        created: ws[i].getString('created'),
      })
    }
  } catch (_) {}
  return e.json(200, {
    ok: true,
    total_lancamentos: contar(''),
    fonte_whatsapp: contar('fonte = "whatsapp"'),
    ultimos_whatsapp: whats,
  })
})
