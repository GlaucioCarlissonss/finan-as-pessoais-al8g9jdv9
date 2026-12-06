// 0034_limpa_testes_gatilho.js — apaga o que os meus testes de hoje criaram.
//
// Testes do gatilho "registre" e do fluxo em etapas gravaram lançamentos
// reais (botijão 105, café, cinema). O dono quer base limpa; sai tudo.
migrate(
  (app) => {
    var n = 0
    try {
      var rs = app.findRecordsByFilter('lancamentos_user', '', '', 100000, 0)
      for (var i = 0; i < rs.length; i++) {
        console.log(
          '[0034] apagando ' + rs[i].getString('descricao') + ' R$' + rs[i].getFloat('valor'),
        )
        app.delete(rs[i])
        n += 1
      }
    } catch (err) {
      console.log('[0034] ' + err)
    }
    var e = 0
    try {
      var es = app.findRecordsByFilter('entradas_whatsapp', '', '', 500, 0)
      for (var j = 0; j < es.length; j++) {
        app.delete(es[j])
        e += 1
      }
    } catch (_) {}
    var depois = -1
    try {
      depois = app.findRecordsByFilter('lancamentos_user', '', '', 100000, 0).length
    } catch (_) {}
    console.log(
      '[0034] RESULTADO lancamentos_apagados=' + n + ' entradas=' + e + ' | base=' + depois,
    )
  },
  (app) => {
    console.log('[0034] rollback: eram provas')
  },
)
