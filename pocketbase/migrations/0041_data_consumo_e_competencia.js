// 0041_data_consumo_e_competencia.js — pedido do dono (08/12/2026):
//
//   "Campo novo `data_consumo` (date) em lancamentos_user: o dia real da compra
//    na fatura. A `data` atual passa a ser o 1º dia do mês da competência: se
//    dia_consumo <= dia_fechamento do cartão, cai no mês do consumo; se maior,
//    no mês seguinte."
//
// Por que separar:
//   `data` era o dia da compra E a competência ao mesmo tempo. Quando a compra
//   caía depois do fechamento, a fatura e o mês do lançamento discordavam e a
//   tela não tinha como mostrar "compra em 30/11, fatura de dezembro".
//
// O que este arquivo faz:
//   1. cria `data_consumo` (date, opcional);
//   2. guarda em `data_consumo` a data que cada lançamento tinha;
//   3. reescreve `data` para o dia 1º do mês de competência;
//   4. preenche parcela_num / parcela_total / parcela_texto a partir do texto
//      que já existia na observação ("Fatura 12/2026 · parcela 11/12"), e
//      valor_total_compra = parcela_num × valor da parcela.
//
// Nada é apagado e tudo é idempotente: rodar de novo não muda o que já está
// preenchido (`data_consumo` vazia é a marca de "ainda não convertido").
migrate(
  (app) => {
    const col = app.findCollectionByNameOrId('lancamentos_user')

    if (!col.fields.getByName('data_consumo')) {
      col.fields.add(new DateField({ name: 'data_consumo', required: false }))
    }

    // Índice para relatório por dia real de compra (a tela filtra por mês de
    // competência em `data`; o gráfico diário lê `data_consumo`).
    const atuais = col.indexes || []
    let temIndice = false
    for (let i = 0; i < atuais.length; i++) {
      if (String(atuais[i]).indexOf('idx_lanc_user_consumo') >= 0) temIndice = true
    }
    if (!temIndice) {
      col.indexes = atuais.concat([
        'CREATE INDEX idx_lanc_user_consumo ON lancamentos_user (user_id, data_consumo)',
      ])
    }

    app.save(col)

    // ---- 2 e 3) data original -> data_consumo; data -> 1º dia da competência
    //
    // A competência é o mês do consumo, EXCETO quando o cartão tem dia de
    // fechamento e a compra foi feita depois dele: aí cai no mês seguinte.
    // Lançamento sem cartão (conta, carteira) não tem fechamento: fica no mês
    // do próprio consumo.
    //
    // O horário 12:00:00Z é o padrão do app (meia-noite UTC volta um dia em
    // fuso negativo — regra medida no 82588 e já usada em todo o projeto).
    app
      .db()
      .newQuery(
        'UPDATE lancamentos_user ' +
          'SET data_consumo = data, ' +
          '    data = CASE ' +
          "      WHEN cartao_id != '' AND EXISTS (" +
          '        SELECT 1 FROM cartoes_fatura c' +
          '        WHERE c.id = lancamentos_user.cartao_id' +
          '          AND c.dia_fechamento >= 1' +
          '          AND CAST(substr(lancamentos_user.data, 9, 2) AS INTEGER) > c.dia_fechamento' +
          '      )' +
          "        THEN date(data, 'start of month', '+1 month') || ' 12:00:00.000Z' " +
          "      ELSE date(data, 'start of month') || ' 12:00:00.000Z' " +
          '    END ' +
          "WHERE data_consumo IS NULL OR data_consumo = ''",
      )
      .execute()

    // ---- 4) parcelas a partir da observação ----
    // Formato gravado pela leitura de fatura: "Fatura 12/2026 · parcela 11/12".
    app
      .db()
      .newQuery(
        'UPDATE lancamentos_user ' +
          'SET parcela_num = CAST(substr(obs2, 1, instr(obs2, "/") - 1) AS INTEGER), ' +
          '    parcela_total = CAST(substr(obs2, instr(obs2, "/") + 1) AS INTEGER) ' +
          'FROM (SELECT id AS rid, ' +
          '             substr(observacao, instr(observacao, "parcela ") + 8) AS obs2 ' +
          '      FROM lancamentos_user ' +
          '      WHERE instr(observacao, "parcela ") > 0) AS t ' +
          'WHERE id = t.rid ' +
          '  AND parcela_num IS NULL ' +
          '  AND instr(obs2, "/") > 1 ' +
          '  AND CAST(substr(obs2, 1, instr(obs2, "/") - 1) AS INTEGER) BETWEEN 1 AND 360 ' +
          '  AND CAST(substr(obs2, instr(obs2, "/") + 1) AS INTEGER) BETWEEN 1 AND 360',
      )
      .execute()

    // "3 de 10" pronto para a tela, sem ela ter de montar.
    app
      .db()
      .newQuery(
        'UPDATE lancamentos_user ' +
          "SET parcela_texto = parcela_num || ' de ' || parcela_total " +
          'WHERE parcela_num IS NOT NULL AND parcela_total IS NOT NULL ' +
          "  AND (parcela_texto IS NULL OR parcela_texto = '')",
      )
      .execute()

    // Valor cheio da compra. É DERIVADO (parcela × quantidade): compra com
    // juros tem total maior que isso, e o laudo diz isso. Só preenche onde o
    // campo está vazio, para nunca sobrescrever um valor vindo da fatura.
    app
      .db()
      .newQuery(
        'UPDATE lancamentos_user ' +
          'SET valor_total_compra = ROUND(parcela_total * valor, 2) ' +
          'WHERE parcela_total IS NOT NULL AND parcela_total > 1 ' +
          '  AND valor_total_compra IS NULL',
      )
      .execute()

    const total = app.countRecords('lancamentos_user')
    const convertidos = app.countRecords('lancamentos_user', "data_consumo != ''")
    console.log(
      '[0041] ' + convertidos + ' de ' + total + ' lançamentos com data_consumo e competência',
    )
  },
  (app) => {
    // Rollback devolve a data original de quem foi convertido. `data_consumo`
    // fica: é dado do dono e serve de histórico mesmo se a regra mudar.
    app
      .db()
      .newQuery(
        'UPDATE lancamentos_user SET data = data_consumo ' +
          "WHERE data_consumo IS NOT NULL AND data_consumo != ''",
      )
      .execute()
    console.log('[0041] rollback: data restaurada de data_consumo')
  },
)
