// 0003_create_cartoes.js
// Passivo real de cada cartão: limite, juros do rotativo e parcelas futuras.
// Dados vindos da auditoria das faturas de setembro/2026.
migrate(
  (app) => {
    const usersId = '_pb_users_auth_'
    const col = new Collection({
      name: 'cartoes',
      type: 'base',
      listRule: "@request.auth.id != '' && user_id = @request.auth.id",
      viewRule: "@request.auth.id != '' && user_id = @request.auth.id",
      createRule: "@request.auth.id != ''",
      updateRule: "@request.auth.id != '' && user_id = @request.auth.id",
      deleteRule: "@request.auth.id != '' && user_id = @request.auth.id",
      fields: [
        {
          name: 'user_id',
          type: 'relation',
          required: true,
          collectionId: usersId,
          cascadeDelete: true,
          maxSelect: 1,
        },
        { name: 'nome', type: 'text', required: true },
        { name: 'titular', type: 'text' },
        { name: 'final', type: 'text' },
        { name: 'limite_total', type: 'number' },
        { name: 'limite_usado', type: 'number' },
        { name: 'parcelas_futuras', type: 'number' },
        { name: 'juros_mes', type: 'number' },
        { name: 'cet_ano', type: 'number' },
        { name: 'fatura_set', type: 'number' },
        { name: 'vencimento_dia', type: 'number', onlyInt: true },
        { name: 'fatura_anexada', type: 'bool' },
        { name: 'observacao', type: 'text' },
        { name: 'created', type: 'autodate', onCreate: true, onUpdate: false },
        { name: 'updated', type: 'autodate', onCreate: true, onUpdate: true },
      ],
      indexes: ['CREATE UNIQUE INDEX idx_cartao_user_nome ON cartoes (user_id, nome)'],
    })
    app.save(col)
  },
  (app) => {
    try {
      app.delete(app.findCollectionByNameOrId('cartoes'))
    } catch (_) {}
  },
)
