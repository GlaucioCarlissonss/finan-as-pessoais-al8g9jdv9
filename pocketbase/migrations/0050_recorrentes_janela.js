// 0050_recorrentes_janela.js — pedido do dono (09/12/2026):
//
//   "no lançamento recorrente quero indicar o MÊS em que a recorrência inicia e
//    o MÊS em que termina, com uma opção 'full' = inicia no mês atual e fim
//    nunca. Essa é o padrão."
//
// A coleção só tinha data_inicial (o DIA) e proxima_geracao. Sem o mês de
// início e o mês de fim não há como parar a recorrência nem começar no futuro.
//
// Esta migração também conserta o DEFEITO PROVADO nas duas recorrências do dono
// ("Salário Grupo BHC" e "Serviços comerciais de TI - Grupo LimasIT", ambas com
// data_inicial 05/12/2026): proxima_geracao estava VAZIA nas duas. O cron filtra
// `proxima_geracao <= hoje` e campo vazio nunca casa, então elas nunca geraram
// nada. Aqui o campo é preenchido com data_inicial (a primeira geração) e o mês
// de início com o mês dela.
//
// Não gera lançamento nenhum: quem gera é o cron das 03:17 UTC, ou a rota de
// prova numa conta de teste.
migrate(
  (app) => {
    const col = app.findCollectionByNameOrId('recorrentes')

    if (!col.fields.getByName('mes_inicio')) {
      col.fields.add(new TextField({ name: 'mes_inicio', max: 7, required: false }))
    }
    if (!col.fields.getByName('mes_fim')) {
      col.fields.add(new TextField({ name: 'mes_fim', max: 7, required: false }))
    }
    app.save(col)

    // Mês de início = mês da data_inicial (data_inicial é 'AAAA-MM-DD ...' no SQLite).
    app
      .db()
      .newQuery(
        'UPDATE recorrentes ' +
          'SET mes_inicio = substr(data_inicial, 1, 7) ' +
          "WHERE (mes_inicio IS NULL OR mes_inicio = '') " +
          '  AND data_inicial IS NOT NULL ' +
          "  AND data_inicial != ''",
      )
      .execute()

    // Defeito das recorrências do dono: proxima_geracao vazia nunca casa com o
    // filtro do cron. A primeira geração é a própria data_inicial.
    app
      .db()
      .newQuery(
        'UPDATE recorrentes ' +
          'SET proxima_geracao = data_inicial ' +
          "WHERE (proxima_geracao IS NULL OR proxima_geracao = '') " +
          '  AND data_inicial IS NOT NULL ' +
          "  AND data_inicial != ''",
      )
      .execute()

    // Conferência no log: quantos modelos e quantos ainda sem próxima geração.
    try {
      const todos = app.findRecordsByFilter('recorrentes', '', 'created', 500, 0)
      let semProxima = 0
      let semMes = 0
      const linhas = []
      for (let i = 0; i < todos.length; i++) {
        const r = todos[i]
        const prox = String(r.getString('proxima_geracao') || '')
        const mes = String(r.getString('mes_inicio') || '')
        if (prox === '') semProxima += 1
        if (mes === '') semMes += 1
        linhas.push(
          r.id +
            ' | ' +
            r.getString('descricao') +
            ' | data=' +
            String(r.getString('data_inicial') || '').slice(0, 10) +
            ' | mes=' +
            mes +
            ' | prox=' +
            prox.slice(0, 10),
        )
      }
      console.log(
        '[0050] recorrentes: ' +
          todos.length +
          ' | sem próxima geração: ' +
          semProxima +
          ' | sem mês: ' +
          semMes,
      )
      for (let j = 0; j < linhas.length; j++) console.log('[0050] ' + linhas[j])
    } catch (err) {
      console.log('[0050] conferência falhou: ' + err)
    }
  },
  (app) => {
    // Os campos guardam dado do dono: o rollback não apaga nada.
    console.log('[0050] rollback: mes_inicio e mes_fim permanecem')
  },
)
