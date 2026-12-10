/// PUT /backend/v1/api/recorrentes — atualiza um modelo de lançamento recorrente.
///
/// Contrato do n8n (pedido da DONA, 09/12/2026). Auth: `x-api-key` = secret
/// `API_N8N_KEY` (lido por nome).
///
///   PUT /backend/v1/api/recorrentes            body { id, ...campos }
///   PUT /backend/v1/api/recorrentes?id=<id>    body { ...campos }
///
/// Atualização PARCIAL: só os campos presentes no corpo mudam. Quando
/// `data_inicial`, `frequencia`, `mes_inicio` ou `mes_fim` vêm no corpo, a
/// `proxima_geracao` é recalculada com a MESMA régua do cron e do hook da
/// coleção: nunca antes do último lançamento já gerado, nunca fora da janela,
/// '' quando a janela terminou. Janela inválida -> 400.
///
/// O `user_id` do modelo NÃO muda por aqui: trocar o dono de uma recorrência por
/// API não é operação que o n8n precise e seria uma forma de escrever na carteira
/// de outra conta. Para mudar de dono, excluir e criar com o user_id certo.
///
/// O último lançamento gerado é lido com filtro SÓ pelo recorrente_id. `aspas()`
/// é aplicada para o id não quebrar o filtro, e `findRecordsByFilter` nunca leva
/// parâmetro `{:x}` (não funciona neste runtime — medido 09/12/2026).
///
/// Resposta 200: { ok: true, id, item }
routerAdd('PUT', '/backend/v1/api/recorrentes', (e) => {
  var aspas = function (v) {
    return String(v).replace(/\\/g, '\\\\').replace(/"/g, '\\"')
  }
  var segredo = function (chave) {
    var v = ''
    try {
      v = $secrets.get(chave) || ''
    } catch (_) {
      v = ''
    }
    if (v === '') {
      try {
        v = $os.getenv(chave) || ''
      } catch (_) {
        v = ''
      }
    }
    return v
  }
  var mesDeData = function (iso) {
    return iso ? String(iso).slice(0, 7) : ''
  }
  var dataMeioDia = function (iso) {
    return iso ? String(iso).slice(0, 10) + ' 12:00:00.000Z' : ''
  }
  var dataNoMes = function (ano, mes, dia) {
    var ultimoDia = new Date(Date.UTC(ano, mes, 0)).getUTCDate()
    var d = dia > ultimoDia ? ultimoDia : dia
    return ano + '-' + (mes < 10 ? '0' + mes : mes) + '-' + (d < 10 ? '0' + d : d)
  }
  var avancar = function (iso, frequencia) {
    var p = String(iso).slice(0, 10).split('-')
    var ano = parseInt(p[0], 10)
    var mes = parseInt(p[1], 10)
    var dia = parseInt(p[2], 10)
    if (frequencia === 'semanal') {
      var d = new Date(Date.UTC(ano, mes - 1, dia))
      d.setUTCDate(d.getUTCDate() + 7)
      return d.toISOString().slice(0, 10)
    }
    if (frequencia === 'anual') {
      ano += 1
    } else {
      mes += 1
      if (mes > 12) {
        mes = 1
        ano += 1
      }
    }
    return dataNoMes(ano, mes, dia)
  }
  var proximaGeracao = function (dataInicial, mesInicio, mesFim, ultimo, frequencia) {
    if (!dataInicial) return ''
    var inicio = mesInicio || mesDeData(dataInicial)
    var atual = String(dataInicial).slice(0, 10)
    var limite = String(ultimo || '').slice(0, 10)
    var passos = 0
    while (mesDeData(atual) < inicio) {
      if (++passos > 4000) return ''
      atual = avancar(atual, frequencia)
    }
    while (limite !== '' && atual <= limite) {
      if (++passos > 4000) return ''
      atual = avancar(atual, frequencia)
    }
    if (mesFim && mesDeData(atual) > mesFim) return ''
    return atual
  }
  var dia = function (v) {
    var s = String(v || '')
    return s ? s.slice(0, 10) : ''
  }
  var objeto = function (r) {
    return {
      id: r.id,
      user_id: String(r.getString('user_id') || ''),
      descricao: r.getString('descricao'),
      valor: r.getFloat('valor'),
      tipo: r.getString('tipo'),
      categoria_id: String(r.getString('categoria_id') || ''),
      conta_id: String(r.getString('conta_id') || ''),
      cartao_id: String(r.getString('cartao_id') || ''),
      frequencia: r.getString('frequencia'),
      data_inicial: dia(r.getString('data_inicial')),
      proxima_geracao: dia(r.getString('proxima_geracao')),
      mes_inicio: String(r.getString('mes_inicio') || ''),
      mes_fim: String(r.getString('mes_fim') || ''),
      ativo: r.getBool('ativo'),
      created: r.getString('created'),
      updated: r.getString('updated'),
    }
  }

  // ---------- autenticação ----------
  var esperada = segredo('API_N8N_KEY')
  if (esperada === '') {
    return e.json(503, {
      ok: false,
      erro: 'API_N8N_KEY nao configurada no servidor (falha fechada)',
    })
  }
  var recebida = ''
  try {
    recebida = e.request.header.get('x-api-key') || ''
  } catch (_) {
    recebida = ''
  }
  if (recebida === '' || recebida !== esperada) {
    return e.json(401, { ok: false, erro: 'chave de API invalida ou ausente' })
  }

  // ---------- corpo e id ----------
  var info = {}
  try {
    info = e.requestInfo() || {}
  } catch (_) {
    info = {}
  }
  var body = info && info.body && typeof info.body === 'object' ? info.body : {}
  var query = (info && info.query) || {}
  var idModelo = String(body.id || query.id || '').trim()
  if (idModelo === '') return e.json(400, { ok: false, erro: 'id obrigatorio' })

  var registro = null
  try {
    registro = $app.findRecordById('recorrentes', idModelo)
  } catch (_) {
    registro = null
  }
  if (!registro) return e.json(404, { ok: false, erro: 'recorrente nao encontrado: ' + idModelo })

  // ---------- campos ----------
  if (body.descricao !== undefined) {
    var descricao = String(body.descricao || '')
      .trim()
      .slice(0, 140)
    if (descricao === '') return e.json(400, { ok: false, erro: 'descricao nao pode ficar vazia' })
    registro.set('descricao', descricao)
  }
  if (body.valor !== undefined) {
    var valor =
      typeof body.valor === 'number' ? body.valor : Number(String(body.valor).replace(',', '.'))
    if (!isFinite(valor) || valor <= 0) {
      return e.json(400, { ok: false, erro: 'valor deve ser maior que zero' })
    }
    registro.set('valor', valor)
  }
  if (body.tipo !== undefined) {
    var tipo = String(body.tipo || '').trim()
    if (tipo !== 'receita' && tipo !== 'despesa') {
      return e.json(400, { ok: false, erro: 'tipo deve ser receita ou despesa' })
    }
    registro.set('tipo', tipo)
  }
  if (body.ativo !== undefined) registro.set('ativo', body.ativo === true)
  if (body.categoria_id !== undefined) registro.set('categoria_id', String(body.categoria_id || ''))
  if (body.conta_id !== undefined) registro.set('conta_id', String(body.conta_id || ''))
  if (body.cartao_id !== undefined) registro.set('cartao_id', String(body.cartao_id || ''))

  // ---------- janela e próxima geração ----------
  var mudouRegra =
    body.data_inicial !== undefined ||
    body.frequencia !== undefined ||
    body.mes_inicio !== undefined ||
    body.mes_fim !== undefined

  if (body.frequencia !== undefined) {
    var frequencia = String(body.frequencia || '').trim()
    if (frequencia !== 'semanal' && frequencia !== 'mensal' && frequencia !== 'anual') {
      return e.json(400, { ok: false, erro: 'frequencia deve ser semanal, mensal ou anual' })
    }
    registro.set('frequencia', frequencia)
  }

  if (mudouRegra) {
    var dataInicial =
      body.data_inicial !== undefined
        ? dia(body.data_inicial)
        : dia(registro.getString('data_inicial'))
    if (!/^\d{4}-\d{2}-\d{2}$/.test(dataInicial)) {
      return e.json(400, { ok: false, erro: 'data_inicial deve ser AAAA-MM-DD' })
    }
    var mesInicio =
      body.mes_inicio !== undefined
        ? String(body.mes_inicio || '').trim()
        : String(registro.getString('mes_inicio') || '').trim()
    if (mesInicio === '') mesInicio = mesDeData(dataInicial)
    var mesFim =
      body.mes_fim !== undefined
        ? String(body.mes_fim || '').trim()
        : String(registro.getString('mes_fim') || '').trim()

    var formatoMes = /^\d{4}-(0[1-9]|1[0-2])$/
    if (!formatoMes.test(mesInicio)) {
      return e.json(400, { ok: false, erro: 'mes_inicio deve ser AAAA-MM' })
    }
    if (mesFim !== '' && !formatoMes.test(mesFim)) {
      return e.json(400, { ok: false, erro: 'mes_fim deve ser AAAA-MM ou vazio' })
    }
    if (mesFim !== '' && mesFim < mesInicio) {
      return e.json(400, { ok: false, erro: 'o mes de fim nao pode ser anterior ao mes de inicio' })
    }

    // Último lançamento gerado: a próxima geração nunca volta para antes dele.
    var ultimo = ''
    try {
      var achados = $app.findRecordsByFilter(
        'lancamentos_user',
        'recorrente_id = "' + aspas(registro.id) + '"',
        '-data',
        1,
        0,
      )
      if (achados.length > 0) ultimo = dia(achados[0].getString('data'))
    } catch (_) {
      ultimo = ''
    }

    var freqEfetiva = String(registro.getString('frequencia') || '') || 'mensal'
    registro.set('data_inicial', dataMeioDia(dataInicial))
    registro.set('mes_inicio', mesInicio)
    registro.set('mes_fim', mesFim)
    registro.set(
      'proxima_geracao',
      dataMeioDia(proximaGeracao(dataInicial, mesInicio, mesFim, ultimo, freqEfetiva)),
    )
  }

  try {
    $app.save(registro)
  } catch (err) {
    console.error('[api:recorrentes:atualizar] ' + String(err))
    return e.json(400, { ok: false, erro: 'falha ao atualizar: ' + String(err) })
  }

  return e.json(200, { ok: true, id: registro.id, item: objeto(registro) })
})
