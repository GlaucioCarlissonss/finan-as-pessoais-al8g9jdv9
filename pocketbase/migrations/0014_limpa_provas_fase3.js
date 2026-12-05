// 0014_limpa_provas_fase3.js — remove SÓ as linhas criadas pelas provas da
// Fase 3 (chave_externa 'wa:PROVA-F3-*' e as entradas de WhatsApp com
// evolution_id 'PROVA-F3-*'). Não toca em nenhum dado do dono: a base
// importada (190 linhas) e os lançamentos manuais ficam intactos.
//
// Motivo: as provas rodaram contra o backend de produção do app, então as
// linhas de teste precisam sair da base real. Elas são identificáveis pela
// chave que só o teste usa.
migrate(
  (app) => {
    var removidos = 0
    var entradas = 0
    try {
      var provas = app.findRecordsByFilter(
        'lancamentos_user',
        'chave_externa ~ "PROVA-F3-"',
        '',
        200,
        0,
      )
      for (var i = 0; i < provas.length; i++) {
        app.delete(provas[i])
        removidos += 1
      }
    } catch (err) {
      console.log('[0014] lançamentos: ' + err)
    }
    try {
      var es = app.findRecordsByFilter(
        'entradas_whatsapp',
        'evolution_id ~ "PROVA-F3-"',
        '',
        200,
        0,
      )
      for (var j = 0; j < es.length; j++) {
        app.delete(es[j])
        entradas += 1
      }
    } catch (err2) {
      console.log('[0014] entradas: ' + err2)
    }
    // As provas antigas (antes de eu fixar o mapa de dono) caíram na conta
    // teste@financas.app e também têm a chave; o filtro acima já as pega.
    console.log('[0014] removidos=' + removidos + ' entradas=' + entradas)
  },
  (app) => {
    console.log('[0014] rollback: as provas não voltam (eram lixo de teste)')
  },
)
