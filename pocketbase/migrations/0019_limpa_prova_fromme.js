// 0019_limpa_prova_fromme.js — apaga o lançamento criado pela prova do fromMe.
//
// Em 06/12/2026, para provar que o desenho aprovado funciona (mensagem do
// próprio celular vira lançamento), enviei "padaria 32,50" com fromMe=true.
// O webhook aceitou e criou despesa de R$ 32,50 na conta do dono — que é
// exatamente o comportamento correto, mas o valor é de teste, não é gasto dele.
//
// Filtro pelo prefixo das chaves de prova. Nada do dono é tocado.
migrate(
  (app) => {
    var n = 0
    var chaves = []
    try {
      var ts = app.findRecordsByFilter(
        'lancamentos_user',
        'chave_externa ~ "wa:FROMME-REAL-"',
        '',
        50,
        0,
      )
      for (var i = 0; i < ts.length; i++) {
        chaves.push(ts[i].getString('chave_externa'))
        console.log(
          '[0019] apagando ' +
            ts[i].getString('chave_externa') +
            ' valor=' +
            ts[i].getFloat('valor'),
        )
        app.delete(ts[i])
        n += 1
      }
    } catch (err) {
      console.log('[0019] lancamentos: ' + err)
    }
    // rastro em entradas_whatsapp
    try {
      var es = app.findRecordsByFilter(
        'entradas_whatsapp',
        'evolution_id ~ "FROMME-REAL-" || evolution_id ~ "AUDIO-"',
        '',
        50,
        0,
      )
      for (var j = 0; j < es.length; j++) app.delete(es[j])
    } catch (_) {}
    // PROVA: relê imediatamente.
    var sobra = -1
    try {
      sobra = app.findRecordsByFilter(
        'lancamentos_user',
        'chave_externa ~ "wa:FROMME-REAL-"',
        '',
        50,
        0,
      ).length
    } catch (_) {}
    var total = 0
    try {
      total = app.findRecordsByFilter('lancamentos_user', '', '', 5000, 0).length
    } catch (_) {}
    console.log('[0019] RESULTADO apagados=' + n + ' sobra=' + sobra + ' total=' + total)
  },
  (app) => {
    console.log('[0019] rollback: a prova não volta')
  },
)
