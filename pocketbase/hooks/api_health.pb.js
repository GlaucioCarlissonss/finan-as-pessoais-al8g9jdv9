/// GET /backend/v1/api/health — prova de vida das rotas de automação do 81359.
///
/// Pedido da DONA (09/12/2026): 200 + a versão, para provar que
/// `/backend/v1/api/*` voltou a existir e que o preview está no commit certo.
/// É SEPARADA do `/api/health` do PocketBase, que respondia 200 mesmo com todas
/// as rotas de automação mortas — por isso ele não servia de prova.
///
/// Autenticação: `x-api-key` = secret `API_N8N_KEY` (lido por nome; valor nunca
/// no código). Sem chave ou chave errada: 401. Secret ausente no servidor: 503.
/// Não existe caminho anônimo: a rota revela a versão do backend.
///
/// VERSÃO — dois defeitos medidos em 10/12/2026:
///   1. a primeira versão lia só `__hooks + '/../../package.json'`, que é o certo
///      no PocketBase local e NÃO existe no Skip (lá o pacote do front não é
///      copiado para junto do backend): devolvia "desconhecida";
///   2. e "desconhecida" não dizia NADA — escondia o problema em vez de medi-lo.
/// Agora: procura a versão numa lista de candidatos, devolve em `fonte_versao`
/// qual arquivo respondeu, e devolve `impressao_rotas` = soma de verificação do
/// código das próprias rotas. A impressão responde de verdade "o backend está
/// rodando o código que eu acabei de aplicar?" mesmo sem o package.json: ela
/// muda quando qualquer arquivo de rota muda, e é comparável entre builds.
///
/// `$os.readFile` devolve BYTES, não string — medido 09/12/2026: `String(bytes)`
/// devolve "123,34,110,...". A decodificação é feita byte a byte.
routerAdd('GET', '/backend/v1/api/health', (e) => {
  var ARQUIVOS_ROTAS = [
    'api_health.pb.js',
    'api_recorrentes_listar.pb.js',
    'api_recorrentes_criar.pb.js',
    'api_recorrentes_atualizar.pb.js',
    'api_recorrentes_excluir.pb.js',
  ]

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
  var lerBytes = function (caminho) {
    return $os.readFile(caminho)
  }
  var bytesParaTexto = function (bytes, limite) {
    var total = bytes.length < limite ? bytes.length : limite
    var pedacos = []
    var bloco = ''
    for (var i = 0; i < total; i++) {
      bloco += String.fromCharCode(bytes[i])
      if (bloco.length >= 512) {
        pedacos.push(bloco)
        bloco = ''
      }
    }
    pedacos.push(bloco)
    return pedacos.join('')
  }
  // FNV-1a de 32 bits, em hex. Não é criptografia: é impressão digital de
  // código, para comparar duas builds.
  var digital = function (bytes) {
    var h = 2166136261
    for (var i = 0; i < bytes.length; i++) {
      h = h ^ bytes[i]
      h = (h * 16777619) >>> 0
    }
    var hex = h.toString(16)
    while (hex.length < 8) hex = '0' + hex
    return hex
  }
  var buscarVersao = function () {
    var candidatos = [
      __hooks + '/../package.json',
      __hooks + '/../../package.json',
      __hooks + '/package.json',
      __hooks + '/../.skip.config.json',
      __hooks + '/../../.skip.config.json',
    ]
    var tentativas = []
    for (var i = 0; i < candidatos.length; i++) {
      var caminho = candidatos[i]
      var texto = ''
      try {
        texto = bytesParaTexto(lerBytes(caminho), 4000)
      } catch (err) {
        tentativas.push(caminho + ' -> ausente')
        continue
      }
      var achado = texto.match(/"version"\s*:\s*"([0-9][^"]*)"/)
      if (achado) return { versao: achado[1], fonte: caminho, tentativas: tentativas }
      var ref = texto.match(/"lastDevBuildRef"\s*:\s*"([^"]*)"/)
      if (ref) return { versao: 'ref:' + ref[1], fonte: caminho, tentativas: tentativas }
      tentativas.push(caminho + ' -> sem "version"')
    }
    return { versao: 'desconhecida', fonte: 'nenhuma', tentativas: tentativas }
  }
  // Impressão do código das rotas: muda quando qualquer rota muda.
  var impressaoRotas = function () {
    var acumulado = ''
    var arquivos = []
    for (var i = 0; i < ARQUIVOS_ROTAS.length; i++) {
      var nome = ARQUIVOS_ROTAS[i]
      try {
        var bytes = lerBytes(__hooks + '/' + nome)
        var d = digital(bytes)
        arquivos.push({ arquivo: nome, bytes: bytes.length, digital: d })
        acumulado += nome + ':' + d + ';'
      } catch (err) {
        arquivos.push({ arquivo: nome, erro: 'ausente' })
        acumulado += nome + ':ausente;'
      }
    }
    return { conjunto: acumulado, arquivos: arquivos }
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

  var v = buscarVersao()
  var r = impressaoRotas()
  return e.json(200, {
    ok: true,
    rota: '/backend/v1/api/health',
    versao: v.versao,
    fonte_versao: v.fonte,
    tentativas_versao: v.tentativas,
    impressao_rotas: r.conjunto,
    arquivos_rotas: r.arquivos,
    app: 'Financas Pessoais (81359)',
    agora: new Date().toISOString(),
    rotas: ['recorrentes'],
    autenticacao: 'x-api-key (API_N8N_KEY)',
  })
})
