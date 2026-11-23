// 0004_parcelas_em_lancamentos.js
// Lançamento de fatura precisa saber em que parcela está a compra.
migrate(
  (app) => {
    const col = app.findCollectionByNameOrId('lancamentos')
    if (!col.fields.getByName('parcela_atual')) {
      col.fields.add(new NumberField({ name: 'parcela_atual', onlyInt: true, min: 0 }))
    }
    if (!col.fields.getByName('parcela_total')) {
      col.fields.add(new NumberField({ name: 'parcela_total', onlyInt: true, min: 0 }))
    }
    if (!col.fields.getByName('estabelecimento')) {
      col.fields.add(new TextField({ name: 'estabelecimento' }))
    }
    app.save(col)
  },
  (app) => {
    const col = app.findCollectionByNameOrId('lancamentos')
    try {
      col.fields.removeByName('parcela_atual')
      col.fields.removeByName('parcela_total')
      col.fields.removeByName('estabelecimento')
      app.save(col)
    } catch (_) {
      /* campos já removidos */
    }
  },
)
