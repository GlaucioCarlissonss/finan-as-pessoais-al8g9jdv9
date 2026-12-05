// pocketbase/hooks/api_receitas.js
// GET/POST /backend/v1/api/receitas — lista e cria receitas.
// Lógica 100% inline. Auth: x-api-key contra o secret API_N8N_KEY.

routerAdd('GET', '/backend/v1/api/receitas', (e) => {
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
    const fonte = q.get('fonte') || ''
    const ini = q.get('dataInicio') || ''
    const fim = q.get('dataFim') || ''

    let filtro = "tipo = 'receita'"
    if (fonte !== '') filtro += " && conta_id = '" + fonte.replace(/'/g, "\\'") + "'"
    if (ini !== '') filtro += " && data >= '" + ini.replace(/'/g, "\\'") + "'"
    if (fim !== '') filtro += " && data <= '" + fim.replace(/'/g, "\\'") + "'"

    const total = $app.countRecords('lancamentos_user', filtro)
    const registros = $app.findRecordsByFilter(
      'lancamentos_user',
      filtro,
      '-data,-created',
      limit,
      offset,
    )

    const itens = []
    for (const r of registros) {
      const o = JSON.parse(toString(r))
      o.conta_nome = ''
      const contaId = r.getString('conta_id')
      if (contaId) {
        try {
          o.conta_nome = $app.findRecordById('contas', contaId).getString('nome')
        } catch (_) {}
      }
      itens.push(o)
    }
    return e.json(200, { success: true, data: itens, total: total })
  } catch (err) {
    $app.logger().error('GET /receitas falhou', 'error', String(err))
    return e.json(500, { success: false, error: 'Erro interno ao listar receitas.' })
  }
})

routerAdd('POST', '/backend/v1/api/receitas', (e) => {
  const esperada = $secrets.get('API_N8N_KEY') || ''
  const recebida = (e.request.header.get('x-api-key') || '').trim()
  if (esperada === '' || recebida === '' || recebida !== esperada) {
    return e.json(401, { success: false, error: 'Chave de API inválida ou ausente.' })
  }
  try {
    const info = e.requestInfo()
    const body = info && info.body && typeof info.body === 'object' ? info.body : {}

    const faltando = []
    const descricao =
      body.descricao !== undefined && body.descricao !== null ? String(body.descricao).trim() : ''
    if (descricao === '') faltando.push('descricao')
    const valor = body.valor
    if (typeof valor !== 'number' || isNaN(valor) || valor <= 0) faltando.push('valor')
    const data = body.data !== undefined && body.data !== null ? String(body.data).trim() : ''
    if (data === '') faltando.push('data')
    const fonteId =
      body.fonteId !== undefined && body.fonteId !== null ? String(body.fonteId).trim() : ''
    if (fonteId === '') faltando.push('fonteId')

    if (faltando.length > 0) {
      return e.json(400, {
        success: false,
        error: 'Campos obrigatórios ausentes ou inválidos: ' + faltando.join(', ') + '.',
      })
    }

    let conta = null
    try {
      conta = $app.findRecordById('contas', fonteId)
    } catch (_) {
      return e.json(400, {
        success: false,
        error: 'A fonte (conta) informada não existe: ' + fonteId + '.',
      })
    }

    const r = new Record($app.findCollectionByNameOrId('lancamentos_user'))
    r.set('tipo', 'receita')
    r.set('descricao', descricao)
    r.set('valor', valor)
    r.set('data', String(data).slice(0, 10) + ' 12:00:00.000Z')
    r.set('conta_id', conta.id)
    r.set('user_id', conta.getString('user_id'))
    r.set('pago', body.pago === true)

    if (
      body.observacao !== undefined &&
      body.observacao !== null &&
      String(body.observacao) !== ''
    ) {
      r.set('observacao', String(body.observacao).slice(0, 300))
    }

    if (body.categoria !== undefined && body.categoria !== null && String(body.categoria) !== '') {
      const catId = String(body.categoria)
      try {
        r.set('categoria_id', $app.findRecordById('categorias_user', catId).id)
      } catch (_) {
        return e.json(400, {
          success: false,
          error: 'A categoria informada não existe: ' + catId + '.',
        })
      }
    }

    if (
      body.anexoUrl !== undefined &&
      body.anexoUrl !== null &&
      String(body.anexoUrl).trim() !== ''
    ) {
      const url = String(body.anexoUrl).trim()
      if (!/^https?:\/\/\S+$/.test(url)) {
        return e.json(400, { success: false, error: 'O campo anexoUrl deve ser uma URL http(s).' })
      }
      r.set('anexo_url', url)
    }

    try {
      $app.save(r)
    } catch (errSalvar) {
      $app.logger().error('POST /receitas falhou ao salvar', 'error', String(errSalvar))
      return e.json(400, {
        success: false,
        error: 'Não foi possível criar a receita. Verifique os dados enviados.',
      })
    }

    const salvo = $app.findRecordById('lancamentos_user', r.id)
    const o = JSON.parse(toString(salvo))
    o.conta_nome = conta.getString('nome')
    return e.json(201, { success: true, data: o })
  } catch (err) {
    $app.logger().error('POST /receitas falhou', 'error', String(err))
    return e.json(500, { success: false, error: 'Erro interno ao criar receita.' })
  }
})
