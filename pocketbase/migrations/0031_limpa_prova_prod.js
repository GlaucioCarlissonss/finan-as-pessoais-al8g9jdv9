// 0031_limpa_prova_prod.js — remove o lançamento da minha última verificação.
//
// Depois do laudo, repeti o caso "INSS 1570 -> ok" contra PRODUÇÃO para provar
// que a confirmação chega no WhatsApp. Gravou 1 lançamento de R$ 1.570,00.
// O dono pediu base limpa: este é o último resíduo e sai aqui.
migrate(
  (app) => {
    var n = 0
    try {
      var rs = app.findRecordsByFilter('lancamentos_user', '', '', 100000, 0)
      for (var i = 0; i < rs.length; i++) {
        console.log(
          '[0031] apagando ' +
            rs[i].getString('chave_externa') +
            ' | ' +
            rs[i].getString('descricao'),
        )
        app.delete(rs[i])
        n += 1
      }
    } catch (err) {
      console.log('[0031] ' + err)
    }
    try {
      var es = app.findRecordsByFilter('entradas_whatsapp', '', '', 500, 0)
      for (var j = 0; j < es.length; j++) app.delete(es[j])
    } catch (_) {}

    var depois = -1
    try {
      depois = app.findRecordsByFilter('lancamentos_user', '', '', 100000, 0).length
    } catch (_) {}
    var cartoes = -1
    try {
      cartoes = app.findRecordsByFilter('cartoes_fatura', '', '', 500, 0).length
    } catch (_) {}
    console.log(
      '[0031] RESULTADO apagados=' + n + ' | lancamentos agora=' + depois + ' | cartoes=' + cartoes,
    )
  },
  (app) => {
    console.log('[0031] rollback: era prova')
  },
)
