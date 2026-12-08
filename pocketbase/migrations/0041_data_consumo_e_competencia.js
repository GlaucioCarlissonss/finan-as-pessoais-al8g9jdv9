// 0041_data_consumo_e_competencia.js — pedido do dono (08/12/2026):
//
//   "Campo novo `data_consumo` (date) em lancamentos_user: o dia real da compra
//    na fatura. A `data` atual passa a ser o 1º dia do mês da competência: se
//    dia_consumo <= dia_fechamento do cartão, cai no mês do consumo; se maior,
//    no mês seguinte."
//
// Por que separar: `data` era o dia da compra E a competência ao mesmo tempo.
// Compra feita depois do fechamento deixava a fatura e o mês do lançamento
// discordando, e a tela não tinha como mostrar "compra em 30/11, fatura de
// dezembro".
//
// Passos: (1) cria `data_consumo`; (2) copia a data atual para ela; (3) reescreve
// `data` como o 1º dia do mês de competência; (4) extrai parcela_num,
// parcela_total, parcela_texto e valor_total_compra do texto que já existia na
// observação ("Fatura 12/2026 · parcela 11/12").
//
// Nada é apagado. É idempotente: `data_consumo` vazia = "ainda não convertido".
// NOTA de SQL: o construtor de query do PocketBase não aceita `UPDATE ... FROM`,
// por isso a extração da parcela se repete inline (substr/instr) em vez de usar
// uma subconsulta.
migrate(
  (app) => {
    const col = app.findCollectionByNameOrId('lancamentos_user')

    if (!col.fields.getByName('data_consumo')) {
      col.fields.add(new DateField({ name: 'data_consumo', required: false }))
    }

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

    // ---- 2 e 3) data -> data_consumo, e data -> 1º dia da competência ----
    // Compra depois do fechamento do cartão cai no mês seguinte.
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

    // ---- 4a) parcela_num: o número antes da "/" em "parcela 11/12" ----
    const marca = "substr(observacao, instr(observacao, 'parcela ') + 8)"
    app
      .db()
      .newQuery(
        'UPDATE lancamentos_user ' +
          'SET parcela_num = CAST(substr(' +
          marca +
          ', 1, instr(' +
          marca +
          ", '/') - 1) AS INTEGER) " +
          "WHERE parcela_num IS NULL AND instr(observacao, 'parcela ') > 0 " +
          '  AND instr(' +
          marca +
          ", '/') > 1 " +
          '  AND CAST(substr(' +
          marca +
          ', 1, instr(' +
          marca +
          ", '/') - 1) AS INTEGER) BETWEEN 1 AND 360",
      )
      .execute()

    // ---- 4b) parcela_total: o número depois da "/" ----
    app
      .db()
      .newQuery(
        'UPDATE lancamentos_user ' +
          'SET parcela_total = CAST(substr(' +
          marca +
          ', instr(' +
          marca +
          ", '/') + 1) AS INTEGER) " +
          "WHERE parcela_total IS NULL AND instr(observacao, 'parcela ') > 0 " +
          '  AND instr(' +
          marca +
          ", '/') > 1 " +
          '  AND CAST(substr(' +
          marca +
          ', instr(' +
          marca +
          ", '/') + 1) AS INTEGER) BETWEEN 1 AND 360",
      )
      .execute()

    // ---- 4c) "3 de 10" pronto para a tela ----
    app
      .db()
      .newQuery(
        'UPDATE lancamentos_user ' +
          "SET parcela_texto = parcela_num || ' de ' || parcela_total " +
          'WHERE parcela_num IS NOT NULL AND parcela_total IS NOT NULL ' +
          "  AND (parcela_texto IS NULL OR parcela_texto = '')",
      )
      .execute()

    // ---- 4d) valor cheio da compra (derivado: parcela × quantidade) ----
    app
      .db()
      .newQuery(
        'UPDATE lancamentos_user ' +
          'SET valor_total_compra = ROUND(parcela_total * valor, 2) ' +
          'WHERE parcela_total IS NOT NULL AND parcela_total > 1 ' +
          '  AND valor_total_compra IS NULL',
      )
      .execute()

    console.log('[0041] data_consumo, competencia e parcelas aplicados')
  },
  (app) => {
    // Rollback devolve a data original de quem foi convertido. `data_consumo`
    // fica: é dado do dono e serve de histórico mesmo se a regra mudar.
    app
      .db()
      .newQuery('UPDATE lancamentos_user SET data = data_consumo WHERE data_consumo IS NOT NULL')
      .execute()
    console.log('[0041] rollback: data restaurada de data_consumo')
  },
)
