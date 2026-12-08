/// POST /backend/v1/whatsapp/importar — importa faturas já lidas (DONA, 08/12).
///
/// Por que existe: o fluxo de fatura do WhatsApp precisa que ELE mande o PDF.
/// Quando eu leio a fatura e confiro a soma aqui fora, não havia como gravar:
/// só existia o caminho pela conversa. Esta rota recebe o resultado da leitura
/// (o mesmo JSON que o leitor devolve) e grava exatamente como o fluxo grava,
/// com a mesma idempotência.
///
/// Corpo:
///   { "user_id": "...", "cartao_id": "...", "simular": true,
///     "chave_base": "fatura:itau-2026-12",
///     "compras": [{"descricao","valor","data","mes_ref":[a,m],"parcela_rotulo","projecao"}] }
///
/// NÃO inventa dado: grava só o que vem no corpo. `simular: true` (padrão)
/// devolve o que faria, sem gravar.
///
/// Idempotência: chave_externa = chave_base + '#' + índice. Reimportar a mesma
/// fatura não duplica (índice único parcial em user_id + chave_externa).
///
/// Autenticação: secret de serviço (x-service-key / apikey), igual à do
/// cartoes/garantir. Falha fechada.
routerAdd('POST', '/backend/v1/whatsapp/importar', (e) => {
  var TAG = '[whatsapp-importar]'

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
  var fat = segredo('FATURA_TOKEN')
  if (fat !== '') candidatos.push(fat)
  if (candidatos.length === 0) {
    return e.json(503, { ok: false, erro: 'nenhum secret de servico configurado' })
  }
  var recebida = ''
  try {
    recebida =
      e.request.header.get('x-service-key') ||
      e.request.header.get('apikey') ||
      e.request.header.get('x-api-key') ||
      ''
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

  var body = {}
  try {
    var info = e.requestInfo()
    if (info && info.body && typeof info.body === 'object') body = info.body
  } catch (_) {
    body = {}
  }

  var uid = String(body.user_id || '').trim()
  if (!uid) return e.json(400, { ok: false, erro: 'user_id obrigatorio' })
  var simular = body.simular !== false

  var cartao = String(body.cartao_id || '').trim()
  if (cartao !== '') {
    try {
      $app.findRecordById('cartoes_fatura', cartao)
    } catch (_) {
      return e.json(400, { ok: false, erro: 'cartao_id nao existe: ' + cartao })
    }
  }

  var chaveBase = String(body.chave_base || '').trim()
  if (chaveBase === '') chaveBase = 'import:' + uid + ':' + Date.now()

  var compras = body.compras
  if (!compras || !compras.length) {
    return e.json(400, { ok: false, erro: 'compras vazio' })
  }

  var pad2 = function (n) {
    return (n < 10 ? '0' : '') + n
  }

  // conferência: a soma dos valores tem de bater com o que o chamador mandou
  var soma = 0
  for (var i = 0; i < compras.length; i++) soma += Number(compras[i].valor || 0)
  soma = Math.round(soma * 100) / 100
  var totalDeclarado =
    body.total_declarado === undefined || body.total_declarado === null
      ? null
      : Math.round(Number(body.total_declarado) * 100) / 100
  if (totalDeclarado !== null && Math.abs(soma - totalDeclarado) > 0.05) {
    return e.json(400, {
      ok: false,
      erro: 'soma nao confere',
      soma: soma,
      declarado: totalDeclarado,
      diferenca: Math.round((soma - totalDeclarado) * 100) / 100,
    })
  }

  var gravados = 0
  var duplicados = 0
  var falhas = []
  var porMes = {}

  for (var iF = 0; iF < compras.length; iF++) {
    var it = compras[iF]
    var mr = it.mes_ref || []
    if (!mr.length) {
      falhas.push({ i: iF, motivo: 'sem_mes_ref' })
      continue
    }
    var chave = chaveBase + '#' + iF
    var km = mr[0] + '-' + pad2(mr[1])
    porMes[km] = Math.round((porMes[km] || 0) * 100 + Number(it.valor || 0) * 100) / 100

    // já existe? (idempotência)
    var jaTem = false
    try {
      jaTem =
        $app.findRecordsByFilter(
          'lancamentos_user',
          'user_id = "' +
            uid.replace(/"/g, '\\"') +
            '" && chave_externa = "' +
            chave.replace(/"/g, '\\"') +
            '"',
          '',
          1,
          0,
        ).length > 0
    } catch (_) {
      jaTem = false
    }
    if (jaTem) {
      duplicados++
      continue
    }

    if (simular) {
      gravados++
      continue
    }

    var reg = new Record($app.findCollectionByNameOrId('lancamentos_user'))
    reg.set('user_id', uid)
    reg.set('data', String(mr[0]) + '-' + pad2(mr[1]) + '-01 12:00:00.000Z')
    reg.set('valor', Number(it.valor || 0))
    reg.set('tipo', Number(it.valor || 0) < 0 ? 'receita' : 'despesa')
    reg.set('descricao', String(it.descricao || 'Lançamento de fatura').slice(0, 140))
    reg.set('pago', it.projecao ? false : true)
    reg.set('chave_externa', chave)
    reg.set('fonte', String(body.fonte || 'fatura').slice(0, 40))
    var obs = String(body.observacao || 'Fatura importada')
    if (it.parcela_rotulo) obs += ' · parcela ' + it.parcela_rotulo
    if (it.projecao) obs += ' · projeção'
    reg.set('observacao', obs.slice(0, 300))
    if (cartao !== '') {
      try {
        reg.set('cartao_id', cartao)
      } catch (_) {}
    }
    try {
      $app.save(reg)
      gravados++
    } catch (errLote) {
      console.error(TAG + ' item ' + iF + ': ' + String(errLote))
      falhas.push({ i: iF, motivo: String(errLote).slice(0, 100) })
    }
  }

  return e.json(200, {
    ok: true,
    simular: simular,
    gravados: gravados,
    duplicados: duplicados,
    falhas: falhas,
    soma: soma,
    por_mes: porMes,
  })
})
