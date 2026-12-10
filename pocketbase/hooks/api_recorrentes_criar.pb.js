/// POST /backend/v1/api/recorrentes — cria um modelo de lançamento recorrente.
///
/// Contrato do n8n (pedido da DONA, 09/12/2026). Auth: `x-api-key` = secret
/// `API_N8N_KEY` (lido por nome). Aceita os campos da coleção:
///   descricao*, valor*, tipo*, frequencia*, data_inicial*,
///   mes_inicio, mes_fim, ativo, categoria_id, conta_id, cartao_id
///   user_id*  (dono da recorrência — OBRIGATÓRIO, ver abaixo)
///
/// `user_id` é exigido de propósito. A API antiga (`common_api.js`) resolvia o
/// dono pelo "primeiro usuário do banco": com o n8n chamando sem `user_id`, a
/// recorrência cairia na carteira do dono sem ninguém pedir, e o cron geraria
/// lançamento real lá. Dono explícito, conferido contra a coleção `users` —
/// inexistente -> 404, ausente -> 400.
///
/// JANELA (pedido do dono, 09/12): mes_inicio e mes_fim são 'AAAA-MM', inclusivos;
/// mes_fim vazio = nunca termina. Esta rota recalcula `proxima_geracao` com a
/// MESMA régua do cron e do hook da coleção, sem depender deles.
/// Janela inválida (formato errado, ou fim antes do início) -> 400.
///
/// Resposta 201: { ok: true, id, item } — o item no MESMO formato da lista.
routerAdd('POST', '/backend/v1/api/recorrentes', (e) => {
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
  var proximaGeracao = function (dataInicial, mesInicio, mesFim, frequencia) {
    if (!dataInicial) return ''
    var inicio = mesInicio || mesDeData(dataInicial)
    var atual = String(dataInicial).slice(0, 10)
    var passos = 0
    while (mesDeData(atual) < inicio) {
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

  // ---------- corpo ----------
  var body = {}
  try {
    var info = e.requestInfo()
    if (info && info.body && typeof info.body === 'object') body = info.body
  } catch (_) {
    body = {}
  }

  var descricao = String(body.descricao || '')
    .trim()
    .slice(0, 140)
  if (descricao === '') return e.json(400, { ok: false, erro: 'descricao obrigatoria' })

  var valor =
    typeof body.valor === 'number' ? body.valor : Number(String(body.valor || '').replace(',', '.'))
  if (!isFinite(valor) || valor <= 0) {
    return e.json(400, { ok: false, erro: 'valor deve ser maior que zero' })
  }

  var tipo = String(body.tipo || '').trim()
  if (tipo !== 'receita' && tipo !== 'despesa') {
    return e.json(400, { ok: false, erro: 'tipo deve ser receita ou despesa' })
  }

  var frequencia = String(body.frequencia || '').trim() || 'mensal'
  if (frequencia !== 'semanal' && frequencia !== 'mensal' && frequencia !== 'anual') {
    return e.json(400, { ok: false, erro: 'frequencia deve ser semanal, mensal ou anual' })
  }

  var dataInicial = dia(body.data_inicial)
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dataInicial)) {
    return e.json(400, { ok: false, erro: 'data_inicial deve ser AAAA-MM-DD' })
  }

  var mesInicio = String(body.mes_inicio || '').trim() || mesDeData(dataInicial)
  var mesFim = String(body.mes_fim || '').trim()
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

  var userId = String(body.user_id || '').trim()
  if (userId === '') return e.json(400, { ok: false, erro: 'user_id obrigatorio' })
  try {
    $app.findRecordById('users', userId)
  } catch (_) {
    return e.json(404, { ok: false, erro: 'usuario nao encontrado: ' + userId })
  }

  var ativo = body.ativo === undefined || body.ativo === null ? true : body.ativo === true

  var registro = new Record($app.findCollectionByNameOrId('recorrentes'))
  registro.set('user_id', userId)
  registro.set('descricao', descricao)
  registro.set('valor', valor)
  registro.set('tipo', tipo)
  registro.set('frequencia', frequencia)
  registro.set('data_inicial', dataMeioDia(dataInicial))
  registro.set('mes_inicio', mesInicio)
  registro.set('mes_fim', mesFim)
  registro.set(
    'proxima_geracao',
    dataMeioDia(proximaGeracao(dataInicial, mesInicio, mesFim, frequencia)),
  )
  registro.set('ativo', ativo)
  var categoriaId = String(body.categoria_id || '').trim()
  if (categoriaId !== '') registro.set('categoria_id', categoriaId)
  var contaId = String(body.conta_id || '').trim()
  if (contaId !== '') registro.set('conta_id', contaId)
  var cartaoId = String(body.cartao_id || '').trim()
  if (cartaoId !== '') registro.set('cartao_id', cartaoId)

  try {
    $app.save(registro)
  } catch (err) {
    console.error('[api:recorrentes:criar] ' + String(err))
    return e.json(400, { ok: false, erro: 'falha ao criar: ' + String(err) })
  }

  return e.json(201, { ok: true, id: registro.id, item: objeto(registro) })
})
