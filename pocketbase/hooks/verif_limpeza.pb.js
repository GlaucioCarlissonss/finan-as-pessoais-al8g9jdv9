/// Contagem de verificação (temporária, read-only) — protegida pelo apikey.
/// Lê do banco: total de lançamentos e resíduos de teste. Não escreve nada.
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
  return e.json(200, {
    ok: true,
    total_lancamentos: contar(''),
    fonte_whatsapp: contar('fonte = "whatsapp"'),
    teste_verif: contar('chave_externa ~ "wa:VERIF-"'),
    teste_fromme: contar('chave_externa ~ "wa:FROMME-REAL-"'),
  })
})
