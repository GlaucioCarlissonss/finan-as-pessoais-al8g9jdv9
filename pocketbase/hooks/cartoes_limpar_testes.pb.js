/// POST /backend/v1/cartoes/limpar-testes — limpeza dos MEUS testes (DONA).
///
/// Apaga SÓ cartões cujo `nome` começa com "Cartao Teste" (sem acento, o nome
/// que usei nos testes de 08/12) ou cujo `final` seja um dos que eu inventei
/// (7777). NUNCA toca em cartão cujo nome comece com "Cartão " (os do dono).
///
/// Recusa apagar cartão que tenha lançamento apontando para ele.
///
/// Mesma autenticação da rota garantir: secret de serviço, x-service-key.
/// Falha fechada: nenhum secret -> 503; chave errada -> 401.
routerAdd('POST', '/backend/v1/cartoes/limpar-testes', (e) => {
  var TAG = '[cartoes-limpar]'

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

  var simular = true
  try {
    var info = e.requestInfo()
    if (info && info.body && info.body.simular === false) simular = false
  } catch (_) {}

  var todos = []
  try {
    todos = $app.findRecordsByFilter('cartoes_fatura', '', 'created', 2000, 0)
  } catch (err) {
    return e.json(500, { ok: false, erro: 'falha ao listar: ' + String(err) })
  }

  var FINAIS_TESTE = ['7777']
  var apagados = []
  var preservados = []
  var vistos = []

  for (var i = 0; i < todos.length; i++) {
    var c = todos[i]
    var nome = String(c.getString('nome') || '')
    var fin = String(c.getString('final') || '').replace(/\D/g, '')
    var ehTeste = /^cartao\s+teste/i.test(nome) || FINAIS_TESTE.indexOf(fin) >= 0
    if (!ehTeste) continue
    vistos.push({ id: c.id, nome: nome, final: fin })

    // nunca apagar se tem lancamento
    var usados = 0
    try {
      usados = $app.findRecordsByFilter(
        'lancamentos_user',
        'cartao_id = "' + c.id.replace(/"/g, '\\"') + '"',
        '',
        1,
        0,
      ).length
    } catch (_) {
      usados = 1 // na duvida, nao apaga
    }
    if (usados > 0) {
      preservados.push({ id: c.id, nome: nome, motivo: 'tem_lancamento' })
      continue
    }
    if (simular) {
      apagados.push({ id: c.id, nome: nome, final: fin, simulado: true })
      continue
    }
    try {
      $app.delete(c)
      apagados.push({ id: c.id, nome: nome, final: fin })
    } catch (err) {
      console.log(TAG + ' falhou ' + c.id + ': ' + String(err))
      preservados.push({ id: c.id, nome: nome, motivo: 'erro_delete' })
    }
  }

  return e.json(200, {
    ok: true,
    simular: simular,
    encontrados: vistos.length,
    apagados: apagados,
    preservados: preservados,
  })
})
