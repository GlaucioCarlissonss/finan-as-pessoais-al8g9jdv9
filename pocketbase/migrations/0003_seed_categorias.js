// 0002_seed_categorias_e_tetos.js
// Semeia apenas o dicionário de categorias e os tetos de cartão.
// Os lançamentos entram pela primeira sincronização do usuário (aba Dados).
migrate(
  (app) => {
    const catCol = app.findCollectionByNameOrId('categorias')
    const catId = []
    for (let i = 0; i < CATS.length; i++) {
      const f = CATS[i].split('~')
      let rec
      try {
        rec = app.findFirstRecordByData('categorias', 'nome', f[0])
      } catch (_) {
        rec = new Record(catCol)
        rec.set('nome', f[0])
        rec.set('grupo', f[1])
        rec.set('tipo', f[2])
        app.save(rec)
      }
      catId.push(rec.id)
    }
  },
  (app) => {},
)
