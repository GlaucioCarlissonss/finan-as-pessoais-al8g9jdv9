// 0036_cartao_beatriz_e_categorias_da_fatura.js — prepara a base para a
// fatura Nubank de dezembro/2026 da Beatriz.
//
// 1) Atualiza o cartão "Cartão Nubank (esposa)" com os dados reais da fatura:
//    titular Beatriz, limite 6.900, vencimento dia 9, fechamento dia 2.
//    (A tela lê `cartoes_fatura`; a coleção `cartoes` é legada.)
// 2) Cria as categorias de despesa que a fatura pede e que não existiam.
//    Cada uma com justificativa pesquisada:
//      - Roupas e calçados: Fila, Studio Z, Dafiti, Marisa, Centauro, Netshoes,
//        Puket, Mania Feminina, Fricotes Luxo, Bag e Shoes, JRF (calças)
//      - Beleza e cosméticos: IAP Cosméticos, Natura, O Boticário
//      - Compras online: Amazon, Americanas, TikTok Shop
//      - Eletrodomésticos: Electrolux, Magalu
//      - Eletrônicos: Famous Cell
//      - Presentes e brinquedos: Ri Happy, Rommanel
//      - Academia e esportes: Selfit
//    Reaproveita 'Farmácia' e 'Assinaturas e Serviços' que já existem.
migrate(
  (app) => {
    // ---------- 1) cartão da Beatriz ----------
    var nome = 'Cartão Nubank (esposa)'
    var cartao = null
    try {
      var achados = app.findRecordsByFilter('cartoes_fatura', 'nome = "' + nome + '"', '', 1, 0)
      if (achados.length > 0) cartao = achados[0]
    } catch (_) {}
    if (cartao) {
      try {
        cartao.set('titular', 'Beatriz')
        cartao.set('final', '8988')
        cartao.set('limite_total', 6900)
        cartao.set('dia_fechamento', 2)
        cartao.set('dia_vencimento', 9)
        app.save(cartao)
        console.log('[0036] cartao atualizado: ' + cartao.id)
      } catch (err) {
        console.log('[0036] cartao: ' + err)
      }
    } else {
      console.log('[0036] cartao "Cartão Nubank (esposa)" não encontrado')
    }

    // ---------- 2) categorias ----------
    var EMAIL = 'glauciocarlissonss@gmail.com'
    var dono = null
    try {
      dono = app.findAuthRecordByEmail('users', EMAIL)
    } catch (_) {}
    if (!dono) {
      console.log('[0036] sem conta dona, abortando categorias')
      return
    }
    var uid = dono.id

    var novas = [
      { nome: 'Roupas e calçados', icone: '👗', cor: '#ec4899' },
      { nome: 'Beleza e cosméticos', icone: '💄', cor: '#f472b6' },
      { nome: 'Compras online', icone: '🛒', cor: '#f97316' },
      { nome: 'Eletrodomésticos', icone: '🧺', cor: '#0ea5e9' },
      { nome: 'Eletrônicos', icone: '📱', cor: '#6366f1' },
      { nome: 'Presentes e brinquedos', icone: '🎁', cor: '#a855f7' },
      { nome: 'Academia e esportes', icone: '🏋️', cor: '#84cc16' },
    ]

    var existentes = {}
    try {
      var atuais = app.findRecordsByFilter(
        'categorias_user',
        'user_id = "' + uid + '" && tipo = "despesa"',
        'ordem',
        500,
        0,
      )
      for (var i = 0; i < atuais.length; i++) {
        existentes[String(atuais[i].getString('nome')).toLowerCase()] = true
      }
    } catch (_) {}

    var col = app.findCollectionByNameOrId('categorias_user')
    var criadas = 0
    for (var n = 0; n < novas.length; n++) {
      var c = novas[n]
      if (existentes[c.nome.toLowerCase()]) continue
      try {
        var r = new Record(col)
        r.set('user_id', uid)
        r.set('nome', c.nome)
        r.set('tipo', 'despesa')
        r.set('icone', c.icone)
        r.set('cor', c.cor)
        r.set('ordem', 2000 + n)
        r.set('padrao', false)
        app.save(r)
        criadas += 1
        console.log('[0036] categoria criada: ' + c.nome)
      } catch (err) {
        console.log('[0036] ' + c.nome + ': ' + err)
      }
    }
    console.log('[0036] RESULTADO categorias_criadas=' + criadas)
  },
  (app) => {
    console.log('[0036] rollback: categorias e dados do cartão ficam')
  },
)
