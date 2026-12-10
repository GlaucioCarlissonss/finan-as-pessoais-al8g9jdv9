/// GET /backend/v1/api/recorrentes — lista os modelos de lançamento recorrente.
///
/// Contrato do n8n (pedido da DONA, 09/12/2026). Autenticação por header
/// `x-api-key` = secret `API_N8N_KEY`, lido SEMPRE por nome; valor nunca no
/// código. Secret ausente no servidor -> 503 (falha fechada). Chave errada ou
/// ausente -> 401.
///
/// Filtros opcionais por query string:
///   ?ativo=true|false     só os ativos / só os inativos
///   ?frequencia=semanal|mensal|anual
///   ?user_id=<id>         restringe a uma conta
///
/// Resposta: { ok: true, total, itens: [ { ...campos da coleção } ] }
/// Datas saem como 'AAAA-MM-DD' (data_inicial, proxima_geracao); created e
/// updated em ISO completo.
///
/// Por que este arquivo existe (e não o antigo `recorrentes_api.js`): aquele abria
/// com `load('common_api.js')`, que NÃO existe no PocketBase 0.36.7, e não tinha a
/// extensão `.pb.js` — o PocketBase nunca o carregou, e por isso
/// `/backend/v1/api/*` respondia 404 desde sempre. `require` de arquivo do projeto
/// também não funciona no Skip ("Invalid module"). Aqui não há dependência de
/// arquivo: os poucos auxiliares são declarados DENTRO do callback, porque
/// declaração de nível superior não é visível no handler (medido 09/12/2026).
routerAdd('GET', '/backend/v1/api/recorrentes', (e) => {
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

  // ---------- filtros ----------
  var query = {}
  try {
    var info = e.requestInfo()
    query = (info && info.query) || {}
  } catch (_) {
    query = {}
  }
  var filtros = []
  var uid = String(query.user_id || '').trim()
  if (uid !== '') filtros.push('user_id = "' + aspas(uid) + '"')
  var ativoParam = String(query.ativo || '')
    .trim()
    .toLowerCase()
  if (ativoParam !== '') {
    if (
      ativoParam !== 'true' &&
      ativoParam !== 'false' &&
      ativoParam !== '1' &&
      ativoParam !== '0'
    ) {
      return e.json(400, { ok: false, erro: 'ativo deve ser true ou false' })
    }
    filtros.push('ativo = ' + (ativoParam === 'true' || ativoParam === '1' ? 'true' : 'false'))
  }
  var freq = String(query.frequencia || '')
    .trim()
    .toLowerCase()
  if (freq !== '') {
    if (freq !== 'semanal' && freq !== 'mensal' && freq !== 'anual') {
      return e.json(400, { ok: false, erro: 'frequencia deve ser semanal, mensal ou anual' })
    }
    filtros.push('frequencia = "' + freq + '"')
  }

  var lista = []
  try {
    lista = $app.findRecordsByFilter(
      'recorrentes',
      filtros.join(' && '),
      'proxima_geracao,created',
      500,
      0,
    )
  } catch (err) {
    console.error('[api:recorrentes:listar] ' + String(err))
    return e.json(500, { ok: false, erro: 'falha ao ler recorrentes' })
  }

  var itens = []
  for (var i = 0; i < lista.length; i++) itens.push(objeto(lista[i]))

  return e.json(200, { ok: true, total: itens.length, itens: itens })
})
