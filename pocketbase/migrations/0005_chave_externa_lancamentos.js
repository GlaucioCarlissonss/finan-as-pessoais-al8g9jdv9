// 0005_chave_externa_lancamentos.js
// Ingestão por API precisa de idempotência: cada lançamento vindo de fora
// carrega uma chave própria (ex.: id da mensagem no WhatsApp). A chave é única
// POR USUÁRIO — dois usuários podem mandar a mesma string sem conflito.
//
// Índice parcial (WHERE chave_externa != '') porque lançamento manual e o da
// base de 2026 não têm chave: sem o WHERE todos eles colidiriam numa string vazia.
migrate(
  (app) => {
    const col = app.findCollectionByNameOrId('lancamentos')
    if (!col.fields.getByName('chave_externa')) {
      col.fields.add(new TextField({ name: 'chave_externa', max: 200 }))
    }
    if (!col.fields.getByName('fonte')) {
      col.fields.add(new TextField({ name: 'fonte', max: 40 }))
    }
    col.addIndex('idx_lanc_user_chave', true, 'user_id, chave_externa', "chave_externa != ''")
    app.save(col)
  },
  (app) => {
    const col = app.findCollectionByNameOrId('lancamentos')
    try {
      col.removeIndex('idx_lanc_user_chave')
    } catch (_) {
      /* índice já removido */
    }
    try {
      col.fields.removeByName('chave_externa')
    } catch (_) {
      /* campo já removido */
    }
    try {
      col.fields.removeByName('fonte')
    } catch (_) {
      /* campo já removido */
    }
    app.save(col)
  },
)
