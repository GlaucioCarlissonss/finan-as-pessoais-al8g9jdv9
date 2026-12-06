// 0020_limpa_testes_variantes.js — apaga SÓ os lançamentos de teste da DONA.
//
// Contexto (06/12/2026): para descobrir por que o dono achava que nada
// funcionava, testei variantes de payload e criei 3 lançamentos de teste:
//   wa:DIAG-GALETO-*  (R$ 41,00) — diagnóstico com o texto dele
//   wa:V-A-*          (R$ 11,00) — variante fromMe=true
//   wa:V-E-*          (R$ 15,00) — variante remoteJid @lid
//
// IMPORTANTE: o lançamento REAL do dono, wa:3A1A7FC4A0B68CD4A326 (R$ 41,00,
// "Galeto 41,00 cartão Itaú no crédito para o vencimento"), NÃO é tocado.
// Ele é o dado dele e foi a prova de que o fluxo funciona.
migrate(
  (app) => {
    var filtros = [
      'chave_externa ~ "wa:DIAG-GALETO-"',
      'chave_externa ~ "wa:V-A-"',
      'chave_externa ~ "wa:V-E-"',
    ]
    var n = 0
    for (var f = 0; f < filtros.length; f++) {
      try {
        var rs = app.findRecordsByFilter('lancamentos_user', filtros[f], '', 20, 0)
        for (var i = 0; i < rs.length; i++) {
          console.log('[0020] apagando ' + rs[i].getString('chave_externa'))
          app.delete(rs[i])
          n += 1
        }
      } catch (err) {
        console.log('[0020] ' + err)
      }
    }
    // O registro real do dono fica — e provo que ele continua lá.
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
    console.log(
      '[0020] RESULTADO apagados=' + n + ' registro_real_preservado=' + real + ' total=' + total,
    )
  },
  (app) => {
    console.log('[0020] rollback: os testes não voltam')
  },
)
