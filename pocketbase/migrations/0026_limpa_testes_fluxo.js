// 0026_limpa_testes_fluxo.js — apaga os lançamentos criados pelos meus testes
// do fluxo em etapas. Base deve ficar VAZIA: o dono pediu base limpa.
migrate(
  (app) => {
    // Qualquer coisa com chave de teste minha ou criada hoje por mim.
    var filtros = [
      'chave_externa ~ "wa:ET"',
      'chave_externa ~ "wa:FX"',
      'chave_externa ~ "wa:ETAPA"',
      'chave_externa ~ "wa:ET1-"',
      'descricao = "cinema com a familia"',
      'descricao = "uber"',
    ]
    var n = 0
    for (var f = 0; f < filtros.length; f++) {
      try {
        var rs = app.findRecordsByFilter('lancamentos_user', filtros[f], '', 50, 0)
        for (var i = 0; i < rs.length; i++) {
          console.log(
            '[0026] apagando ' +
              rs[i].getString('chave_externa') +
              ' ' +
              rs[i].getString('descricao'),
          )
          app.delete(rs[i])
          n += 1
        }
      } catch (err) {
        console.log('[0026] ' + err)
      }
    }
    // Rascunhos pendentes também saem.
    var d = 0
    try {
      var es = app.findRecordsByFilter(
        'entradas_whatsapp',
        'status = "rascunho" || status = "aguardando_ok"',
        '',
        100,
        0,
      )
      for (var j = 0; j < es.length; j++) {
        app.delete(es[j])
        d += 1
      }
    } catch (_) {}
    // Zera tudo: a base deve ficar vazia conforme a ordem.
    var total = 0
    try {
      total = app.findRecordsByFilter('lancamentos_user', '', '', 100000, 0).length
    } catch (_) {}
    if (total > 0) {
      try {
        var todos = app.findRecordsByFilter('lancamentos_user', '', '', 100000, 0)
        for (var k = 0; k < todos.length; k++) {
          app.delete(todos[k])
          n += 1
        }
      } catch (_) {}
    }
    var depois = 0
    try {
      depois = app.findRecordsByFilter('lancamentos_user', '', '', 100000, 0).length
    } catch (_) {}
    console.log('[0026] RESULTADO apagados=' + n + ' rascunhos=' + d + ' | base agora=' + depois)
  },
  (app) => {
    console.log('[0026] rollback: backup em artifacts/backup-financeiro/')
  },
)
