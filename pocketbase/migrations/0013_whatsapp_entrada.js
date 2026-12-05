// 0013_whatsapp_entrada.js — entrada de lançamentos pelo WhatsApp (Fase 3).
//
// 1) lancamentos_user ganha a marca de origem e a chave de idempotência.
//    A 0005 criou essas colunas em `lancamentos`, a coleção ANTIGA — a 0006
//    reconstruiu tudo em `lancamentos_user` e deixou o campo para trás.
//    Índice PARCIAL (WHERE chave_externa != '') porque lançamento manual e o
//    import de 2026 não têm chave: sem o WHERE todos colidiriam em ''.
//    O nome do índice tem sufixo _wa porque `idx_lanc_user_chave` já existe em
//    `lancamentos` e o PocketBase recusa nome repetido entre coleções.
//
// 2) entradas_whatsapp — a mensagem crua, para conferência e rastreio.
//    Uma linha por mensagem (evolution_id único). `lancamento_id` aponta para o
//    lançamento criado. Nada aqui é apagado: é o registro do que chegou.
//
// 3) createRule de lancamentos_user passa a amarrar o dono:
//    `@request.body.user_id = @request.auth.id`. A regra anterior
//    (`@request.auth.id != ''`) deixava qualquer sessão criar lançamento em
//    nome de outro usuário. O app já envia user_id (src/lib/dados.ts: criar()).
//
// Não apaga dado nenhum. Rollback remove só o que esta migração criou.
migrate(
  (app) => {
    // ---- 1) campos de origem em lancamentos_user ----
    const lanc = app.findCollectionByNameOrId('lancamentos_user')
    if (!lanc.fields.getByName('chave_externa')) {
      lanc.fields.add(new TextField({ name: 'chave_externa', max: 200 }))
    }
    if (!lanc.fields.getByName('fonte')) {
      lanc.fields.add(new TextField({ name: 'fonte', max: 40 }))
    }
    lanc.addIndex('idx_lanc_user_chave_wa', true, 'user_id, chave_externa', "chave_externa != ''")
    // 3) dono obrigatório na criação (a API escreve como superuser e não passa
    //    por esta regra; a regra protege o caminho do app e da API REST).
    lanc.createRule = "@request.auth.id != '' && @request.body.user_id = @request.auth.id"
    app.save(lanc)

    // ---- 2) entradas_whatsapp ----
    const usersId = '_pb_users_auth_'
    const dono = "@request.auth.id != '' && user_id = @request.auth.id"
    const col = new Collection({
      name: 'entradas_whatsapp',
      type: 'base',
      listRule: dono,
      viewRule: dono,
      // Escrita só pelo servidor (a rota do webhook roda como superuser).
      // Sem createRule público: a mensagem crua não entra pela API do app.
      createRule: null,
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
        { name: 'instancia', type: 'text', max: 80 },
        { name: 'telefone', type: 'text', max: 30 },
        { name: 'texto', type: 'text', max: 1000 },
        { name: 'evolution_id', type: 'text', max: 120 },
        { name: 'valor_interpretado', type: 'number' },
        { name: 'data_interpretada', type: 'date' },
        {
          name: 'tipo_interpretado',
          type: 'select',
          maxSelect: 1,
          values: ['receita', 'despesa'],
        },
        { name: 'descricao', type: 'text', max: 140 },
        {
          name: 'status',
          type: 'select',
          maxSelect: 1,
          // recebido → virou lançamento; nao_entendido → falta valor ou é ambíguo
          values: ['recebido', 'nao_entendido'],
        },
        { name: 'motivo', type: 'text', max: 200 },
        { name: 'lancamento_id', type: 'text', max: 20 },
        { name: 'created', type: 'autodate', onCreate: true, onUpdate: false },
        { name: 'updated', type: 'autodate', onCreate: true, onUpdate: true },
      ],
      indexes: ['CREATE INDEX idx_entradas_user ON entradas_whatsapp (user_id, created)'],
    })
    app.save(col)

    // Idempotência por mensagem. Parcial porque o seed/manual pode vir sem id.
    const entradas = app.findCollectionByNameOrId('entradas_whatsapp')
    entradas.addIndex('idx_entradas_evolution', true, 'evolution_id', "evolution_id != ''")
    app.save(entradas)
  },
  (app) => {
    try {
      app.delete(app.findCollectionByNameOrId('entradas_whatsapp'))
    } catch (_) {}

    const lanc = app.findCollectionByNameOrId('lancamentos_user')
    try {
      lanc.removeIndex('idx_lanc_user_chave_wa')
    } catch (_) {}
    try {
      lanc.fields.removeByName('chave_externa')
    } catch (_) {}
    try {
      lanc.fields.removeByName('fonte')
    } catch (_) {}
    lanc.createRule = "@request.auth.id != ''"
    app.save(lanc)
  },
)
