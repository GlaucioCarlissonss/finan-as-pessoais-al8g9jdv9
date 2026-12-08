/// POST /backend/v1/cartoes/garantir — pedido do dono (08/12/2026).
///
/// O fluxo de fatura dele roda em `whatsapp_financeiro.pb.js`: quando chega a
/// fatura de um cartão que ainda não está cadastrado, o cartão tem de nascer
/// sozinho, em vez de o lançamento ficar sem cartão.
///
/// Corpo:
///   { "user_id": "<id>", "nome": "Nubank", "titular": "Beatriz Sabino de Souza",
///     "final": "8988", "limite_total": 6900, "dia_fechamento": 2,
///     "dia_vencimento": 9, "cor": "#820ad1" }
/// Resposta 200:
///   { "ok": true, "cartao_id": "<id>", "criado": true|false,
///     "casou_por": "final"|"nome"|null, "preenchidos": [...] }
///
/// AUTENTICAÇÃO — secret de serviço, nunca sessão de usuário.
/// Header `x-service-key` (aceita também `apikey`, o nome que a Evolution já usa).
/// Valores aceitos, nesta ordem: secret CARTOES_SERVICE_KEY (se configurado),
/// FATURA_TOKEN (token do leitor de fatura do 81359), INGEST_KEY, API_N8N_KEY —
/// todos lidos por NOME do secret; nenhum valor escrito aqui.
/// Nenhum configurado -> 503 (falha fechada). Chave errada -> 401.
///
/// REGRA DO DONO, literal: mesmo user_id + mesmo `final` = ATUALIZA o que falta
/// e devolve o id, NUNCA duplica. Sem final, casa por nome normalizado.
/// "Atualiza o que falta" = só preenche campo vazio/zero; não sobrescreve o que
/// o dono digitou à mão.
/// Nome igual com final DIFERENTE é outro cartão físico do mesmo produto: cria
/// um novo (devolver erro ali deixaria a fatura sem cartão). O índice único
/// (user_id, nome, final) impede repetir o mesmo par.
///
/// JSVM: callbacks rodam em pool separado e não enxergam funções de topo —
/// por isso todo auxiliar é declarado DENTRO do callback.
routerAdd('POST', '/backend/v1/cartoes/garantir', (e) => {
  var TAG = '[cartoes-garantir]'

  var aspas = function (v) {
    return String(v).replace(/\\/g, '\\\\').replace(/"/g, '\\"')
  }
  var semAcento = function (v) {
    var t = String(v || '').toLowerCase()
    t = t.replace(/[\u00e1\u00e0\u00e2\u00e3\u00e4]/g, 'a')
    t = t.replace(/[\u00e9\u00e8\u00ea\u00eb]/g, 'e')
    t = t.replace(/[\u00ed\u00ec\u00ee\u00ef]/g, 'i')
    t = t.replace(/[\u00f3\u00f2\u00f4\u00f5\u00f6]/g, 'o')
    t = t.replace(/[\u00fa\u00f9\u00fb\u00fc]/g, 'u')
    t = t.replace(/\u00e7/g, 'c')
    return t
  }
  var norm = function (v) {
    var t = semAcento(v)
    t = t.replace(/^cart[a\u00e3]o\s+/, '')
    t = t.replace(/\s+/g, ' ')
    return t.trim()
  }
  var digitos = function (v) {
    return String(v || '').replace(/\D/g, '')
  }
  var numero = function (v) {
    if (v === undefined || v === null || v === '') return null
    var n = typeof v === 'number' ? v : Number(String(v).replace(',', '.'))
    if (isNaN(n)) return null
    return n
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

  // ---------- autenticação ----------
  var candidatos = []
  var proprio = segredo('CARTOES_SERVICE_KEY')
  if (proprio !== '') candidatos.push(proprio)
  var ing = segredo('INGEST_KEY')
  if (ing !== '') candidatos.push(ing)
  var n8n = segredo('API_N8N_KEY')
  if (n8n !== '') candidatos.push(n8n)
  // Pedido da DONA (08/12): o hook da fatura dela chama esta rota com o
  // FATURA_TOKEN que ela já grava. Lido por NOME, valor nunca no código.
  var fatura = segredo('FATURA_TOKEN')
  if (fatura !== '') candidatos.push(fatura)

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

  // ---------- corpo ----------
  var body = {}
  try {
    var info = e.requestInfo()
    if (info && info.body && typeof info.body === 'object') body = info.body
  } catch (_) {
    body = {}
  }

  var uid = String(body.user_id || '').trim()
  var nome = String(body.nome || '')
    .trim()
    .slice(0, 60)
  if (!uid) return e.json(400, { ok: false, erro: 'user_id obrigatorio' })
  if (!nome) return e.json(400, { ok: false, erro: 'nome obrigatorio' })

  var usuario = null
  try {
    usuario = $app.findRecordById('users', uid)
  } catch (_) {
    usuario = null
  }
  if (!usuario) return e.json(404, { ok: false, erro: 'usuario nao encontrado: ' + uid })

  var titular = String(body.titular || '')
    .trim()
    .slice(0, 60)
  var finalTexto = String(body.final || '')
    .trim()
    .slice(0, 20)
  var finalDig = digitos(finalTexto)
  var limite = numero(body.limite_total)
  var fech = numero(body.dia_fechamento)
  var venc = numero(body.dia_vencimento)
  if (fech !== null && (fech < 1 || fech > 28)) {
    return e.json(400, { ok: false, erro: 'dia_fechamento deve ser entre 1 e 28' })
  }
  if (venc !== null && (venc < 1 || venc > 28)) {
    return e.json(400, { ok: false, erro: 'dia_vencimento deve ser entre 1 e 28' })
  }
  if (limite !== null && limite < 0) {
    return e.json(400, { ok: false, erro: 'limite_total nao pode ser negativo' })
  }

  var lista = []
  try {
    lista = $app.findRecordsByFilter(
      'cartoes_fatura',
      'user_id = "' + aspas(uid) + '"',
      'created',
      500,
      0,
    )
  } catch (err) {
    console.error(TAG + ' listar: ' + String(err))
    return e.json(500, { ok: false, erro: 'falha ao ler cartoes_fatura' })
  }

  // ---------- 1) casa por FINAL (regra do dono) ----------
  var encontrado = null
  var casouPor = ''
  if (finalDig !== '') {
    for (var i = 0; i < lista.length; i++) {
      var fCartao = digitos(lista[i].getString('final'))
      if (fCartao === '') continue
      // "1095/6514" casa com 6514 e com 1095: qualquer final presente
      if (
        digitos(lista[i].getString('final')).indexOf(finalDig) >= 0 ||
        finalDig.indexOf(fCartao) >= 0
      ) {
        encontrado = lista[i]
        casouPor = 'final'
        break
      }
    }
  }

  // ---------- 2) casa por NOME quando o cartão achado está sem final ----------
  if (!encontrado) {
    for (var j = 0; j < lista.length; j++) {
      var c = lista[j]
      if (norm(c.getString('nome')) !== norm(nome)) continue
      var fc = digitos(c.getString('final'))
      if (fc === '') {
        encontrado = c
        casouPor = 'nome'
        break
      }
    }
  }

  // ---------- 3) atualiza só o que falta ----------
  var preenchidos = []
  if (encontrado) {
    var mudou = false
    if (finalTexto !== '' && digitos(encontrado.getString('final')) === '') {
      encontrado.set('final', finalTexto)
      preenchidos.push('final')
      mudou = true
    }
    if (titular !== '' && String(encontrado.getString('titular') || '').trim() === '') {
      encontrado.set('titular', titular)
      preenchidos.push('titular')
      mudou = true
    }
    if (limite !== null && limite > 0 && Number(encontrado.getFloat('limite_total') || 0) <= 0) {
      encontrado.set('limite_total', limite)
      preenchidos.push('limite_total')
      mudou = true
    }
    if (fech !== null && Number(encontrado.getFloat('dia_fechamento') || 0) <= 0) {
      encontrado.set('dia_fechamento', fech)
      preenchidos.push('dia_fechamento')
      mudou = true
    }
    if (venc !== null && Number(encontrado.getFloat('dia_vencimento') || 0) <= 0) {
      encontrado.set('dia_vencimento', venc)
      preenchidos.push('dia_vencimento')
      mudou = true
    }
    var corBody = String(body.cor || '')
      .trim()
      .slice(0, 20)
    if (
      /^#[0-9a-fA-F]{3,8}$/.test(corBody) &&
      String(encontrado.getString('cor') || '').trim() === ''
    ) {
      encontrado.set('cor', corBody)
      preenchidos.push('cor')
      mudou = true
    }
    if (mudou) {
      try {
        $app.save(encontrado)
      } catch (err) {
        console.error(TAG + ' save: ' + String(err))
        return e.json(500, { ok: false, erro: 'falha ao gravar cartao: ' + String(err) })
      }
    }
    return e.json(200, {
      ok: true,
      cartao_id: encontrado.id,
      criado: false,
      casou_por: casouPor,
      preenchidos: preenchidos,
    })
  }

  // ---------- 4) cria ----------
  var novo = new Record($app.findCollectionByNameOrId('cartoes_fatura'))
  novo.set('user_id', uid)
  novo.set('nome', nome)
  if (titular !== '') novo.set('titular', titular)
  if (finalTexto !== '') novo.set('final', finalTexto)
  if (limite !== null && limite > 0) novo.set('limite_total', limite)
  if (fech !== null) novo.set('dia_fechamento', fech)
  if (venc !== null) novo.set('dia_vencimento', venc)
  var corNova = String(body.cor || '')
    .trim()
    .slice(0, 20)
  if (/^#[0-9a-fA-F]{3,8}$/.test(corNova)) novo.set('cor', corNova)

  try {
    $app.save(novo)
  } catch (err) {
    // corrida: outra chamada criou o mesmo par (nome+final) entre a leitura e
    // o save. Devolve o que existe, com 200 — o chamador só quer o id.
    console.error(TAG + ' criar: ' + String(err))
    var escolhido = null
    for (var m = 0; m < lista.length; m++) {
      if (norm(lista[m].getString('nome')) !== norm(nome)) continue
      if (finalDig !== '' && digitos(lista[m].getString('final')) !== finalDig) continue
      escolhido = lista[m]
      break
    }
    if (escolhido) {
      return e.json(200, {
        ok: true,
        cartao_id: escolhido.id,
        criado: false,
        casou_por: finalDig !== '' ? 'final' : 'nome',
        preenchidos: [],
      })
    }
    return e.json(500, { ok: false, erro: 'falha ao criar cartao: ' + String(err) })
  }

  return e.json(200, {
    ok: true,
    cartao_id: novo.id,
    criado: true,
    casou_por: null,
    preenchidos: ['nome', 'titular', 'final', 'limite_total', 'dia_fechamento', 'dia_vencimento'],
  })
})
