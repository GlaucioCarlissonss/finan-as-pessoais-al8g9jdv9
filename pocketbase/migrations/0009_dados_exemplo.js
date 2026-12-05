/* Migração 0009 — dados de exemplo para a conta do usuário
   glauciocarlissonss@gmail.com (dados de demonstração, idempotente). */
migrate(
  (app) => {
    const EMAIL = 'glauciocarlissonss@gmail.com'
    let usuario
    try {
      usuario = app.findAuthRecordByEmail('_pb_users_auth_', EMAIL)
    } catch (_) {
      return // usuário não existe ainda — nada a popular
    }
    const uid = usuario.id

    // ---- guarda-chave: se já foi populado, sai ----
    const existentes = app.findRecordsByFilter(
      'lancamentos_user',
      "user_id = '" + uid + "'",
      '',
      1,
      0,
    )
    if (existentes.length > 0) return

    // ---- contas ----
    const contasDef = [
      {
        nome: 'Conta corrente',
        tipo: 'corrente',
        cor: '#3b82f6',
        icone: '🏦',
        saldo_inicial: 1200,
      },
      { nome: 'Poupança', tipo: 'poupanca', cor: '#22c55e', icone: '🐖', saldo_inicial: 6500 },
      { nome: 'Carteira', tipo: 'carteira', cor: '#f59e0b', icone: '👛', saldo_inicial: 180 },
    ]
    const idConta = {}
    for (const c of contasDef) {
      const rec = new Record(app.findCollectionByNameOrId('contas'))
      rec.set('user_id', uid)
      for (const k in c) rec.set(k, c[k])
      app.save(rec)
      idConta[c.nome] = rec.id
    }

    // ---- cartão de crédito ----
    const cartaoRec = new Record(app.findCollectionByNameOrId('cartoes_fatura'))
    cartaoRec.set('user_id', uid)
    cartaoRec.set('nome', 'Cartão Nubank')
    cartaoRec.set('limite_total', 5000)
    cartaoRec.set('dia_fechamento', 28)
    cartaoRec.set('dia_vencimento', 8)
    cartaoRec.set('cor', '#8b5cf6')
    cartaoRec.set('icone', '💳')
    app.save(cartaoRec)
    const idCartao = cartaoRec.id

    // ---- categorias com subcategorias ----
    const paiDef = [
      {
        nome: 'Mercado',
        tipo: 'despesa',
        cor: '#84cc16',
        icone: '🛒',
        subs: ['Supermercado', 'Padaria', 'Açougue'],
      },
      {
        nome: 'Transporte',
        tipo: 'despesa',
        cor: '#f59e0b',
        icone: '🚗',
        subs: ['Uber', 'Combustível', 'Ônibus e metrô'],
      },
      {
        nome: 'Moradia',
        tipo: 'despesa',
        cor: '#3b82f6',
        icone: '🏠',
        subs: ['Aluguel', 'Condomínio', 'Energia', 'Internet'],
      },
      {
        nome: 'Lazer',
        tipo: 'despesa',
        cor: '#8b5cf6',
        icone: '🎬',
        subs: ['Restaurantes', 'Streamings', 'Passeios'],
      },
      {
        nome: 'Saúde',
        tipo: 'despesa',
        cor: '#10b981',
        icone: '💊',
        subs: ['Farmácia', 'Plano de saúde'],
      },
      {
        nome: 'Educação',
        tipo: 'despesa',
        cor: '#6366f1',
        icone: '📚',
        subs: ['Cursos', 'Livros'],
      },
      { nome: 'Salário', tipo: 'receita', cor: '#22c55e', icone: '💼', subs: [] },
      {
        nome: 'Investimentos',
        tipo: 'receita',
        cor: '#14b8a6',
        icone: '📈',
        subs: ['Rendimentos', 'Aportes'],
      },
    ]
    const idCat = {}
    let ordem = 0
    for (const p of paiDef) {
      const rec = new Record(app.findCollectionByNameOrId('categorias_user'))
      rec.set('user_id', uid)
      rec.set('nome', p.nome)
      rec.set('tipo', p.tipo)
      rec.set('cor', p.cor)
      rec.set('icone', p.icone)
      rec.set('ordem', ordem++)
      rec.set('padrao', true)
      app.save(rec)
      idCat[p.nome] = rec.id
      for (const s of p.subs) {
        const sub = new Record(app.findCollectionByNameOrId('categorias_user'))
        sub.set('user_id', uid)
        sub.set('nome', s)
        sub.set('tipo', p.tipo)
        sub.set('cor', p.cor)
        sub.set('icone', p.icone)
        sub.set('ordem', ordem++)
        sub.set('padrao', true)
        sub.set('pai_id', rec.id)
        app.save(sub)
        idCat[s] = sub.id
      }
    }

    // ---- lançamentos: últimos 3 meses (mês atual + 2 anteriores) ----
    const lancamentos = [] // { d, desc, valor, tipo, cat, conta?, cartao?, pago }
    const add = (o) => lancamentos.push(o)

    // referência: hoje; meses m1 (atual), m2, m3
    const hoje = new Date()
    const meses = []
    for (let i = 2; i >= 0; i--) {
      const d = new Date(hoje.getFullYear(), hoje.getMonth() - i, 1)
      meses.push({ ano: d.getFullYear(), mes: d.getMonth() + 1 })
    }
    const data = (ano, mes, dia) => {
      const d = new Date(ano, mes - 1, dia)
      const y = d.getFullYear()
      const m = String(d.getMonth() + 1).padStart(2, '0')
      const dd = String(d.getDate()).padStart(2, '0')
      return y + '-' + m + '-' + dd
    }
    // nº de dias no mês
    const diasMes = (ano, mes) => new Date(ano, mes, 0).getDate()

    for (const { ano, mes } of meses) {
      const ultimoDia = diasMes(ano, mes)
      const dia = (n) => data(ano, mes, Math.min(n, ultimoDia))
      const corrente = idConta['Conta corrente']
      const ehMesAtual = mes === hoje.getMonth() + 1 && ano === hoje.getFullYear()

      // receita fixa: salário
      add({
        d: dia(5),
        desc: 'Salário',
        valor: 5200,
        tipo: 'receita',
        cat: idCat['Salário'],
        conta: corrente,
        pago: !ehMesAtual || hoje.getDate() >= 5,
      })
      // receita eventual em m2 e m3: rendimento
      if (!ehMesAtual) {
        add({
          d: dia(20),
          desc: 'Rendimento CDB',
          valor: 120.5,
          tipo: 'receita',
          cat: idCat['Rendimentos'],
          conta: idConta['Poupança'],
          pago: true,
        })
      }

      // despesas fixas
      add({
        d: dia(10),
        desc: 'Aluguel',
        valor: 1500,
        tipo: 'despesa',
        cat: idCat['Aluguel'],
        conta: corrente,
        pago: !ehMesAtual || hoje.getDate() >= 10,
      })
      add({
        d: dia(12),
        desc: 'Condomínio',
        valor: 380,
        tipo: 'despesa',
        cat: idCat['Condomínio'],
        conta: corrente,
        pago: !ehMesAtual || hoje.getDate() >= 12,
      })
      add({
        d: dia(15),
        desc: 'Energia elétrica',
        valor: 145.7,
        tipo: 'despesa',
        cat: idCat['Energia'],
        conta: corrente,
        pago: !ehMesAtual || hoje.getDate() >= 15,
      })
      add({
        d: dia(15),
        desc: 'Internet fibra',
        valor: 99.9,
        tipo: 'despesa',
        cat: idCat['Internet'],
        conta: corrente,
        pago: !ehMesAtual || hoje.getDate() >= 15,
      })

      // mercado semanal (4 por mês, sempre na conta corrente)
      const mercados = ['Supermercado Pão de Açúcar', 'Mercado do bairro', 'Hortifruti', 'Atacadão']
      for (let i = 0; i < mercados.length; i++) {
        add({
          d: dia(3 + i * 7),
          desc: mercados[i],
          valor: 210.45 + i * 35.2,
          tipo: 'despesa',
          cat: idCat['Supermercado'],
          conta: corrente,
          pago: true,
        })
      }
      add({
        d: dia(18),
        desc: 'Padaria da esquina',
        valor: 42.8,
        tipo: 'despesa',
        cat: idCat['Padaria'],
        conta: idConta['Carteira'],
        pago: true,
      })

      // transporte
      for (let i = 0; i < 4; i++) {
        add({
          d: dia(2 + i * 8),
          desc: 'Uber',
          valor: 24.9 + i * 6.3,
          tipo: 'despesa',
          cat: idCat['Uber'],
          conta: corrente,
          pago: true,
        })
      }
      add({
        d: dia(8),
        desc: 'Posto Shell',
        valor: 185,
        tipo: 'despesa',
        cat: idCat['Combustível'],
        conta: corrente,
        pago: true,
      })

      // lazer: streamings no cartão + restaurantes
      add({
        d: dia(6),
        desc: 'Netflix',
        valor: 44.9,
        tipo: 'despesa',
        cat: idCat['Streamings'],
        cartao: idCartao,
        pago: false,
      })
      add({
        d: dia(7),
        desc: 'Spotify',
        valor: 21.9,
        tipo: 'despesa',
        cat: idCat['Streamings'],
        cartao: idCartao,
        pago: false,
      })
      add({
        d: dia(16),
        desc: 'Restaurante japonês',
        valor: 128.5,
        tipo: 'despesa',
        cat: idCat['Restaurantes'],
        cartao: idCartao,
        pago: false,
      })
      add({
        d: dia(22),
        desc: 'Cinema com a família',
        valor: 76,
        tipo: 'despesa',
        cat: idCat['Passeios'],
        conta: idConta['Carteira'],
        pago: true,
      })

      // saúde
      add({
        d: dia(14),
        desc: 'Farmácia São João',
        valor: 87.35,
        tipo: 'despesa',
        cat: idCat['Farmácia'],
        conta: corrente,
        pago: true,
      })
      add({
        d: dia(25),
        desc: 'Plano de saúde',
        valor: 320,
        tipo: 'despesa',
        cat: idCat['Plano de saúde'],
        conta: corrente,
        pago: !ehMesAtual || hoje.getDate() >= 25,
      })

      // educação (só nos 2 meses anteriores)
      if (!ehMesAtual) {
        add({
          d: dia(11),
          desc: 'Curso de inglês',
          valor: 250,
          tipo: 'despesa',
          cat: idCat['Cursos'],
          cartao: idCartao,
          pago: false,
        })
        add({
          d: dia(19),
          desc: 'Livro técnico',
          valor: 68.9,
          tipo: 'despesa',
          cat: idCat['Livros'],
          conta: corrente,
          pago: true,
        })
      }

      // compras no cartão
      add({
        d: dia(9),
        desc: 'Presente de aniversário',
        valor: 156.7,
        tipo: 'despesa',
        cat: idCat['Compras'] || idCat['Lazer'],
        cartao: idCartao,
        pago: false,
      })
    }

    const colLanc = app.findCollectionByNameOrId('lancamentos_user')
    for (const l of lancamentos) {
      const rec = new Record(colLanc)
      rec.set('user_id', uid)
      rec.set('data', l.d + ' 12:00:00.000Z')
      rec.set('descricao', l.desc)
      rec.set('valor', l.valor)
      rec.set('tipo', l.tipo)
      rec.set('categoria_id', l.cat || '')
      rec.set('conta_id', l.conta || '')
      rec.set('cartao_id', l.cartao || '')
      rec.set('pago', l.pago !== false)
      app.save(rec)
    }

    // ---- orçamentos (recorrentes, mes = '') ----
    const orcamentos = [
      { cat: 'Supermercado', limite: 1000 },
      { cat: 'Transporte', limite: 400 },
      { cat: 'Lazer', limite: 350 },
    ]
    const colOrc = app.findCollectionByNameOrId('orcamentos')
    for (const o of orcamentos) {
      const rec = new Record(colOrc)
      rec.set('user_id', uid)
      rec.set('categoria_id', idCat[o.cat] || idCat['Transporte'])
      rec.set('valor_limite', o.limite)
      rec.set('mes', '')
      app.save(rec)
    }

    // ---- objetivos ----
    const objetivos = [
      {
        nome: 'Reserva de emergência',
        emoji: '🛟',
        alvo: 15000,
        guardado: 6500,
        cor: '#22c55e',
        prazo: null,
      },
      {
        nome: 'Viagem em família',
        emoji: '✈️',
        alvo: 8000,
        guardado: 2100,
        cor: '#3b82f6',
        prazo: null,
      },
    ]
    const colObj = app.findCollectionByNameOrId('objetivos')
    for (const o of objetivos) {
      const rec = new Record(colObj)
      rec.set('user_id', uid)
      rec.set('nome', o.nome)
      rec.set('emoji', o.emoji)
      rec.set('valor_alvo', o.alvo)
      rec.set('valor_guardado', o.guardado)
      rec.set('prazo', o.prazo)
      rec.set('cor', o.cor)
      app.save(rec)
    }
  },
  (app) => {
    // down: remove os dados de exemplo do usuário-alvo
    const EMAIL = 'glauciocarlissonss@gmail.com'
    let usuario
    try {
      usuario = app.findAuthRecordByEmail('_pb_users_auth_', EMAIL)
    } catch (_) {
      return
    }
    const uid = usuario.id
    for (const nome of [
      'lancamentos_user',
      'orcamentos',
      'objetivos',
      'cartoes_fatura',
      'categorias_user',
      'contas',
    ]) {
      try {
        app
          .db()
          .newQuery('DELETE FROM ' + nome + ' WHERE user_id = {:uid}')
          .bind({ uid: uid })
          .execute()
      } catch (_) {}
    }
  },
)
