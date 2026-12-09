/// Exclusão em lote de lançamentos — POST /backend/v1/lancamentos/apagar
///
/// PEDIDO (DONA, 09/12/2026): a tela apaga um por um e não existe rota para
/// lote. A tentativa pela coleção devolve 401 (a regra de `lancamentos_user` é
/// dono-apenas desde a 0047) e por apikey devolvia 404 porque a rota não
/// existia. Esta rota fecha isso.
///
/// CONTRATO
///   POST /backend/v1/lancamentos/apagar
///   corpo:
///     { "ids": ["...", "..."],           obrigatório, 1..500, sem repetição
///       "aplicar": false,                padrão false = SIMULA e devolve o plano
///       "user_id": "<id>",               só com chave de serviço; com sessão,
///                                        outro valor que não o próprio = 403
///       "cartao_id": "<id>",             filtro de confirmação opcional
///       "fonte": "fatura_nubank_2026_12" filtro de confirmação opcional }
///   200 { ok, aplicar, recebidos, validados, apagados,
///         recusados: [{ id, motivo }],
///         sobraram_cartao: n,        (quando cartao_id no corpo)
///         resumo_dez: {...} }
///   400 corpo inválido · 401 sem sessão/chave · 403 carteira alheia
///
/// AUTENTICAÇÃO — dois caminhos, nenhum deles anônimo:
///   1. Sessão de usuário (Bearer <token> no Authorization): o token é
///      verificado por `findAuthRecordByToken` e o alvo é SEMPRE o dono dele.
///      Não existe corpo que diga "apague do outro" por esta via — pedir
///      outro user_id com sessão é 403.
///   2. Chave de serviço, nos mesmos secrets das rotas irmãs, lidos POR NOME:
///      CARTOES_SERVICE_KEY, FATURA_TOKEN, INGEST_KEY, API_N8N_KEY,
///      EVOLUTION_WEBHOOK_KEY. Aí sim o `user_id` do corpo manda — é o que
///      permite operar a conta do dono sem a senha dele. Chave ausente em
///      todos -> 503 (falha fechada); chave errada -> 401.
///
/// REGRAS QUE NÃO TÊM EXCEÇÃO (cada id é conferido um a um; um id reprovado é
/// RECUSADO e os outros seguem — nunca se apaga em bloco confiando no lote):
///   a) o registro tem de existir;
///   b) `user_id` tem de ser o alvo (sessão = o próprio; serviço = o do corpo);
///   c) `fonte = "importacao"` NUNCA é apagada, nem se o id vier na lista —
///      é a trava que protege as faturas lidas (574 registros em 09/12).
///      UMA exceção, pedida e confirmada pelo dono em 09/12/2026: a carteira
///      `83suw5nno8lzc8a` (ajuste.0412@financas.app) é cópia da fatura de
///      dezembro dele, importada em duplicidade. Só para esse `user_id`, com
///      `permitir_importacao: true` no corpo, a importação pode ser apagada.
///      Qualquer outra conta continua recusando — a lista é literal no código,
///      não vem do corpo, então não há como afrouxar a trava por requisição.
///   d) se o corpo trouxer `cartao_id`, o registro tem de ter esse cartão;
///   e) se o corpo trouxer `fonte`, o registro tem de ter essa fonte exata.
///
/// `aplicar` é false por padrão — igual a `whatsapp/apagar-importados`. Quem
/// chama vê primeiro o que casaria, depois manda `{"aplicar": true}`.
///
/// O resumo de dez/2026 sai na MESMA resposta, calculado com a regra de
/// `src/lib/ajustes.ts` (renda = receita sem cartão e sem rótulo de crédito;
/// devolução = receita com cartão ou com "[Estorno]/[Desconto]"; despesa =
/// despesa), nos dois critérios ('todos' e 'pagos') e com os previstos. Sem
/// isso a prova da limpeza dependeria de outra chamada e de outra conta.
///
/// JSVM: callbacks rodam em pool separado e não enxergam função de topo —
/// todo auxiliar é declarado DENTRO do callback (mesma lição do cartoes_garantir).
routerAdd('POST', '/backend/v1/lancamentos/apagar', (e) => {
  var TAG = '[lanc:apagar]'
  var COL = 'lancamentos_user'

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

  // ---------- corpo ----------
  var body = {}
  try {
    var info = e.requestInfo()
    if (info && info.body && typeof info.body === 'object') body = info.body
  } catch (_) {
    body = {}
  }

  // ---------- quem está chamando ----------
  // Sem $apis.requireAuth() na assinatura (a rota aceita DOIS caminhos), o
  // `e.auth` NÃO é preenchido: o middleware que carrega a sessão não roda.
  // Então o token é lido à mão quando vem no Authorization — e
  // `findAuthRecordByToken` verifica a assinatura, devolvendo só token válido.
  var uidSessao = ''
  try {
    uidSessao = e.auth ? String(e.auth.id) : ''
  } catch (_) {
    uidSessao = ''
  }
  if (uidSessao === '') {
    var cabo = ''
    try {
      cabo = e.request.header.get('Authorization') || ''
    } catch (_) {
      cabo = ''
    }
    if (cabo.indexOf('Bearer ') === 0) {
      try {
        var donoDoToken = $app.findAuthRecordByToken(cabo.slice(7).trim())
        // Só serve se o id for de fato um registro de `users`: existe uma única
        // coleção de autenticação hoje, mas conferir custa uma leitura e evita
        // aceitar token de outra origem. `.collection()` não é exposto no JSVM.
        var confere = $app.findRecordById('users', String(donoDoToken.id))
        if (confere) uidSessao = String(confere.id)
      } catch (_) {
        uidSessao = ''
      }
    }
  }

  var alvo = ''
  var via = ''
  if (uidSessao !== '') {
    via = 'sessao'
    alvo = uidSessao
    // sessão não escolhe o dono: pedir outro user_id é tentativa de apagar de
    // terceiro e a resposta é explícita, não um "ignorado em silêncio".
    var pedidoSessao = String(body.user_id || '').trim()
    if (pedidoSessao !== '' && pedidoSessao !== uidSessao) {
      return e.json(403, { ok: false, erro: 'sessao so apaga a propria carteira' })
    }
  } else {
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
    var candidatos = []
    var nomes = [
      'CARTOES_SERVICE_KEY',
      'FATURA_TOKEN',
      'INGEST_KEY',
      'API_N8N_KEY',
      'EVOLUTION_WEBHOOK_KEY',
    ]
    for (var i = 0; i < nomes.length; i++) {
      var s = segredo(nomes[i])
      if (s !== '') candidatos.push(s)
    }
    if (candidatos.length === 0) {
      return e.json(503, { ok: false, erro: 'nenhum secret de servico configurado' })
    }
    var autorizado = false
    for (var j = 0; j < candidatos.length; j++) {
      if (recebida !== '' && recebida === candidatos[j]) autorizado = true
    }
    if (!autorizado)
      return e.json(401, { ok: false, erro: 'sessao ou chave de servico necessaria' })
    via = 'servico'
    alvo = String(body.user_id || '').trim()
    if (alvo === '') {
      return e.json(400, {
        ok: false,
        erro: 'user_id obrigatorio quando a chamada e por chave de servico',
      })
    }
  }

  var usuario = null
  try {
    usuario = $app.findRecordById('users', alvo)
  } catch (_) {
    usuario = null
  }
  if (!usuario) return e.json(404, { ok: false, erro: 'usuario nao encontrado: ' + alvo })

  // ---------- lista de ids ----------
  var brutos = body.ids
  if (typeof brutos === 'string') brutos = [brutos]
  if (!brutos || typeof brutos.length !== 'number') {
    return e.json(400, { ok: false, erro: 'ids deve ser uma lista' })
  }
  if (brutos.length === 0) {
    return e.json(400, { ok: false, erro: 'lista de ids vazia' })
  }
  if (brutos.length > 500) {
    return e.json(400, { ok: false, erro: 'no maximo 500 ids por chamada' })
  }
  var ids = []
  var vistos = {}
  var invalidos = []
  for (var k = 0; k < brutos.length; k++) {
    var id = String(brutos[k] === undefined || brutos[k] === null ? '' : brutos[k]).trim()
    if (!/^[a-z0-9]{15}$/.test(id)) {
      invalidos.push(String(brutos[k]))
      continue
    }
    if (vistos[id]) continue
    vistos[id] = true
    ids.push(id)
  }
  if (invalidos.length) {
    return e.json(400, { ok: false, erro: 'id invalido: ' + invalidos.slice(0, 5).join(', ') })
  }

  var aplicar = body.aplicar === true
  var filtroCartao = String(body.cartao_id || '').trim()
  var filtroFonte = String(body.fonte || '').trim()

  // Exceção única e nominal (ver o contrato acima): só esta carteira, e só
  // quando a chamada pede explicitamente. A lista fica no código — o corpo
  // não escolhe conta nem afrouxa a regra.
  var CONTAS_IMPORTACAO_LIBERADA = ['83suw5nno8lzc8a']
  var podeImportacao = false
  if (body.permitir_importacao === true) {
    for (var q = 0; q < CONTAS_IMPORTACAO_LIBERADA.length; q++) {
      if (CONTAS_IMPORTACAO_LIBERADA[q] === alvo) podeImportacao = true
    }
  }

  // ---------- conferência, um a um ----------
  var recusados = []
  var aprovados = []
  for (var n = 0; n < ids.length; n++) {
    var atual = ids[n]
    var r = null
    try {
      r = $app.findRecordById(COL, atual)
    } catch (_) {
      r = null
    }
    if (!r) {
      recusados.push({ id: atual, motivo: 'nao_encontrado' })
      continue
    }
    var donoDoRegistro = String(r.getString('user_id') || '')
    if (donoDoRegistro !== alvo) {
      recusados.push({ id: atual, motivo: 'de_outro_usuario', user_id: donoDoRegistro })
      continue
    }
    var fonteDoRegistro = String(r.getString('fonte') || '')
    if (fonteDoRegistro === 'importacao' && !podeImportacao) {
      recusados.push({ id: atual, motivo: 'fonte_importacao_protegida' })
      continue
    }
    if (filtroCartao !== '' && String(r.getString('cartao_id') || '') !== filtroCartao) {
      recusados.push({
        id: atual,
        motivo: 'cartao_diferente',
        cartao_id: String(r.getString('cartao_id') || ''),
      })
      continue
    }
    if (filtroFonte !== '' && fonteDoRegistro !== filtroFonte) {
      recusados.push({ id: atual, motivo: 'fonte_diferente', fonte: fonteDoRegistro })
      continue
    }
    aprovados.push(r)
  }

  // ---------- apaga ----------
  var apagados = 0
  var falhas = []
  for (var m = 0; m < aprovados.length; m++) {
    if (!aplicar) continue
    try {
      $app.delete(aprovados[m])
      apagados += 1
    } catch (err) {
      console.log(TAG + ' delete ' + aprovados[m].id + ': ' + String(err))
      falhas.push({ id: aprovados[m].id, motivo: String(err).slice(0, 140) })
    }
  }

  // ---------- conferência posterior (só quando o filtro de cartão veio) ----------
  var sobraram = null
  if (filtroCartao !== '') {
    try {
      sobraram = $app.findRecordsByFilter(
        COL,
        'user_id = "' + aspas(alvo) + '" && cartao_id = "' + aspas(filtroCartao) + '"',
        'created',
        500,
        0,
      ).length
    } catch (err) {
      console.log(TAG + ' sobraram: ' + String(err))
      sobraram = -1
    }
  }

  // ---------- resumo de dez/2026, com a regra de src/lib/ajustes.ts ----------
  var ROTULO_CREDITO = /^\s*\[?\s*(estorno|desconto)\b/i
  var resumoDez = null
  try {
    var doMes = $app.findRecordsByFilter(
      COL,
      'user_id = "' +
        aspas(alvo) +
        '" && data >= "2026-12-01 00:00:00.000Z" && data < "2027-01-01 00:00:00.000Z"',
      'data',
      5000,
      0,
    )
    var todos = { renda: 0, devolucoes: 0, despesas: 0, resultado: 0, quantidade: 0 }
    var pagos = { renda: 0, devolucoes: 0, despesas: 0, resultado: 0, quantidade: 0 }
    var previstos = { renda: 0, devolucoes: 0, despesas: 0, efeito: 0, quantidade: 0 }
    var somar = function (acc, tipo, devolucao, valor) {
      acc.quantidade += 1
      if (tipo === 'despesa') acc.despesas += valor
      else if (devolucao) acc.devolucoes += valor
      else acc.renda += valor
    }
    for (var p = 0; p < doMes.length; p++) {
      var reg = doMes[p]
      var valor = Number(reg.getFloat('valor') || 0)
      var tipo = String(reg.getString('tipo') || '')
      var temCartao = String(reg.getString('cartao_id') || '') !== ''
      var texto = String(reg.getString('descricao') || '')
      var ehDevolucao = tipo === 'receita' && (temCartao || ROTULO_CREDITO.test(texto))
      somar(todos, tipo, ehDevolucao, valor)
      if (reg.getBool('pago')) {
        somar(pagos, tipo, ehDevolucao, valor)
      } else {
        somar(previstos, tipo, ehDevolucao, valor)
      }
    }
    var fechar = function (acc) {
      acc.renda = Math.round(acc.renda * 100) / 100
      acc.devolucoes = Math.round(acc.devolucoes * 100) / 100
      acc.despesas = Math.round(acc.despesas * 100) / 100
      // Devolução NÃO entra no resultado (regra do dono, 09/12/2026): renda − despesas.
      acc.resultado = Math.round((acc.renda - acc.despesas) * 100) / 100
      return acc
    }
    previstos.efeito = Math.round((previstos.renda - previstos.despesas) * 100) / 100
    resumoDez = {
      todos: fechar(todos),
      pagos: fechar(pagos),
      previstos: previstos,
    }
  } catch (err) {
    console.log(TAG + ' resumo: ' + String(err))
    resumoDez = { erro: String(err).slice(0, 160) }
  }

  return e.json(200, {
    ok: true,
    via: via,
    aplicar: aplicar,
    permitir_importacao: podeImportacao,
    user_id: alvo,
    recebidos: brutos.length,
    unicos: ids.length,
    validados: aprovados.length,
    apagados: apagados,
    falhas: falhas,
    recusados: recusados,
    sobraram_cartao: sobraram,
    resumo_dez: resumoDez,
  })
})
