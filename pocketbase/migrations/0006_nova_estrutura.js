// 0006_nova_estrutura.js — Refeita do app de finanças pessoais.
// Coleções por usuário: contas, cartoes_fatura, categorias_user, lancamentos_user,
// orcamentos, objetivos, metas_depósitos.
// Os dicionários antigos (categorias/tetos/config, globais) continuam no banco
// para não quebrar hooks existentes, mas o app novo não os usa.
migrate(
  (app) => {
    const usersId = '_pb_users_auth_'
    const dono = "@request.auth.id != '' && user_id = @request.auth.id"
    const cria = "@request.auth.id != ''"
    const created = { name: 'created', type: 'autodate', onCreate: true, onUpdate: false }
    const updated = { name: 'updated', type: 'autodate', onCreate: true, onUpdate: true }

    // ---- contas (carteiras manuais) ----
    app.save(
      new Collection({
        name: 'contas',
        type: 'base',
        listRule: dono,
        viewRule: dono,
        createRule: cria,
        updateRule: dono,
        deleteRule: dono,
        fields: [
          {
            name: 'user_id',
            type: 'relation',
            required: true,
            collectionId: usersId,
            cascadeDelete: true,
            maxSelect: 1,
          },
          { name: 'nome', type: 'text', required: true, max: 60 },
          {
            name: 'tipo',
            type: 'select',
            maxSelect: 1,
            values: ['corrente', 'poupanca', 'carteira', 'outros'],
          },
          { name: 'cor', type: 'text', max: 20 },
          { name: 'icone', type: 'text', max: 40 },
          { name: 'saldo_inicial', type: 'number' },
          { name: 'excluir_dos_totais', type: 'bool' },
          created,
          updated,
        ],
        indexes: [
          'CREATE INDEX idx_contas_user ON contas (user_id)',
          "CREATE UNIQUE INDEX idx_contas_user_nome ON contas (user_id, nome) WHERE nome != ''",
        ],
      }),
    )

    // ---- categorias_user (dicionário por usuário, com subcategoria em texto) ----
    app.save(
      new Collection({
        name: 'categorias_user',
        type: 'base',
        listRule: dono,
        viewRule: dono,
        createRule: cria,
        updateRule: dono,
        deleteRule: dono,
        fields: [
          {
            name: 'user_id',
            type: 'relation',
            required: true,
            collectionId: usersId,
            cascadeDelete: true,
            maxSelect: 1,
          },
          { name: 'nome', type: 'text', required: true, max: 60 },
          {
            name: 'tipo',
            type: 'select',
            required: true,
            maxSelect: 1,
            values: ['receita', 'despesa'],
          },
          { name: 'cor', type: 'text', max: 20 },
          { name: 'icone', type: 'text', max: 40 },
          { name: 'ordem', type: 'number' },
          { name: 'padrao', type: 'bool' },
          created,
          updated,
        ],
        indexes: ['CREATE INDEX idx_categ_user ON categorias_user (user_id, tipo)'],
      }),
    )

    // ---- cartoes_fatura (cartão de crédito) ----
    app.save(
      new Collection({
        name: 'cartoes_fatura',
        type: 'base',
        listRule: dono,
        viewRule: dono,
        createRule: cria,
        updateRule: dono,
        deleteRule: dono,
        fields: [
          {
            name: 'user_id',
            type: 'relation',
            required: true,
            collectionId: usersId,
            cascadeDelete: true,
            maxSelect: 1,
          },
          { name: 'nome', type: 'text', required: true, max: 60 },
          { name: 'limite_total', type: 'number' },
          { name: 'dia_fechamento', type: 'number', min: 1, max: 28 },
          { name: 'dia_vencimento', type: 'number', min: 1, max: 28 },
          { name: 'cor', type: 'text', max: 20 },
          { name: 'icone', type: 'text', max: 40 },
          created,
          updated,
        ],
        indexes: ['CREATE INDEX idx_cartoes_fatura_user ON cartoes_fatura (user_id)'],
      }),
    )

    const cartoesId = app.findCollectionByNameOrId('cartoes_fatura').id
    const contasId = app.findCollectionByNameOrId('contas').id
    const categoriasId = app.findCollectionByNameOrId('categorias_user').id

    // ---- lancamentos_user (receitas e despesas) ----
    // Sem fluxo R/E/D: tipo (receita|despesa) e pago separam efetivado de previsto.
    // conta_id OU cartao_id: onde o dinheiro entrou/saiu.
    // data_lancamento: quando foi feito; data: quando efetiva. A competência
    // (mês de referência) é derivada da data no cliente, com cartão quando há fatura.
    app.save(
      new Collection({
        name: 'lancamentos_user',
        type: 'base',
        listRule: dono,
        viewRule: dono,
        createRule: cria,
        updateRule: dono,
        deleteRule: dono,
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
          { name: 'descricao', type: 'text', max: 140 },
          { name: 'valor', type: 'number', required: true, min: 0.01 },
          {
            name: 'tipo',
            type: 'select',
            required: true,
            maxSelect: 1,
            values: ['receita', 'despesa'],
          },
          {
            name: 'categoria_id',
            type: 'relation',
            collectionId: categoriasId,
            cascadeDelete: false,
            maxSelect: 1,
          },
          {
            name: 'conta_id',
            type: 'relation',
            collectionId: contasId,
            cascadeDelete: false,
            maxSelect: 1,
          },
          {
            name: 'cartao_id',
            type: 'relation',
            collectionId: cartoesId,
            cascadeDelete: false,
            maxSelect: 1,
          },
          { name: 'pago', type: 'bool' },
          { name: 'tags', type: 'text', max: 140 },
          { name: 'observacao', type: 'text', max: 300 },
          created,
          updated,
        ],
        indexes: [
          'CREATE INDEX idx_lanc_user_data ON lancamentos_user (user_id, data)',
          'CREATE INDEX idx_lanc_user_tipo ON lancamentos_user (user_id, tipo)',
        ],
      }),
    )

    // ---- orcamentos (limite mensal por categoria) ----
    app.save(
      new Collection({
        name: 'orcamentos',
        type: 'base',
        listRule: dono,
        viewRule: dono,
        createRule: cria,
        updateRule: dono,
        deleteRule: dono,
        fields: [
          {
            name: 'user_id',
            type: 'relation',
            required: true,
            collectionId: usersId,
            cascadeDelete: true,
            maxSelect: 1,
          },
          {
            name: 'categoria_id',
            type: 'relation',
            required: true,
            collectionId: categoriasId,
            cascadeDelete: true,
            maxSelect: 1,
          },
          { name: 'valor_limite', type: 'number', required: true, min: 0.01 },
          // "" = todos os meses (recorrente); senão 'YYYY-MM'.
          { name: 'mes', type: 'text', max: 7 },
          created,
          updated,
        ],
        indexes: ['CREATE INDEX idx_orc_user ON orcamentos (user_id)'],
      }),
    )

    // ---- objetivos (metas financeiras) ----
    app.save(
      new Collection({
        name: 'objetivos',
        type: 'base',
        listRule: dono,
        viewRule: dono,
        createRule: cria,
        updateRule: dono,
        deleteRule: dono,
        fields: [
          {
            name: 'user_id',
            type: 'relation',
            required: true,
            collectionId: usersId,
            cascadeDelete: true,
            maxSelect: 1,
          },
          { name: 'nome', type: 'text', required: true, max: 80 },
          { name: 'emoji', type: 'text', max: 8 },
          { name: 'valor_alvo', type: 'number', required: true, min: 0.01 },
          { name: 'valor_guardado', type: 'number', min: 0 },
          { name: 'prazo', type: 'date' },
          { name: 'cor', type: 'text', max: 20 },
          created,
          updated,
        ],
        indexes: ['CREATE INDEX idx_obj_user ON objetivos (user_id)'],
      }),
    )
  },
  (app) => {
    for (const nome of [
      'objetivos',
      'orcamentos',
      'lancamentos_user',
      'cartoes_fatura',
      'categorias_user',
      'contas',
    ]) {
      try {
        app.delete(app.findCollectionByNameOrId(nome))
      } catch (_) {}
    }
  },
)
