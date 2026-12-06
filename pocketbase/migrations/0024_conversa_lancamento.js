// 0024_conversa_lancamento.js — máquina de estados da conversa de lançamento.
//
// Estado guardado em `entradas_whatsapp` (uma linha por conversa em andamento,
// status = 'aguardando_dados' | 'aguardando_autorizacao'). Não cria coleção
// nova: reaproveita o que existe e não exige mexer em schema.
//
// Fluxo aprovado pelo dono (06/12/2026):
//   1. chega "padaria 32,50" -> monta um RASCUNHO
//   2. devolve o rascunho com ícones
//   3. se faltar campo, PEDE o que falta (uma pergunta por vez)
//   4. quando estiver completo, pede AUTORIZAÇÃO ("responda OK")
//   5. só grava com "ok"/"sim"/"confirmo"
//
// O parser de valor/data é o mesmo do webhook; aqui só a orquestração.
migrate(
  (app) => {
    // Nada a alterar no schema: entradas_whatsapp já tem os campos usados.
    // Esta migração existe só para versionar o desenho junto do código.
    var c = null
    try {
      c = app.findCollectionByNameOrId('entradas_whatsapp')
    } catch (_) {
      c = null
    }
    if (c) {
      var nomes = []
      var campos = c.fields
      for (var i = 0; i < campos.length; i++) nomes.push(campos[i].name)
      console.log('[0024] entradas_whatsapp campos: ' + nomes.join(','))
    } else {
      console.log('[0024] entradas_whatsapp não encontrada')
    }
  },
  (app) => {
    console.log('[0024] rollback: sem mudança de schema')
  },
)
