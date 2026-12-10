/// GET /backend/v1/api/health — prova de vida das rotas de automação do 81359.
///
/// Pedido da DONA (09/12/2026): uma rota que devolva 200 e a versão, para provar
/// que `/backend/v1/api/*` voltou a existir. É SEPARADA do `/api/health` do
/// PocketBase, que respondia 200 mesmo com todas as rotas de automação mortas —
/// por isso ele não servia de prova.
///
/// Autenticação: a mesma das outras rotas, `x-api-key` = secret `API_N8N_KEY`
/// (lido por nome; valor nunca no código). Sem chave ou com chave errada: 401.
/// Secret ausente no servidor: 503 (falha fechada) — não se abre caminho anônimo
/// que revele a versão do backend.
///
/// Resposta 200:
///   { ok: true, rota, versao, app, agora, rotas: [...], autenticacao }
routerAdd('GET', '/backend/v1/api/health', (e) => {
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
  var lerVersao = function () {
    // A versão do app vem do package.json do projeto, lido a partir de __hooks
    // (…/pocketbase/hooks): o caminho absoluto vale no Skip e no PocketBase local.
    // $os.readFile devolve BYTES, não string — medido 09/12/2026: String(bytes)
    // devolve "123,34,110,...". A decodificação é byte a byte.
    var bruto = ''
    try {
      var bytes = $os.readFile(__hooks + '/../../package.json')
      var pedacos = []
      var bloco = ''
      for (var i = 0; i < bytes.length; i++) {
        bloco += String.fromCharCode(bytes[i])
        if (bloco.length >= 512) {
          pedacos.push(bloco)
          bloco = ''
        }
      }
      pedacos.push(bloco)
      bruto = pedacos.join('')
    } catch (_) {
      bruto = ''
    }
    var achado = bruto.match(/"version"\s*:\s*"([^"]+)"/)
    return achado ? achado[1] : 'desconhecida'
  }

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

  return e.json(200, {
    ok: true,
    rota: '/backend/v1/api/health',
    versao: lerVersao(),
    app: 'Financas Pessoais (81359)',
    agora: new Date().toISOString(),
    rotas: ['recorrentes'],
    autenticacao: 'x-api-key (API_N8N_KEY)',
  })
})
