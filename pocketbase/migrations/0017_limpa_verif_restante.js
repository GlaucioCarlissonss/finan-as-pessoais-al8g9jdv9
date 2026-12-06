// 0017_limpa_verif_restante.js — segunda passada de limpeza.
//
// A 0016 apagou o primeiro lançamento de teste. Mas a verificação da 0016 foi
// feita REENVIANDO o mesmo payload, o que criou o lançamento de novo (mais um
// de R$ 20,00), e o teste de dedup criou outro de R$ 7,50. Total: 2 registros
// de teste vivos. Este arquivo apaga todos e PROVA pelo log que sobraram zero,
// sem escrever nada novo.
migrate(
  (app) => {
    var n = 0
    try {
      var ts = app.findRecordsByFilter(
        'lancamentos_user',
        'chave_externa ~ "wa:VERIF-"',
        '',
        200,
        0,
      )
      for (var i = 0; i < ts.length; i++) {
        console.log('[0017] apagando ' + ts[i].getString('chave_externa'))
        app.delete(ts[i])
        n += 1
      }
    } catch (err) {
      console.log('[0017] lancamentos: ' + err)
    }
    var e = 0
    try {
      var es = app.findRecordsByFilter('entradas_whatsapp', 'evolution_id ~ "VERIF-"', '', 200, 0)
      for (var j = 0; j < es.length; j++) {
        app.delete(es[j])
        e += 1
      }
    } catch (err) {
      console.log('[0017] entradas: ' + err)
    }
    // PROVA: relê o filtro depois de apagar. Tem que ser 0.
    var sobra = -1
    try {
      sobra = app.findRecordsByFilter(
        'lancamentos_user',
        'chave_externa ~ "wa:VERIF-"',
        '',
        200,
        0,
      ).length
    } catch (_) {}
    // E prova que o dado do dono está intacto: conta o que NÃO é teste.
    var total = 0
    try {
      total = app.findRecordsByFilter('lancamentos_user', '', '', 5000, 0).length
    } catch (_) {}
    var whats = 0
    try {
      whats = app.findRecordsByFilter('lancamentos_user', 'fonte = "whatsapp"', '', 5000, 0).length
    } catch (_) {}
    console.log(
      '[0017] RESULTADO removidos=' +
        n +
        ' entradas=' +
        e +
        ' sobra_verif=' +
        sobra +
        ' total_nao_teste=' +
        total +
        ' fonte_whatsapp=' +
        whats,
    )
  },
  (app) => {
    console.log('[0017] rollback: a prova não volta')
  },
)
