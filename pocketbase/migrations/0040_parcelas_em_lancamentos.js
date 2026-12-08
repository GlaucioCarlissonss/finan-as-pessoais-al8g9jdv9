// 0040_parcelas_em_lancamentos.js — pedido do dono (08/12/2026):
//   "não tem a informação nos lançamentos de qual parcela é a lançada no
//    respectivo mês: compra de 1.000,00 parcelado em 10 vezes, onde em
//    dezembro o lançamento é 100,00 · 1 de 10 · valor total 1.000,00 e em
//    janeiro 100,00 · 2 de 10 · valor total 1.000,00"
//
// O que faltava: a parcela existia só como TEXTO na `observacao`
// ("Fatura 12/2026 · parcela 11/12"), 470 de 643 lançamentos — e texto não se
// filtra, não se soma e não se mostra em coluna. Aqui os três dados viram campo:
//
//   parcela_num         qual parcela é esta (1..N)
//   parcela_total       em quantas foi parcelada
//   valor_total_compra  o valor cheio da compra (parcela x total)
//
// Nada é apagado: só campos novos, todos opcionais. Compra à vista fica com os
// três vazios, e é assim que a tela sabe não mostrar nada.
migrate(
  (app) => {
    const col = app.findCollectionByNameOrId('lancamentos_user')
    const tem = (n) => {
      for (let i = 0; i < col.fields.length; i++) if (col.fields[i].name === n) return true
      return false
    }

    if (!tem('parcela_num')) {
      col.fields.add(
        new NumberField({
          name: 'parcela_num',
          min: 1,
          max: 360,
          required: false,
        }),
      )
    }
    if (!tem('parcela_total')) {
      col.fields.add(
        new NumberField({
          name: 'parcela_total',
          min: 1,
          max: 360,
          required: false,
        }),
      )
    }
    if (!tem('valor_total_compra')) {
      col.fields.add(
        new NumberField({
          name: 'valor_total_compra',
          min: 0,
          required: false,
        }),
      )
    }
    if (!tem('parcela_texto')) {
      // "1 de 10" pronto para exibir, sem a tela ter de montar.
      col.fields.add(
        new TextField({
          name: 'parcela_texto',
          max: 20,
          required: false,
        }),
      )
    }

    // Índice para a tela conseguir agrupar/filtrar por compra parcelada.
    const atuais = col.indexes || []
    let temIndice = false
    for (let i = 0; i < atuais.length; i++) {
      if (String(atuais[i]).indexOf('idx_lanc_user_parcela') >= 0) temIndice = true
    }
    if (!temIndice) {
      col.indexes = atuais.concat([
        'CREATE INDEX idx_lanc_user_parcela ON lancamentos_user (user_id, parcela_total, parcela_num)',
      ])
    }

    app.save(col)
    console.log('[0040] campos de parcela criados')
  },
  (app) => {
    console.log('[0040] rollback: campos de parcela permanecem (dados do dono)')
  },
)
