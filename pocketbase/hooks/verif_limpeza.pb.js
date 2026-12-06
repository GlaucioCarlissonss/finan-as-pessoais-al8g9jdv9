/// Contagem de verificação (temporária, read-only) — protegida pelo apikey.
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
    return e.json(401, { ok: false, erro: 'nao autorizado' })
  }
  var contar = function (filtro) {
    try {
      return $app.findRecordsByFilter('lancamentos_user', filtro, '', 5000, 0).length
    } catch (_) {
      return -1
    }
  }
  // Tudo que cheira a teste: MARCA, PROVA, VERIF, DIAG, FIMAFIM, teste.
  var suspeitos = []
  try {
    var fs = [
      'descricao ~ "MARCA-"',
      'descricao ~ "PROVA"',
      'chave_externa ~ "wa:MARCA"',
      'chave_externa ~ "wa:DIAG"',
      'descricao ~ "teste"',
      'descricao ~ "Teste"',
    ]
    for (var i = 0; i < fs.length; i++) {
      var rs = $app.findRecordsByFilter('lancamentos_user', fs[i], '-created', 30, 0)
      for (var j = 0; j < rs.length; j++) {
        var aviso = {
          chave: rs[j].getString('chave_externa'),
          desc: rs[j].getString('descricao'),
          valor: rs[j].getFloat('valor'),
          fonte: rs[j].getString('fonte'),
          data: rs[j].getString('data'),
          created: rs[j].getString('created'),
        }
        var jaTem = false
        for (var k2 = 0; k2 < suspeitos.length; k2++) {
          if (suspeitos[k2].chave === aviso.chave && suspeitos[k2].created === aviso.created)
            jaTem = true
        }
        if (!jaTem) suspeitos.push(aviso)
      }
    }
  } catch (err) {
    console.log('[contagem] ' + err)
  }
  // Últimos criados, para eu ver o que entrou hoje.
  var recentes = []
  try {
    var ult = $app.findRecordsByFilter('lancamentos_user', '', '-created', 12, 0)
    for (var u = 0; u < ult.length; u++) {
      recentes.push({
        chave: ult[u].getString('chave_externa'),
        desc: ult[u].getString('descricao'),
        valor: ult[u].getFloat('valor'),
        fonte: ult[u].getString('fonte'),
        created: ult[u].getString('created'),
      })
    }
  } catch (_) {}
  return e.json(200, {
    ok: true,
    total_lancamentos: contar(''),
    fonte_whatsapp: contar('fonte = "whatsapp"'),
    suspeitos: suspeitos,
    recentes: recentes,
  })
})
