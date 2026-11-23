// 0001_create_finance_collections.js
migrate(
  (app) => {
    const usersId = '_pb_users_auth_'

    // Dicionário de categorias: global, leitura para autenticado, escrita só admin.
    const cat = new Collection({
      name: 'categorias',
      type: 'base',
      listRule: "@request.auth.id != ''",
      viewRule: "@request.auth.id != ''",
      createRule: null,
      updateRule: null,
      deleteRule: null,
      fields: [
        { name: 'nome', type: 'text', required: true },
        {
          name: 'grupo',
          type: 'select',
          required: true,
          maxSelect: 1,
          values: [
            'Renda',
            'Moradia',
            'Alimentação',
            'Casa',
            'Saúde',
            'Educação',
            'Transporte',
            'Vestuário',
            'Impostos',
            'Dívidas',
            'Outros',
          ],
        },
        { name: 'tipo', type: 'select', maxSelect: 1, values: ['fixa', 'variavel'] },
        { name: 'cartao', type: 'text' },
        { name: 'ordem', type: 'number' },
        { name: 'created', type: 'autodate', onCreate: true, onUpdate: false },
        { name: 'updated', type: 'autodate', onCreate: true, onUpdate: true },
      ],
      indexes: ['CREATE UNIQUE INDEX idx_cat_nome ON categorias (nome)'],
    })
    app.save(cat)

    const catId = app.findCollectionByNameOrId('categorias').id

    const lanc = new Collection({
      name: 'lancamentos',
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
        { name: 'data', type: 'date', required: true },
        { name: 'competencia', type: 'text', required: true, max: 7 },
        { name: 'descricao', type: 'text' },
        { name: 'valor', type: 'number', required: true },
        {
          name: 'tipo',
          type: 'select',
          required: true,
          maxSelect: 1,
          values: ['receita', 'despesa'],
        },
        { name: 'fluxo', type: 'select', required: true, maxSelect: 1, values: ['R', 'E', 'D'] },
        {
          name: 'categoria',
          type: 'relation',
          collectionId: catId,
          cascadeDelete: false,
          maxSelect: 1,
        },
        { name: 'cartao', type: 'text' },
        { name: 'pago', type: 'bool' },
        { name: 'origem', type: 'text' },
        { name: 'created', type: 'autodate', onCreate: true, onUpdate: false },
        { name: 'updated', type: 'autodate', onCreate: true, onUpdate: true },
      ],
      indexes: [
        'CREATE INDEX idx_lanc_user_comp ON lancamentos (user_id, competencia)',
        'CREATE INDEX idx_lanc_user_fluxo ON lancamentos (user_id, fluxo)',
      ],
    })
    app.save(lanc)

    const tetos = new Collection({
      name: 'tetos',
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
        { name: 'cartao', type: 'text', required: true },
        { name: 'valor', type: 'number', required: true },
        { name: 'ativo', type: 'bool' },
        { name: 'created', type: 'autodate', onCreate: true, onUpdate: false },
        { name: 'updated', type: 'autodate', onCreate: true, onUpdate: true },
      ],
      indexes: ['CREATE UNIQUE INDEX idx_teto_user_cartao ON tetos (user_id, cartao)'],
    })
    app.save(tetos)

    const config = new Collection({
      name: 'config',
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
        { name: 'reserva_alvo', type: 'number' },
        { name: 'saldo_inicial', type: 'number' },
        { name: 'mes_base', type: 'text', max: 7 },
        { name: 'importado', type: 'bool' },
        { name: 'created', type: 'autodate', onCreate: true, onUpdate: false },
        { name: 'updated', type: 'autodate', onCreate: true, onUpdate: true },
      ],
      indexes: ['CREATE UNIQUE INDEX idx_config_user ON config (user_id)'],
    })
    app.save(config)
  },
  (app) => {
    try {
      app.delete(app.findCollectionByNameOrId('config'))
    } catch (_) {}
    try {
      app.delete(app.findCollectionByNameOrId('tetos'))
    } catch (_) {}
    try {
      app.delete(app.findCollectionByNameOrId('lancamentos'))
    } catch (_) {}
    try {
      app.delete(app.findCollectionByNameOrId('categorias'))
    } catch (_) {}
  },
)
