// 0016_limpa_provas_dona.js — remove SOMENTE o que foi criado por teste.
//
// Em 05/12/2026, ao verificar o webhook do Financeiro, um POST de teste com
// chave_externa 'wa:VERIF-FIN-...' criou um lançamento real de R$ 50,00 na
// conta do dono. Teste não vai para a base de produção; este arquivo apaga
// apenas o rastro dele.
//
// Filtro restrito ao prefixo 'wa:VERIF-' e a ids 'VERIF-'. Dado do dono intacto.
migrate(
  (app) => {
    var n = 0
    try {
      var ts = app.findRecordsByFilter(
        'lancamentos_user',
        'chave_externa ~ "wa:VERIF-"',
        '',
        100,
        0,
      )
      for (var i = 0; i < ts.length; i++) {
        console.log('[0016] apagando lancamento ' + ts[i].getString('chave_externa'))
        app.delete(ts[i])
        n += 1
      }
    } catch (err) {
      console.log('[0016] lancamentos: ' + err)
    }
    var e = 0
    try {
      var es = app.findRecordsByFilter('entradas_whatsapp', 'evolution_id ~ "VERIF-"', '', 100, 0)
      for (var j = 0; j < es.length; j++) {
        app.delete(es[j])
        e += 1
      }
    } catch (err) {
      console.log('[0016] entradas: ' + err)
    }
    console.log('[0016] removidos: lancamentos=' + n + ' entradas=' + e)
  },
  (app) => {
    console.log('[0016] rollback: a prova não volta')
  },
)
