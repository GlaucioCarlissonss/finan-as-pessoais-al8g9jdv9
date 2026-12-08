/// GET /backend/v1/ajuda/estado — diagnóstico da base de ajuda (DONA, 08/12).
///
/// Por que existe: a coleção `ajuda_telas` tem listRule exigindo sessão, então
/// uma consulta sem login devolve lista vazia mesmo com a base cheia — não dá
/// para provar nada de fora. Esta rota lê pelo $app (superusuário) e conta
/// quantas perguntas existem por tela, com a versão em que foram escritas.
///
/// Autenticação de serviço (x-service-key / apikey), igual a cartoes/estado.
routerAdd('GET', '/backend/v1/ajuda/estado', (e) => {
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
  for (var i = 0; i < ['CARTOES_SERVICE_KEY', 'INGEST_KEY', 'FATURA_TOKEN'].length; i++) {
    var k = ['CARTOES_SERVICE_KEY', 'INGEST_KEY', 'FATURA_TOKEN'][i]
    var v = segredo(k)
    if (v !== '') candidatos.push(v)
  }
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
  for (var j = 0; j < candidatos.length; j++) {
    if (recebida !== '' && recebida === candidatos[j]) autorizado = true
  }
  if (!autorizado) {
    return e.json(401, { ok: false, erro: 'chave de servico invalida ou ausente' })
  }

  var lista = []
  try {
    lista = $app.findRecordsByFilter('ajuda_telas', '', 'ordem', 1000, 0)
  } catch (err) {
    return e.json(500, { ok: false, erro: 'leitura: ' + String(err) })
  }

  var porTela = {}
  var versoes = {}
  var ativos = 0
  for (var n = 0; n < lista.length; n++) {
    var t = String(lista[n].getString('tela') || '')
    porTela[t] = (porTela[t] || 0) + 1
    var vs = String(lista[n].getString('versao_sistema') || '')
    versoes[vs] = (versoes[vs] || 0) + 1
    if (lista[n].getBool('ativo')) ativos++
  }

  return e.json(200, {
    ok: true,
    total: lista.length,
    ativos: ativos,
    telas: porTela,
    versoes: versoes,
  })
})
