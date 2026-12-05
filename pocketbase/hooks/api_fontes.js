// pocketbase/hooks/api_fontes.js
// GET/POST /backend/v1/api/fontes — lista e cria contas (fontes).
// Lógica 100% inline. Auth: x-api-key contra o secret API_N8N_KEY.

routerAdd('GET', '/backend/v1/api/fontes', (e) => {
  const esperada = $secrets.get('API_N8N_KEY') || ''
  const recebida = (e.request.header.get('x-api-key') || '').trim()
  if (esperada === '' || recebida === '' || recebida !== esperada) {
    return e.json(401, { success: false, error: 'Chave de API inválida ou ausente.' })
  }
  try {
    const q = e.request.url.query()
    const lr = parseInt(q.get('limit') || '50', 10)
    const limit = isNaN(lr) ? 50 : Math.min(Math.max(lr, 1), 200)
    const or = parseInt(q.get('offset') || '0', 10)
    const offset = isNaN(or) || or < 0 ? 0 : or

    const total = $app.countRecords('contas')
    const registros = $app.findRecordsByFilter('contas', '', 'nome', limit, offset)
    const itens = []
    for (const r of registros) itens.push(JSON.parse(toString(r)))
    return e.json(200, { success: true, data: itens, total: total })
  } catch (err) {
    $app.logger().error('GET /fontes falhou', 'error', String(err))
    return e.json(500, { success: false, error: 'Erro interno ao listar fontes.' })
  }
})

routerAdd('POST', '/backend/v1/api/fontes', (e) => {
  const esperada = $secrets.get('API_N8N_KEY') || ''
  const recebida = (e.request.header.get('x-api-key') || '').trim()
  if (esperada === '' || recebida === '' || recebida !== esperada) {
    return e.json(401, { success: false, error: 'Chave de API inválida ou ausente.' })
  }
  try {
    const info = e.requestInfo()
    const body = info && info.body && typeof info.body === 'object' ? info.body : {}

    const nome = body.nome !== undefined && body.nome !== null ? String(body.nome).trim() : ''
    if (nome === '') {
      return e.json(400, { success: false, error: 'Campo obrigatório ausente: nome.' })
    }

    const tipo = body.tipo !== undefined && body.tipo !== null ? String(body.tipo) : 'outros'
    const tiposOk = ['corrente', 'poupanca', 'carteira', 'outros']
    if (tiposOk.indexOf(tipo) === -1) {
      return e.json(400, {
        success: false,
        error: 'O campo tipo deve ser: corrente, poupanca, carteira ou outros.',
      })
    }

    let users = []
    try {
      users = $app.findRecordsByFilter('users', '', 'created', 1, 0)
    } catch (_) {
      users = []
    }
    if (users.length === 0) {
      return e.json(400, {
        success: false,
        error: 'Nenhum usuário cadastrado para ser dono da fonte.',
      })
    }

    const r = new Record($app.findCollectionByNameOrId('contas'))
    r.set('user_id', users[0].id)
    r.set('nome', nome)
    r.set('tipo', tipo)
    if (body.cor !== undefined && body.cor !== null) r.set('cor', String(body.cor))
    if (body.icone !== undefined && body.icone !== null) r.set('icone', String(body.icone))
    if (body.saldoInicial !== undefined && body.saldoInicial !== null) {
      const s = body.saldoInicial
      if (typeof s !== 'number' || isNaN(s)) {
        return e.json(400, { success: false, error: 'O campo saldoInicial deve ser um número.' })
      }
      r.set('saldo_inicial', s)
    }

    try {
      $app.save(r)
    } catch (errSalvar) {
      $app.logger().error('POST /fontes falhou ao salvar', 'error', String(errSalvar))
      return e.json(400, {
        success: false,
        error: 'Não foi possível criar a fonte. Nome já existente ou dado inválido.',
      })
    }

    return e.json(201, { success: true, data: JSON.parse(toString(r)) })
  } catch (err) {
    $app.logger().error('POST /fontes falhou', 'error', String(err))
    return e.json(500, { success: false, error: 'Erro interno ao criar fonte.' })
  }
})
