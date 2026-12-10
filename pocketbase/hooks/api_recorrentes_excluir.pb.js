/// DELETE /backend/v1/api/recorrentes — exclui um modelo de lançamento recorrente.
///
/// Contrato do n8n (pedido da DONA, 09/12/2026). Auth: `x-api-key` = secret
/// `API_N8N_KEY` (lido por nome).
///
///   DELETE /backend/v1/api/recorrentes?id=<id>
///   DELETE /backend/v1/api/recorrentes            body { id }
///
/// Exclui SÓ o modelo. Os lançamentos que ele já gerou FICAM: o cron/hook grava
/// `recorrente_id` neles, e apagar histórico financeiro por exclusão de modelo
/// seria perda de dado do dono. A resposta devolve quantos foram preservados, para
/// o n8n poder registrar.
///
/// Resposta 200: { ok: true, id, excluido: true, gerados_preservados: N }
/// Id inexistente -> 404. Sem id -> 400.
routerAdd('DELETE', '/backend/v1/api/recorrentes', (e) => {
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

  // ---------- id ----------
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

  // Quantos lançamentos já gerados ficam (informativo; não são tocados).
  var gerados = 0
  try {
    gerados = $app.countRecords('lancamentos_user', 'recorrente_id = "' + idModelo + '"')
  } catch (_) {
    gerados = 0
  }

  try {
    $app.delete(registro)
  } catch (err) {
    console.error('[api:recorrentes:excluir] ' + String(err))
    return e.json(500, { ok: false, erro: 'falha ao excluir: ' + String(err) })
  }

  return e.json(200, { ok: true, id: idModelo, excluido: true, gerados_preservados: gerados })
})
