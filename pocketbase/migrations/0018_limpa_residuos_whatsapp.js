// 0018_limpa_residuos_whatsapp.js — apaga os resíduos de teste no WhatsApp.
//
// Origem (medida em 06/12/2026 por leitura do banco):
//  1) "PROVA EVENTO 2 — qual evento chega" — teste do bot Sistemas, chave
//     wa:3EB05A16DA1F5A705A3173, virou despesa de R$ 2,00 na conta do dono.
//  2) Auto-resposta de uma igreja (horário de missas) recebida pela instância
//     grupo-bhc. O webhook interpretou o "1" de "1ª Sexta" como valor e criou
//     despesa de R$ 1,00. chave wa:A53944DDE0721374843BDB66B024FD21.
//
// Ambos são lixo, nenhum é lançamento do dono. Filtro por chave exata — nada
// além destes dois é tocado.
migrate(
  (app) => {
    var chaves = ['wa:3EB05A16DA1F5A705A3173', 'wa:A53944DDE0721374843BDB66B024FD21']
    var apagados = 0
    for (var i = 0; i < chaves.length; i++) {
      try {
        var rs = app.findRecordsByFilter(
          'lancamentos_user',
          'chave_externa = "' + chaves[i] + '"',
          '',
          5,
          0,
        )
        for (var j = 0; j < rs.length; j++) {
          console.log('[0018] apagando ' + chaves[i] + ' valor=' + rs[j].getFloat('valor'))
          app.delete(rs[j])
          apagados += 1
        }
      } catch (err) {
        console.log('[0018] ' + chaves[i] + ': ' + err)
      }
      // rastro em entradas_whatsapp também sai
      try {
        var es = app.findRecordsByFilter(
          'entradas_whatsapp',
          'chave_externa = "' + chaves[i] + '"',
          '',
          5,
          0,
        )
        for (var k2 = 0; k2 < es.length; k2++) app.delete(es[k2])
      } catch (_) {}
    }
    // PROVA: relê logo depois. Tem que dar 0.
    var sobra = -1
    try {
      sobra = app.findRecordsByFilter(
        'lancamentos_user',
        'chave_externa = "wa:3EB05A16DA1F5A705A3173" || chave_externa = "wa:A53944DDE0721374843BDB66B024FD21"',
        '',
        5,
        0,
      ).length
    } catch (_) {}
    console.log('[0018] RESULTADO apagados=' + apagados + ' sobra=' + sobra)
  },
  (app) => {
    console.log('[0018] rollback: os resíduos não voltam')
  },
)
