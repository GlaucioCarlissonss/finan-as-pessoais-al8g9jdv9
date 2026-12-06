// 0030_limpa_prova_final_sistemas.js — apaga o último lançamento de verificação.
//
// Depois do laudo do Sistemas eu repeti 3 casos no backend real, sem enviar
// mensagem a ninguém (sem remoteJidAlt o webhook não responde no WhatsApp).
// O "ok" final gravou 1 lançamento de R$ 15,23 — é este que sai aqui.
// A base volta a 0, como o dono pediu.
migrate(
  (app) => {
    var n = 0
    try {
      var rs = app.findRecordsByFilter('lancamentos_user', '', '', 100000, 0)
      for (var i = 0; i < rs.length; i++) {
        console.log(
          '[0030] apagando ' +
            rs[i].getString('chave_externa') +
            ' ' +
            rs[i].getString('descricao'),
        )
        app.delete(rs[i])
        n += 1
      }
    } catch (err) {
      console.log('[0030] ' + err)
    }
    // rascunhos que sobrarem
    try {
      var es = app.findRecordsByFilter(
        'entradas_whatsapp',
        'status = "rascunho" || status = "aguardando_ok" || status = "recebido"',
        '',
        100,
        0,
      )
      for (var j = 0; j < es.length; j++) app.delete(es[j])
    } catch (_) {}
    var depois = -1
    try {
      depois = app.findRecordsByFilter('lancamentos_user', '', '', 100000, 0).length
    } catch (_) {}
    console.log('[0030] RESULTADO apagados=' + n + ' | base agora=' + depois)
  },
  (app) => {
    console.log('[0030] rollback: era prova, não volta')
  },
)
