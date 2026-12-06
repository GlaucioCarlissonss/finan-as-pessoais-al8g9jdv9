// 0021_limpa_testes_confirmacao.js — apaga os lançamentos de teste da DONA.
//
// Contexto (06/12/2026): ao verificar a v0.0.73 (confirmação no WhatsApp),
// criei dois lançamentos de teste:
//   wa:FIMAFIM-*    (R$ 4,50, "cafe 4,50")       — prova do fim a fim
//   wa:MARCA-DASH-* (R$ 15,55)                    — marca enviada pelo Sistemas
//
// O lançamento REAL do dono (wa:3A1A7FC4A0B68CD4A326, R$ 41,00) NÃO é tocado.
migrate(
  (app) => {
    var filtros = ['chave_externa ~ "wa:FIMAFIM-"', 'chave_externa ~ "wa:MARCA-DASH"']
    var apagados = 0
    for (var f = 0; f < filtros.length; f++) {
      try {
        var rs = app.findRecordsByFilter('lancamentos_user', filtros[f], '', 20, 0)
        for (var i = 0; i < rs.length; i++) {
          console.log('[0021] apagando ' + rs[i].getString('chave_externa'))
          app.delete(rs[i])
          apagados += 1
        }
      } catch (err) {
        console.log('[0021] ' + err)
      }
    }
    var real = 0
    try {
      real = app.findRecordsByFilter(
        'lancamentos_user',
        'chave_externa = "wa:3A1A7FC4A0B68CD4A326"',
        '',
        5,
        0,
      ).length
    } catch (_) {}
    var total = 0
    try {
      total = app.findRecordsByFilter('lancamentos_user', '', '', 5000, 0).length
    } catch (_) {}
    var whats = 0
    try {
      whats = app.findRecordsByFilter('lancamentos_user', 'fonte = "whatsapp"', '', 5000, 0).length
    } catch (_) {}
    console.log(
      '[0021] RESULTADO apagados=' +
        apagados +
        ' real_preservado=' +
        real +
        ' total=' +
        total +
        ' whatsapp=' +
        whats,
    )
  },
  (app) => {
    console.log('[0021] rollback: os testes não voltam')
  },
)
