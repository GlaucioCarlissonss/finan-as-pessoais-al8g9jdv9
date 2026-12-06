// 0037_lanca_fatura_nubank_dezembro_2026.js — lanca a fatura da Beatriz.
//
// Fonte: uploads/70e0f5d5-Dezembro_2026.pdf (Nubank, venc. 09/12/2026).
// Conferencia: 46 compras = R$ 2.287,99 | estorno Puket -R$ 293,22
//              -> total R$ 1.994,77, exatamente o valor da fatura.
//
// Entra a PARCELA do mes (e o que saiu do bolso), com "x/y" na observacao.
// O pagamento da fatura anterior (R$ 1.735,25) NAO e compra: fica de fora.
migrate(
  (app) => {
    const EMAIL = 'glauciocarlissonss@gmail.com'
    let dono = null
    try {
      dono = app.findAuthRecordByEmail('users', EMAIL)
    } catch (_) {}
    if (!dono) {
      console.log('[0037] sem conta')
      return
    }
    const uid = dono.id

    let cartaoId = ''
    try {
      const cs = app.findRecordsByFilter(
        'cartoes_fatura',
        'nome = "Cartão Nubank (esposa)"',
        '',
        1,
        0,
      )
      if (cs.length > 0) cartaoId = cs[0].id
    } catch (_) {}
    if (!cartaoId) {
      try {
        const cs2 = app.findRecordsByFilter('cartoes_fatura', 'nome ~ "Nubank"', 'created', 1, 0)
        if (cs2.length > 0) cartaoId = cs2[0].id
      } catch (_) {}
    }
    let contaId = ''
    try {
      const cs = app.findRecordsByFilter('contas', 'user_id = "' + uid + '"', 'created', 1, 0)
      if (cs.length > 0) contaId = cs[0].id
    } catch (_) {}

    const cats = {}
    try {
      const rs = app.findRecordsByFilter('categorias_user', 'user_id = "' + uid + '"', '', 500, 0)
      for (let i = 0; i < rs.length; i++) {
        cats[String(rs[i].getString('nome')).toLowerCase()] = rs[i].id
      }
    } catch (_) {}

    const itens = [
      {
        d: '2026-11-02 12:00:00.000Z',
        ds: 'Fila (tênis) - parcela 11/12',
        v: 42.49,
        cat: 'Roupas e calçados',
        obs: 'Parcela 11 de 12',
      },
      {
        d: '2026-11-02 12:00:00.000Z',
        ds: 'Amazon - parcela 8/12',
        v: 32.51,
        cat: 'Compras online',
        obs: 'Parcela 8 de 12 · final 1492',
      },
      {
        d: '2026-11-02 12:00:00.000Z',
        ds: 'Puket - parcela 2/6',
        v: 146.61,
        cat: 'Roupas e calçados',
        obs: 'Parcela 2 de 6 · ESTORNADA em 20/11',
      },
      {
        d: '2026-11-02 12:00:00.000Z',
        ds: 'Amazon - parcela 3/10',
        v: 65.14,
        cat: 'Compras online',
        obs: 'Parcela 3 de 10 · final 9161',
      },
      {
        d: '2026-11-02 12:00:00.000Z',
        ds: 'Electrolux - parcela 2/10',
        v: 18.48,
        cat: 'Eletrodomésticos',
        obs: 'Parcela 2 de 10 · NuPay',
      },
      {
        d: '2026-11-02 12:00:00.000Z',
        ds: 'Pague Menos - parcela 5/6',
        v: 4.66,
        cat: 'Farmácia',
        obs: 'Parcela 5 de 6 · final 8988',
      },
      {
        d: '2026-11-02 12:00:00.000Z',
        ds: 'Danielle Mor (moda) - parcela 3/4',
        v: 16.29,
        cat: 'Roupas e calçados',
        obs: 'Parcela 3 de 4 · Jim.com',
      },
      {
        d: '2026-11-02 12:00:00.000Z',
        ds: 'Dafiti - parcela 4/5',
        v: 122.79,
        cat: 'Roupas e calçados',
        obs: 'Parcela 4 de 5 · final 0489',
      },
      {
        d: '2026-11-02 12:00:00.000Z',
        ds: 'Natura - parcela 4/6',
        v: 33.3,
        cat: 'Beleza e cosméticos',
        obs: 'Parcela 4 de 6 · final 5627',
      },
      {
        d: '2026-11-02 12:00:00.000Z',
        ds: 'O Boticário - parcela 9/12',
        v: 46.58,
        cat: 'Beleza e cosméticos',
        obs: 'Parcela 9 de 12 · final 5495',
      },
      {
        d: '2026-11-02 12:00:00.000Z',
        ds: 'Famous Cell (celular) - parcela 2/3',
        v: 70.66,
        cat: 'Eletrônicos',
        obs: 'Parcela 2 de 3 · final 2690',
      },
      {
        d: '2026-11-02 12:00:00.000Z',
        ds: 'Amazon - parcela 3/6',
        v: 47.24,
        cat: 'Compras online',
        obs: 'Parcela 3 de 6 · final 4906',
      },
      {
        d: '2026-11-02 12:00:00.000Z',
        ds: 'IAP Cosméticos - parcela 4/6',
        v: 9.83,
        cat: 'Beleza e cosméticos',
        obs: 'Parcela 4 de 6 · final 8988',
      },
      {
        d: '2026-11-02 12:00:00.000Z',
        ds: 'IAP Cosméticos - parcela 4/6',
        v: 4.91,
        cat: 'Beleza e cosméticos',
        obs: 'Parcela 4 de 6 · final 8988 (2ª linha)',
      },
      {
        d: '2026-11-02 12:00:00.000Z',
        ds: 'Studio Z (calçados) - parcela 4/10',
        v: 25.99,
        cat: 'Roupas e calçados',
        obs: 'Parcela 4 de 10 · final 5627',
      },
      {
        d: '2026-11-02 12:00:00.000Z',
        ds: 'TikTok Shop Youdocome - parcela 3/3',
        v: 65.33,
        cat: 'Compras online',
        obs: 'Parcela 3 de 3 · final 7316',
      },
      {
        d: '2026-11-02 12:00:00.000Z',
        ds: 'Pague Menos - parcela 5/5',
        v: 23.57,
        cat: 'Farmácia',
        obs: 'Parcela 5 de 5 · NuPay',
      },
      {
        d: '2026-11-02 12:00:00.000Z',
        ds: 'Amazon Marketplace - parcela 2/6',
        v: 39.04,
        cat: 'Compras online',
        obs: 'Parcela 2 de 6 · final 7498',
      },
      {
        d: '2026-11-02 12:00:00.000Z',
        ds: 'Natura (Mangabeira) - parcela 3/10',
        v: 13.62,
        cat: 'Beleza e cosméticos',
        obs: 'Parcela 3 de 10 · final 8988',
      },
      {
        d: '2026-11-02 12:00:00.000Z',
        ds: 'Magalu / Electrolux - parcela 9/10',
        v: 223.49,
        cat: 'Eletrodomésticos',
        obs: 'Parcela 9 de 10 · final 8988',
      },
      {
        d: '2026-11-02 12:00:00.000Z',
        ds: 'Pague Menos - parcela 5/5',
        v: 20.23,
        cat: 'Farmácia',
        obs: 'Parcela 5 de 5 · NuPay',
      },
      {
        d: '2026-11-02 12:00:00.000Z',
        ds: 'Pague Menos - parcela 4/5',
        v: 26.8,
        cat: 'Farmácia',
        obs: 'Parcela 4 de 5 · NuPay',
      },
      {
        d: '2026-11-02 12:00:00.000Z',
        ds: 'IAP Cosméticos - parcela 5/6',
        v: 12.5,
        cat: 'Beleza e cosméticos',
        obs: 'Parcela 5 de 6 · final 8988',
      },
      {
        d: '2026-11-02 12:00:00.000Z',
        ds: 'Ri Happy (brinquedos) - parcela 3/9',
        v: 33.1,
        cat: 'Presentes e brinquedos',
        obs: 'Parcela 3 de 9 · final 4101',
      },
      {
        d: '2026-11-02 12:00:00.000Z',
        ds: 'Pague Menos - parcela 5/5',
        v: 11.84,
        cat: 'Farmácia',
        obs: 'Parcela 5 de 5 · NuPay',
      },
      {
        d: '2026-11-03 12:00:00.000Z',
        ds: 'Rommanel (semijoias) - parcela 1/8',
        v: 23.65,
        cat: 'Presentes e brinquedos',
        obs: 'Parcela 1 de 8 · final 8988',
      },
      {
        d: '2026-11-03 12:00:00.000Z',
        ds: 'Lojas Americanas',
        v: 93.11,
        cat: 'Compras online',
        obs: 'Loja física/online · final 8988',
      },
      {
        d: '2026-11-04 12:00:00.000Z',
        ds: 'Americanas',
        v: 42.98,
        cat: 'Compras online',
        obs: 'Final 5092',
      },
      {
        d: '2026-11-05 12:00:00.000Z',
        ds: 'Pague Menos - parcela 1/3',
        v: 49.95,
        cat: 'Farmácia',
        obs: 'Parcela 1 de 3 · NuPay',
      },
      {
        d: '2026-11-07 12:00:00.000Z',
        ds: 'Fricotes Luxo (moda) - parcela 1/2',
        v: 33.99,
        cat: 'Roupas e calçados',
        obs: 'Parcela 1 de 2 · final 8988',
      },
      {
        d: '2026-11-07 12:00:00.000Z',
        ds: 'Carrefour João Pessoa',
        v: 13.4,
        cat: 'Mercado',
        obs: 'Compra rápida · final 8988',
      },
      {
        d: '2026-11-07 12:00:00.000Z',
        ds: 'Mania Feminina - parcela 1/4',
        v: 13.75,
        cat: 'Roupas e calçados',
        obs: 'Parcela 1 de 4 · final 8988',
      },
      {
        d: '2026-11-09 12:00:00.000Z',
        ds: 'Marisa - parcela 1/3',
        v: 130.76,
        cat: 'Roupas e calçados',
        obs: 'Parcela 1 de 3 · final 1551',
      },
      {
        d: '2026-11-09 12:00:00.000Z',
        ds: 'Pague Menos - parcela 1/2',
        v: 58.36,
        cat: 'Farmácia',
        obs: 'Parcela 1 de 2 · NuPay',
      },
      {
        d: '2026-11-11 12:00:00.000Z',
        ds: 'Netshoes - parcela 1/10',
        v: 106.06,
        cat: 'Roupas e calçados',
        obs: 'Parcela 1 de 10 · final 3095',
      },
      {
        d: '2026-11-14 12:00:00.000Z',
        ds: 'Ri Happy (brinquedos) - parcela 1/10',
        v: 39.07,
        cat: 'Presentes e brinquedos',
        obs: 'Parcela 1 de 10 · final 7487',
      },
      {
        d: '2026-11-19 12:00:00.000Z',
        ds: 'Amazon',
        v: 29.31,
        cat: 'Compras online',
        obs: 'Compra à vista · final 5098',
      },
      {
        d: '2026-11-20 12:00:00.000Z',
        ds: 'Amazon',
        v: 28.0,
        cat: 'Compras online',
        obs: 'Compra à vista · final 5279',
      },
      {
        d: '2026-11-20 12:00:00.000Z',
        ds: 'Claro Telefonia',
        v: 30.0,
        cat: 'Telefonia',
        obs: 'BMB*Claro · final 8988',
      },
      {
        d: '2026-11-21 12:00:00.000Z',
        ds: 'JRF Comércio de Calça - parcela 1/3',
        v: 59.98,
        cat: 'Roupas e calçados',
        obs: 'Parcela 1 de 3 · final 8988',
      },
      {
        d: '2026-11-21 12:00:00.000Z',
        ds: 'Marisa - parcela 1/3',
        v: 41.66,
        cat: 'Roupas e calçados',
        obs: 'Parcela 1 de 3 · final 8988',
      },
      {
        d: '2026-11-21 12:00:00.000Z',
        ds: 'Bag e Shoes (bolsas e sapatos) - parcela 1/4',
        v: 74.95,
        cat: 'Roupas e calçados',
        obs: 'Parcela 1 de 4 · final 8988',
      },
      {
        d: '2026-11-21 12:00:00.000Z',
        ds: 'Centauro - parcela 1/4',
        v: 86.13,
        cat: 'Roupas e calçados',
        obs: 'Parcela 1 de 4 · final 6079',
      },
      {
        d: '2026-11-21 12:00:00.000Z',
        ds: 'Selfit Mangabeira (academia)',
        v: 99.9,
        cat: 'Academia e esportes',
        obs: 'Mensalidade · final 4747',
      },
      {
        d: '2026-11-24 12:00:00.000Z',
        ds: 'Apple App Store / iCloud',
        v: 25.99,
        cat: 'Assinaturas e Serviços',
        obs: 'Apple.Com/Bill · final 8988',
      },
      {
        d: '2026-11-26 12:00:00.000Z',
        ds: 'Apple App Store / iCloud',
        v: 49.99,
        cat: 'Assinaturas e Serviços',
        obs: 'Apple.Com/Bill · final 8988',
      },
    ]

    const col = app.findCollectionByNameOrId('lancamentos_user')
    let n = 0
    let total = 0
    let semCat = 0
    for (let i = 0; i < itens.length; i++) {
      const it = itens[i]
      try {
        const r = new Record(col)
        r.set('user_id', uid)
        r.set('data', it.d)
        r.set('descricao', it.ds)
        r.set('valor', it.v)
        r.set('tipo', 'despesa')
        r.set('pago', false)
        r.set('observacao', it.obs)
        r.set('fonte', 'fatura_nubank_2026_12')
        if (contaId) r.set('conta_id', contaId)
        if (cartaoId) r.set('cartao_id', cartaoId)
        const cid = cats[it.cat.toLowerCase()]
        if (cid) {
          r.set('categoria_id', cid)
        } else {
          semCat += 1
          console.log('[0037] SEM CATEGORIA: ' + it.cat)
        }
        app.save(r)
        n += 1
        total += it.v
      } catch (err) {
        console.log('[0037] falhou ' + it.ds + ': ' + err)
      }
    }

    try {
      const r = new Record(col)
      r.set('user_id', uid)
      r.set('data', '2026-11-20 12:00:00.000Z')
      r.set('descricao', 'Estorno Puket - compra de 27/10 estornada')
      r.set('valor', 293.22)
      r.set('tipo', 'receita')
      r.set('pago', true)
      r.set('observacao', 'Estorno de R$ 879,66 em 6x; a 2a parcela foi devolvida')
      r.set('fonte', 'fatura_nubank_2026_12')
      if (contaId) r.set('conta_id', contaId)
      if (cartaoId) r.set('cartao_id', cartaoId)
      const cidE = cats['reembolso']
      if (cidE) r.set('categoria_id', cidE)
      app.save(r)
      console.log('[0037] estorno lancado como receita')
    } catch (err) {
      console.log('[0037] estorno: ' + err)
    }

    console.log(
      '[0037] RESULTADO lancados=' +
        n +
        ' soma=' +
        total.toFixed(2) +
        ' liquido=' +
        (total - 293.22).toFixed(2) +
        ' sem_categoria=' +
        semCat,
    )
  },
  (app) => {
    console.log('[0037] rollback: os lancamentos da fatura ficam')
  },
)
