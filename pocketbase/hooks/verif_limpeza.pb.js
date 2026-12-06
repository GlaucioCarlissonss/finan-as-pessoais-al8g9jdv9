/// Contagem + amostra dos lançamentos vindos do WhatsApp (temporária, read-only).
///
/// Existe para PROVAR, com número lido do banco, que (a) os lançamentos de teste
/// 'wa:VERIF-' foram apagados e (b) os lançamentos com fonte="whatsapp" que
/// sobraram são dado real do dono, não resíduo de teste.
/// Protegida pelo mesmo apikey do webhook. Remover junto com a limpeza.
routerAdd('GET', '/backend/v1/whatsapp/contagem-limpeza', (e) => {
  var chave = ''
  try {
    chave = $os.getenv('EVOLUTION_WEBHOOK_KEY') || ''
  } catch (_) {
    chave = ''
  }
  var recebida = ''
  try {
    recebida = e.request.header.get('apikey') || ''
  } catch (_) {
    recebida = ''
  }
  if (!chave || recebida !== chave) {
    return e.json(401, { ok: false, erro: 'não autorizado' })
  }
  var contar = function (filtro) {
    try {
      return $app.findRecordsByFilter('lancamentos_user', filtro, '', 5000, 0).length
    } catch (_) {
      return -1
    }
  }
  var entradasVerif = -1
  try {
    entradasVerif = $app.findRecordsByFilter(
      'entradas_whatsapp',
      'evolution_id ~ "VERIF-"',
      '',
      500,
      0,
    ).length
  } catch (_) {}

  var sobras = []
  try {
    var ts = $app.findRecordsByFilter(
      'lancamentos_user',
      'chave_externa ~ "wa:VERIF-"',
      '-created',
      20,
      0,
    )
    for (var i = 0; i < ts.length; i++) {
      sobras.push({
        id: ts[i].id,
        chave: ts[i].getString('chave_externa'),
        valor: ts[i].getFloat('valor'),
      })
    }
  } catch (_) {}

  // Os registros com fonte="whatsapp": quero ver origem e texto para saber se
  // são reais ou resíduo meu.
  var whats = []
  try {
    var ws = $app.findRecordsByFilter('lancamentos_user', 'fonte = "whatsapp"', '-created', 20, 0)
    for (var j = 0; j < ws.length; j++) {
      whats.push({
        id: ws[j].id,
        chave: ws[j].getString('chave_externa'),
        valor: ws[j].getFloat('valor'),
        tipo: ws[j].getString('tipo'),
        descricao: ws[j].getString('descricao'),
        obs: ws[j].getString('observacao'),
        created: ws[j].getString('created'),
      })
    }
  } catch (_) {}

  return e.json(200, {
    ok: true,
    total_lancamentos: contar(''),
    teste_sobrando: contar('chave_externa ~ "wa:VERIF-"'),
    entradas_teste_sobrando: entradasVerif,
    fonte_whatsapp: contar('fonte = "whatsapp"'),
    sobras: sobras,
    whatsapp: whats,
  })
})
