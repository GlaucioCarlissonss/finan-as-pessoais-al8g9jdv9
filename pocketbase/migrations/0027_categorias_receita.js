// 0027_categorias_receita.js — cria as categorias de RECEITA que faltavam.
//
// Achado do teste do dono (06/12): mandou "INSS 1570" — o tipo foi reconhecido
// como receita, mas não havia categoria de receita para INSS/aposentadoria, e
// o rascunho ficava pedindo categoria para sempre. A conta dele só tinha 8
// categorias de receita (Salário, Investimentos, Rendimentos, Aportes,
// Outras receitas, Empréstimo recebido, Sistema recorrente, Outros).
//
// Cria as que faltam para os casos reais: INSS, aposentadoria, benefício,
// pensão, aluguel recebido, restituição, venda, reembolso, transferência.
// Idempotente: não duplica se já existir com o mesmo nome.
migrate(
  (app) => {
    var EMAIL = 'glauciocarlissonss@gmail.com'
    var dono = null
    try {
      dono = app.findAuthRecordByEmail('users', EMAIL)
    } catch (err) {
      console.log('[0027] conta não encontrada: ' + err)
      return
    }
    if (!dono) {
      console.log('[0027] sem conta, abortando')
      return
    }
    var uid = dono.id

    var novas = [
      { nome: 'INSS', icone: '🏛️', cor: '#0ea5e9' },
      { nome: 'Aposentadoria', icone: '👴', cor: '#0ea5e9' },
      { nome: 'Benefício', icone: '🎖️', cor: '#0ea5e9' },
      { nome: 'Pensão', icone: '🤝', cor: '#0ea5e9' },
      { nome: 'Aluguel recebido', icone: '🏠', cor: '#22c55e' },
      { nome: 'Restituição', icone: '🧾', cor: '#22c55e' },
      { nome: 'Venda', icone: '🏷️', cor: '#22c55e' },
      { nome: 'Reembolso', icone: '↩️', cor: '#22c55e' },
      { nome: 'Transferência recebida', icone: '📥', cor: '#22c55e' },
      { nome: 'Outras receitas', icone: '➕', cor: '#22c55e' },
    ]

    var existentes = {}
    try {
      var atuais = app.findRecordsByFilter(
        'categorias_user',
        'user_id = "' + uid + '" && tipo = "receita"',
        'ordem',
        500,
        0,
      )
      for (var i = 0; i < atuais.length; i++) {
        existentes[String(atuais[i].getString('nome')).toLowerCase()] = true
      }
    } catch (_) {}

    var col = app.findCollectionByNameOrId('categorias_user')
    var ordem = 1000
    var criadas = 0
    for (var n = 0; n < novas.length; n++) {
      var c = novas[n]
      if (existentes[c.nome.toLowerCase()]) {
        console.log('[0027] já existe: ' + c.nome)
        continue
      }
      try {
        var r = new Record(col)
        r.set('user_id', uid)
        r.set('nome', c.nome)
        r.set('tipo', 'receita')
        r.set('icone', c.icone)
        r.set('cor', c.cor)
        r.set('ordem', ordem++)
        r.set('padrao', false)
        app.save(r)
        criadas += 1
        console.log('[0027] criada: ' + c.nome)
      } catch (err) {
        console.log('[0027] ' + c.nome + ': ' + err)
      }
    }

    var totalReceita = 0
    try {
      totalReceita = app.findRecordsByFilter(
        'categorias_user',
        'user_id = "' + uid + '" && tipo = "receita"',
        '',
        500,
        0,
      ).length
    } catch (_) {}
    console.log('[0027] RESULTADO criadas=' + criadas + ' | receita agora=' + totalReceita)
  },
  (app) => {
    console.log('[0027] rollback: as categorias criadas ficam')
  },
)
