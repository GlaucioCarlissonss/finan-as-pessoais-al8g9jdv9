// 0033_limpa_rascunho_final.js — remove o rascunho deixado pela verificação
// final ("cafe 3,50" na nota para si). Nenhum lançamento foi gravado.
migrate(
  (app) => {
    var n = 0
    try {
      var es = app.findRecordsByFilter('entradas_whatsapp', '', '', 500, 0)
      for (var i = 0; i < es.length; i++) {
        app.delete(es[i])
        n += 1
      }
    } catch (err) {
      console.log('[0033] ' + err)
    }
    var lanc = -1
    try {
      lanc = app.findRecordsByFilter('lancamentos_user', '', '', 100000, 0).length
    } catch (_) {}
    var ents = -1
    try {
      ents = app.findRecordsByFilter('entradas_whatsapp', '', '', 500, 0).length
    } catch (_) {}
    console.log(
      '[0033] RESULTADO entradas_apagadas=' +
        n +
        ' | lancamentos=' +
        lanc +
        ' | entradas_agora=' +
        ents,
    )
  },
  (app) => {
    console.log('[0033] rollback: era teste')
  },
)
