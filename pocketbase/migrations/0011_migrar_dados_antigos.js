// 0011_migrar_dados_antigos.js — Move os dados da estrutura antiga
// (lancamentos/categorias/cartoes/tetos globais) para a estrutura nova por
// usuário (contas/categorias_user/cartoes_fatura/lancamentos_user).
//
// Idempotente: só cria o que não existe. Pode rodar mais de uma vez.
// Não apaga nada da estrutura antiga.
migrate(
  (app) => {
    const TAG = '[mig0011]'

    function dataNova(valorAntigo) {
      const s = String(valorAntigo || '')
      if (s.length === 0) return ''
      const iso = s.replace('T', ' ').replace('Z', '')
      const d = iso.slice(0, 19)
      if (d.length === 19) return d + '.000Z'
      return s.slice(0, 10) + ' 12:00:00.000Z'
    }

    const antigos = app.findRecordsByFilter('lancamentos', '', 'created', 0, 0)
    console.log(TAG + ' lançamentos antigos: ' + antigos.length)
    if (antigos.length === 0) return

    const donos = {}
    for (const l of antigos) {
      const uid = l.getString('user_id')
      if (uid) donos[uid] = true
    }
    const listaDonos = Object.keys(donos)
    console.log(TAG + ' donos: ' + listaDonos.join(','))

    // tipo de cada categoria antiga pelo uso real nos lançamentos
    const uso = {}
    for (const l of antigos) {
      const cid = l.getString('categoria')
      if (!cid) continue
      if (!uso[cid]) uso[cid] = { r: 0, d: 0 }
      if (l.getString('tipo') === 'receita') uso[cid].r += 1
      else uso[cid].d += 1
    }

    // ---------- categorias ----------
    const catAntigas = app.findRecordsByFilter('categorias', '', 'ordem', 0, 0)
    const mapaCategoria = {}

    for (const uid of listaDonos) {
      const existentes = app.findRecordsByFilter(
        'categorias_user',
        'user_id = {:u}',
        'nome',
        0,
        0,
        { u: uid },
      )
      const porChave = {}
      for (const e of existentes) porChave[e.getString('nome') + '|' + e.getString('tipo')] = e.id

      let ordem = 0
      for (const ca of catAntigas) {
        const nome = ca.getString('nome')
        const u = uso[ca.id] || { r: 0, d: 0 }
        const tipo = u.r > u.d ? 'receita' : 'despesa'
        const chave = nome + '|' + tipo
        if (porChave[chave]) {
          mapaCategoria[ca.id] = porChave[chave]
          continue
        }
        const c = new Record(app.findCollectionByNameOrId('categorias_user'))
        c.set('user_id', uid)
        c.set('nome', nome)
        c.set('tipo', tipo)
        c.set('ordem', ordem++)
        c.set('padrao', false)
        try {
          app.save(c)
          porChave[chave] = c.id
          mapaCategoria[ca.id] = c.id
        } catch (err) {
          console.log(TAG + ' falhou categoria "' + nome + '": ' + err)
        }
      }
    }
    console.log(TAG + ' categorias mapeadas: ' + Object.keys(mapaCategoria).length)

    // ---------- contas (uma "Caixa" por dono) ----------
    const mapaConta = {}
    for (const uid of listaDonos) {
      let conta = null
      try {
        conta = app.findFirstRecordByFilter('contas', 'user_id = {:u} && nome = {:n}', {
          u: uid,
          n: 'Caixa',
        })
      } catch (_) {
        conta = null
      }
      if (!conta) {
        conta = new Record(app.findCollectionByNameOrId('contas'))
        conta.set('user_id', uid)
        conta.set('nome', 'Caixa')
        conta.set('tipo', 'carteira')
        conta.set('saldo_inicial', 0)
        app.save(conta)
      }
      mapaConta[uid] = conta.id
    }

    // ---------- cartões (nome + teto vira limite) ----------
    const cartoesAntigos = app.findRecordsByFilter('cartoes', '', 'nome', 0, 0)
    const tetos = app.findRecordsByFilter('tetos', '', 'cartao', 0, 0)
    const tetoPorNome = {}
    for (const t of tetos) tetoPorNome[t.getString('cartao')] = t.getFloat('valor')

    const mapaCartao = {}
    for (const uid of listaDonos) {
      const existentes = app.findRecordsByFilter('cartoes_fatura', 'user_id = {:u}', 'nome', 0, 0, {
        u: uid,
      })
      const porNome = {}
      for (const e of existentes) porNome[e.getString('nome')] = e.id

      for (const ca of cartoesAntigos) {
        const nome = ca.getString('nome')
        if (!nome) continue
        if (porNome[nome]) {
          mapaCartao[nome] = porNome[nome]
          continue
        }
        const c = new Record(app.findCollectionByNameOrId('cartoes_fatura'))
        c.set('user_id', uid)
        c.set('nome', nome)
        const teto = tetoPorNome[nome]
        if (typeof teto === 'number' && teto > 0) c.set('limite_total', teto)
        try {
          app.save(c)
          porNome[nome] = c.id
          mapaCartao[nome] = c.id
        } catch (err) {
          console.log(TAG + ' falhou cartão "' + nome + '": ' + err)
        }
      }
    }
    console.log(TAG + ' cartões mapeados: ' + Object.keys(mapaCartao).length)

    // ---------- lançamentos ----------
    const colecao = app.findCollectionByNameOrId('lancamentos_user')
    let criados = 0
    let pulados = 0
    let erros = 0

    for (const l of antigos) {
      const uid = l.getString('user_id')
      if (!uid) {
        pulados += 1
        continue
      }

      const data = dataNova(l.getString('data'))
      const descricao = l.getString('descricao')
      const valor = l.getFloat('valor')
      const tipo = l.getString('tipo') === 'receita' ? 'receita' : 'despesa'

      try {
        app.findFirstRecordByFilter(
          'lancamentos_user',
          'user_id = {:u} && descricao = {:d} && data = {:dt} && valor = {:v} && tipo = {:t}',
          { u: uid, d: descricao, dt: data, v: valor, t: tipo },
        )
        pulados += 1
        continue
      } catch (_) {}

      const r = new Record(colecao)
      r.set('user_id', uid)
      r.set('data', data)
      r.set('descricao', descricao)
      r.set('valor', valor > 0 ? valor : 0.01)
      r.set('tipo', tipo)
      r.set('pago', l.getBool('pago'))

      const catId = mapaCategoria[l.getString('categoria')]
      if (catId) r.set('categoria_id', catId)

      const cartaoNome = l.getString('cartao')
      if (cartaoNome && mapaCartao[cartaoNome]) {
        r.set('cartao_id', mapaCartao[cartaoNome])
      } else if (mapaConta[uid]) {
        r.set('conta_id', mapaConta[uid])
      }

      const partes = []
      const est = l.getString('estabelecimento')
      if (est) partes.push(est)
      const comp = l.getString('competencia')
      if (comp) partes.push('comp ' + comp)
      partes.push('origem ' + l.id)
      r.set('observacao', partes.join(' · ').slice(0, 300))

      try {
        app.save(r)
        criados += 1
      } catch (err) {
        console.log(TAG + ' falhou lançamento ' + l.id + ': ' + err)
        erros += 1
      }
    }

    console.log(TAG + ' RESULTADO criados=' + criados + ' pulados=' + pulados + ' erros=' + erros)
  },
  (app) => {
    console.log('[mig0011] rollback: dados antigos permanecem intactos')
  },
)
