// 0015_limpa_prova_final.js — remove as linhas criadas pela prova de controle
// final (chave 'wa:FINAL-001'). Só isso. Dado do dono intacto.
migrate(
  (app) => {
    var n = 0
    try {
      var ts = app.findRecordsByFilter('lancamentos_user', 'chave_externa ~ "FINAL-"', '', 50, 0)
      for (var i = 0; i < ts.length; i++) {
        app.delete(ts[i])
        n += 1
      }
    } catch (err) {
      console.log('[0015] ' + err)
    }
    console.log('[0015] removidos=' + n)
  },
  (app) => {
    console.log('[0015] rollback: prova não volta')
  },
)
