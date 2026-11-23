// 0002_seed_categorias.js
// Dicionário de categorias. Global, criado uma vez; o app só lê.
migrate(
  (app) => {
    const CATS = [
      ['Salário', 'Renda', 'fixa', '', 1],
      ['Empréstimo recebido', 'Dívidas', 'variavel', '', 2],
      ['Sistema recorrente', 'Renda', 'variavel', '', 3],
      ['Outras entradas (sem origem)', 'Renda', 'variavel', '', 4],
      ['Financiamento imobiliário', 'Moradia', 'fixa', '', 5],
      ['Condomínio', 'Moradia', 'fixa', '', 6],
      ['Água', 'Moradia', 'fixa', '', 7],
      ['Energia elétrica', 'Moradia', 'fixa', '', 8],
      ['Internet', 'Moradia', 'fixa', '', 9],
      ['Plano de saúde', 'Saúde', 'fixa', '', 10],
      ['Alimentação e mercado', 'Alimentação', 'variavel', 'Cartão Itaú', 11],
      ['Empréstimo cartão Nubank', 'Dívidas', 'fixa', '', 12],
      ['Alimentação e outros', 'Alimentação', 'variavel', 'Cartão Bradesco', 13],
      ['Mercado Carrefour', 'Alimentação', 'variavel', 'Cartão Carrefour', 14],
      ['Casa e utensílios', 'Casa', 'variavel', 'Cartão Nubank (esposa)', 15],
      ['Seguro do carro', 'Transporte', 'fixa', 'Cartão Bradesco', 16],
      ['Seguro de vida', 'Saúde', 'fixa', '', 17],
      ['Roupas - Renner', 'Vestuário', 'variavel', 'Cartão Renner', 18],
      ['Roupas - C&A', 'Vestuário', 'variavel', 'Cartão C&A', 19],
      ['Faculdade (FIES)', 'Educação', 'fixa', '', 20],
      ['Impostos - DAS', 'Impostos', 'fixa', '', 21],
      ['Escola das filhas', 'Educação', 'fixa', '', 22],
      ['Telefonia e débitos avulsos', 'Casa', 'variavel', '', 23],
      ['Alimentação e combustível avulso', 'Alimentação', 'variavel', '', 24],
    ]
    const col = app.findCollectionByNameOrId('categorias')
    for (let i = 0; i < CATS.length; i++) {
      const c = CATS[i]
      try {
        app.findFirstRecordByData('categorias', 'nome', c[0])
      } catch (_) {
        const rec = new Record(col)
        rec.set('nome', c[0])
        rec.set('grupo', c[1])
        rec.set('tipo', c[2])
        rec.set('cartao', c[3])
        rec.set('ordem', c[4])
        app.save(rec)
      }
    }
  },
  (app) => {
    const col = app.findCollectionByNameOrId('categorias')
    app.truncateCollection(col)
  },
)
