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
  // Procura pelo lançamento do dono das 23:37 (Padaria 10,00).
  var padaria = []
  try {
    var ps = $app.findRecordsByFilter(
      'lancamentos_user',
      'chave_externa = "wa:3A51EE29015E1DCDEA89" || descricao ~ "Padaria 10"',
      '-created',
      10,
      0,
    )
    for (var i = 0; i < ps.length; i++) {
      padaria.push({
        id: ps[i].id,
        chave: ps[i].getString('chave_externa'),
        desc: ps[i].getString('descricao'),
        valor: ps[i].getFloat('valor'),
        fonte: ps[i].getString('fonte'),
        created: ps[i].getString('created'),
      })
    }
  } catch (_) {}
  // Últimos de hoje, para eu ver até onde chegou.
  var recentes = []
  try {
    var ult = $app.findRecordsByFilter('lancamentos_user', '', '-created', 8, 0)
    for (var u = 0; u < ult.length; u++) {
      recentes.push({
        chave: ult[u].getString('chave_externa'),
        desc: ult[u].getString('descricao'),
        valor: ult[u].getFloat('valor'),
        fonte: ult[u].getString('fonte'),
        created: ult[u].getString('created'),
      })
    }
  } catch (_) {}
  return e.json(200, {
    ok: true,
    total_lancamentos: contar(''),
    fonte_whatsapp: contar('fonte = "whatsapp"'),
    padaria: padaria,
    recentes: recentes,
  })
})
