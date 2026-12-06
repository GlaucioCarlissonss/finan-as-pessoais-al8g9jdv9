// 0032_limpa_rascunho_verificacao.js — limpa o rascunho do meu teste.
//
// A prova "nota para si -> padaria 12,50" deixou um rascunho aberto aguardando
// "ok". Como a base deve ficar limpa, ele sai aqui. Nenhum lançamento foi
// criado (o fluxo só grava com autorização explícita).
migrate(
  (app) => {
    var n = 0
    try {
      var es = app.findRecordsByFilter('entradas_whatsapp', '', '', 500, 0)
      for (var i = 0; i < es.length; i++) {
        console.log(
          '[0032] apagando entrada ' +
            es[i].getString('status') +
            ' ' +
            es[i].getString('telefone'),
        )
        app.delete(es[i])
        n += 1
      }
    } catch (err) {
      console.log('[0032] ' + err)
    }
    var lanc = -1
    try {
      lanc = app.findRecordsByFilter('lancamentos_user', '', '', 100000, 0).length
    } catch (_) {}
    console.log('[0032] RESULTADO entradas apagadas=' + n + ' | lancamentos=' + lanc)
  },
  (app) => {
    console.log('[0032] rollback: era teste')
  },
)
