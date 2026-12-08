/// GET /backend/v1/cartoes/estado — leitura de conferência (DONA, 08/12).
///
/// Só serve para eu VER os cartões com todos os campos. A coleção
/// `cartoes_fatura` não é legível pelo /api/collections (RLS) e o exportar do
/// WhatsApp devolve só id/user_id/nome — sem isto não há como provar que o
/// cadastro ficou certo nem conferir o que um teste tocou.
///
/// Autenticação igual à da rota garantir (secret de serviço).
/// `?user_id=` opcional filtra por usuário.
routerAdd('GET', '/backend/v1/cartoes/estado', (e) => {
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

  var candidatos = []
  var proprio = segredo('CARTOES_SERVICE_KEY')
  if (proprio !== '') candidatos.push(proprio)
  var ing = segredo('INGEST_KEY')
  if (ing !== '') candidatos.push(ing)
  if (candidatos.length === 0) {
    return e.json(503, { ok: false, erro: 'nenhum secret de servico configurado' })
  }
  var recebida = ''
  try {
    recebida = e.request.header.get('x-service-key') || e.request.header.get('apikey') || ''
  } catch (_) {
    recebida = ''
  }
  var autorizado = false
  for (var k = 0; k < candidatos.length; k++) {
    if (recebida !== '' && recebida === candidatos[k]) autorizado = true
  }
  if (!autorizado) {
    return e.json(401, { ok: false, erro: 'chave de servico invalida ou ausente' })
  }

  var filtro = ''
  try {
    var uid = String(e.request.url.query().get('user_id') || '').trim()
    if (uid) filtro = 'user_id = "' + uid.replace(/"/g, '\\"') + '"'
  } catch (_) {}

  var lista = []
  try {
    lista = $app.findRecordsByFilter('cartoes_fatura', filtro, 'created', 2000, 0)
  } catch (err) {
    return e.json(500, { ok: false, erro: 'falha ao listar: ' + String(err) })
  }

  var out = []
  for (var i = 0; i < lista.length; i++) {
    var c = lista[i]
    out.push({
      id: c.id,
      user_id: String(c.getString('user_id') || ''),
      nome: String(c.getString('nome') || ''),
      titular: String(c.getString('titular') || ''),
      final: String(c.getString('final') || ''),
      limite_total: c.getFloat('limite_total') || 0,
      dia_fechamento: c.getFloat('dia_fechamento') || 0,
      dia_vencimento: c.getFloat('dia_vencimento') || 0,
      cor: String(c.getString('cor') || ''),
      created: String(c.getString('created') || ''),
    })
  }
  return e.json(200, { ok: true, total: out.length, cartoes: out })
})
