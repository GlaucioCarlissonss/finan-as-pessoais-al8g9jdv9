/// Verificação temporária (read-only): cartões como a TELA lê.
/// A API pública devolve vazio por RLS, então só o servidor enxerga.
routerAdd('GET', '/backend/v1/whatsapp/ver-cartoes', (e) => {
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
  if (!chave || recebida !== chave) return e.json(401, { ok: false })

  var lista = []
  try {
    var rs = $app.findRecordsByFilter('cartoes_fatura', '', 'nome', 100, 0)
    for (var i = 0; i < rs.length; i++) {
      var r = rs[i]
      lista.push({
        nome: r.getString('nome'),
        titular: r.getString('titular'),
        final: r.getString('final'),
        limite_total: r.getFloat('limite_total'),
        dia_fechamento: r.getFloat('dia_fechamento'),
        dia_vencimento: r.getFloat('dia_vencimento'),
      })
    }
  } catch (err) {
    return e.json(500, { ok: false, erro: String(err) })
  }
  var legado = -1
  try {
    legado = $app.findRecordsByFilter('cartoes', '', 'nome', 100, 0).length
  } catch (_) {}
  var lanc = -1
  try {
    lanc = $app.findRecordsByFilter('lancamentos_user', '', '', 100000, 0).length
  } catch (_) {}
  return e.json(200, {
    ok: true,
    total_cartoes_fatura: lista.length,
    cartoes: lista,
    legado: legado,
    lancamentos: lanc,
  })
})
