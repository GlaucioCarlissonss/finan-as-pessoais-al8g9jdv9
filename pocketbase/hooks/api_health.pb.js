/// GET /backend/v1/api/health — prova de vida das rotas de automação do 81359.
/// (ver comentários no arquivo do projeto)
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
  var lerTexto = function (caminho, limite) {
    var bytes = $os.readFile(caminho)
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
  var buscarVersao = function () {
    var candidatos = [
      __hooks + '/../../package.json',
      __hooks + '/../package.json',
      __hooks + '/package.json',
      __hooks + '/../pb.js',
      __hooks + '/../../.skip.config.json',
      __hooks + '/../.skip.config.json',
    ]
    var tentativas = []
    for (var i = 0; i < candidatos.length; i++) {
      var caminho = candidatos[i]
      var texto = ''
      try {
        texto = lerTexto(caminho, 4000)
      } catch (err) {
        tentativas.push({ caminho: caminho, erro: String(err).slice(0, 60) })
        continue
      }
      var achado = texto.match(/"version"\s*:\s*"([0-9][^"]*)"/)
      if (achado) return { versao: achado[1], fonte: caminho, tentativas: tentativas }
      tentativas.push({ caminho: caminho, erro: 'sem "version" nos primeiros 4000 bytes' })
    }
    return { versao: 'desconhecida', fonte: 'nenhuma', tentativas: tentativas }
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
  return e.json(200, {
    ok: true,
    rota: '/backend/v1/api/health',
    versao: v.versao,
    fonte_versao: v.fonte,
    tentativas_versao: v.tentativas,
    app: 'Financas Pessoais (81359)',
    agora: new Date().toISOString(),
    rotas: ['recorrentes'],
    autenticacao: 'x-api-key (API_N8N_KEY)',
  })
})
