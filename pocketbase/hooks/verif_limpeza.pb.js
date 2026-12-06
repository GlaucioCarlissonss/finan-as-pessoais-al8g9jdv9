/// Contagem de verificação da limpeza (temporária, read-only).
///
/// Criada só para PROVAR, com número lido do banco, que os lançamentos de teste
/// 'wa:VERIF-' foram apagados e que o dado real do dono continua lá. Protegida
/// pelo mesmo apikey do webhook. Remover junto com a limpeza.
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

  // Amostra dos registros de teste que ainda existirem (deve vir vazio).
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

  return e.json(200, {
    ok: true,
    total_lancamentos: contar(''),
    teste_sobrando: contar('chave_externa ~ "wa:VERIF-"'),
    entradas_teste_sobrando: entradasVerif,
    fonte_whatsapp: contar('fonte = "whatsapp"'),
    sobras: sobras,
  })
})
