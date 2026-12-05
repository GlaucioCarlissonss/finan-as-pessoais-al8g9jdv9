// 0010_recorrentes.js — Coleção recorrentes (modelos de lançamentos automáticos)
// e campo recorrente_id em lancamentos_user para rastrear lançamentos gerados.
//
// Um modelo descreve um lançamento que se repete: frequencia define o intervalo
// (semanal, mensal ou anual) e proxima_geracao é a data do próximo lançamento.
// O cron diário (pocketbase/hooks/recorrentes_cron.js) cria os lançamentos e
// avança proxima_geracao, repetindo até alcançar o dia de hoje (catch-up).
migrate(
  (app) => {
    const usersId = '_pb_users_auth_'
    const dono = "@request.auth.id != '' && user_id = @request.auth.id"
    const cria = "@request.auth.id != ''"
    const created = { name: 'created', type: 'autodate', onCreate: true, onUpdate: false }
    const updated = { name: 'updated', type: 'autodate', onCreate: true, onUpdate: true }

    // ---- coleção recorrentes ----
    const contasId = app.findCollectionByNameOrId('contas').id
    const categoriasId = app.findCollectionByNameOrId('categorias_user').id
    const cartoesId = app.findCollectionByNameOrId('cartoes_fatura').id

    app.save(
      new Collection({
        name: 'recorrentes',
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
          { name: 'descricao', type: 'text', required: true, max: 140 },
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
          {
            name: 'frequencia',
            type: 'select',
            required: true,
            maxSelect: 1,
            values: ['semanal', 'mensal', 'anual'],
          },
          { name: 'data_inicial', type: 'date', required: true },
          // "proxima_geracao" é gerenciada pelo cron; o usuário não edita.
          { name: 'proxima_geracao', type: 'date' },
          { name: 'ativo', type: 'bool' },
          created,
          updated,
        ],
        indexes: [
          'CREATE INDEX idx_recorrentes_user ON recorrentes (user_id)',
          'CREATE INDEX idx_recorrentes_ativo ON recorrentes (ativo, proxima_geracao)',
        ],
      }),
    )

    // ---- campo recorrente_id em lancamentos_user ----
    const lanc = app.findCollectionByNameOrId('lancamentos_user')
    if (!lanc.fields.getByName('recorrente_id')) {
      lanc.fields.add(new TextField({ name: 'recorrente_id', max: 20 }))
    }
    // Idempotência do cron: um modelo não pode gerar dois lançamentos na mesma data.
    // (SQLite do PocketBase não aceita índice parcial aqui; o índice composto
    // acelera a consulta do cron e o aviso de duplicidade fica por conta da checagem.)
    lanc.addIndex('idx_lanc_user_recorrente', false, 'recorrente_id, data')
    app.save(lanc)
  },
  (app) => {
    const lanc = app.findCollectionByNameOrId('lancamentos_user')
    lanc.removeIndex('idx_lanc_user_recorrente')
    if (lanc.fields.getByName('recorrente_id')) {
      lanc.fields.removeByName('recorrente_id')
    }
    app.save(lanc)

    const col = app.findCollectionByNameOrId('recorrentes')
    app.delete(col)
  },
)
