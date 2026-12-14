/// 0052 — TRILHA DE MARCAÇÃO: quem marcou pago/recebido, qual lançamento, quando.
///
/// Pedido do dono (14/12/2026): "apresentar múltiplas seleção para ativar e
/// desativar o recebimento e grava a data e hora na tela de logs! Registrando o
/// usuário e o lançamento com a ação que foi feita."
///
/// Por que coleção própria e não `updated` do lançamento: o `updated` só diz
/// QUANDO algo mudou, não QUEM mudou nem O QUE mudou. Ele também é sobrescrito
/// pela edição seguinte, então o histórico se perde. Aqui cada marcação vira
/// uma linha permanente — inclusive quando se DESmarca (volta para previsto),
/// que é justamente o caso em que alguém precisa conferir depois.
///
/// Uma linha por lançamento afetado: marcar 30 de uma vez gera 30 linhas com o
/// mesmo horário e a mesma origem em lote, para dar para auditar item a item.
///
/// Só leitura pela tela: updateRule e deleteRule ficam nulos (ninguém edita nem
/// apaga trilha pelo cliente, nem o próprio dono). A escrita é sempre feita pela
/// própria pessoa autenticada, com o user_id amarrado a ela na regra.
migrate(
  (app) => {
    const usersId = '_pb_users_auth_'

    const logs = new Collection({
      name: 'logs_financeiro',
      type: 'base',
      // O dono vê a própria trilha; ninguém vê a de outro usuário.
      listRule: "@request.auth.id != '' && user_id = @request.auth.id",
      viewRule: "@request.auth.id != '' && user_id = @request.auth.id",
      // Só grava em nome de si mesmo. Marcar como outro usuário é impossível.
      createRule: "@request.auth.id != '' && user_id = @request.auth.id",
      updateRule: null,
      deleteRule: null,
      fields: [
        {
          name: 'user_id',
          type: 'relation',
          required: true,
          collectionId: usersId,
          cascadeDelete: true,
          maxSelect: 1,
        },
        // Retrato do usuário no momento da ação: se ele trocar de nome depois,
        // a trilha continua contando o que aconteceu naquele dia.
        { name: 'usuario_nome', type: 'text', max: 120 },
        { name: 'usuario_email', type: 'text', max: 160 },
        // O lançamento. `lancamento_id` é texto (não relation) de propósito:
        // apagar o lançamento NÃO pode apagar a prova de que ele foi marcado.
        { name: 'lancamento_id', type: 'text', max: 40 },
        { name: 'lancamento_descricao', type: 'text', max: 200 },
        { name: 'lancamento_valor', type: 'number' },
        { name: 'lancamento_data', type: 'text', max: 10 },
        {
          name: 'acao',
          type: 'select',
          required: true,
          maxSelect: 1,
          values: ['marcado_pago', 'marcado_recebido', 'desmarcado'],
        },
        // De onde partiu: a tela e o modo (individual ou lote).
        {
          name: 'origem',
          type: 'select',
          required: true,
          maxSelect: 1,
          values: ['lancamentos', 'inicio', 'dashboard_financeiro', 'edicao'],
        },
        {
          name: 'modo',
          type: 'select',
          required: true,
          maxSelect: 1,
          values: ['individual', 'lote'],
        },
        // Quantos foram marcados na mesma ação — 1 no individual.
        { name: 'lote_tamanho', type: 'number' },
        { name: 'created', type: 'autodate', onCreate: true, onUpdate: false },
      ],
      indexes: [
        'CREATE INDEX idx_log_user_created ON logs_financeiro (user_id, created)',
        'CREATE INDEX idx_log_lancamento ON logs_financeiro (lancamento_id)',
      ],
    })
    app.save(logs)
  },
  (app) => {
    try {
      app.delete(app.findCollectionByNameOrId('logs_financeiro'))
    } catch (_) {
      /* já não existe */
    }
  },
)
