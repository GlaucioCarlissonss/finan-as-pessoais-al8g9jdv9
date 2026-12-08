/// POST /backend/v1/whatsapp/apagar-importados — refaz a importação (DONA, 08/12).
///
/// Ordem do dono: "reanálise tudo e ajuste todas conforme as informações que já
/// tem" — as faturas foram importadas ANTES de a coleção ter os campos de
/// parcela, então os 643 lançamentos ficaram sem `parcela_num`,
/// `parcela_total` e `valor_total_compra`. Para regravar é preciso remover o que
/// existe com a sua marca (fonte = "importacao"), e só isso.
///
/// NUNCA apaga:
///   - lançamento de origem whatsapp ou de qualquer outra fonte;
///   - lançamento de outro usuário.
/// Simula por padrão; só age com {"aplicar": true}.
routerAdd('POST', '/backend/v1/whatsapp/apagar-importados', (e) => {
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
  var K = segredo('EVOLUTION_WEBHOOK_KEY')
  var recebida = ''
  try {
    recebida = e.request.header.get('apikey') || ''
  } catch (_) {
    recebida = ''
  }
  if (!K || recebida !== K) {
    return e.json(401, { ok: false, erro: 'nao autorizado' })
  }

  var body = {}
  try {
    var info = e.requestInfo()
    if (info && info.body) body = info.body
  } catch (_) {}
  var aplicar = body.aplicar === true
  var uid = String(body.user_id || '').trim()

  var filtro = 'fonte = "importacao"'
  if (uid) filtro += ' && user_id = "' + uid.replace(/"/g, '\\"') + '"'

  var lista = []
  try {
    lista = $app.findRecordsByFilter('lancamentos_user', filtro, 'created', 5000, 0)
  } catch (err) {
    return e.json(500, { ok: false, erro: 'leitura: ' + String(err) })
  }

  var apagados = 0
  var erros = []
  for (var i = 0; i < lista.length; i++) {
    if (!aplicar) continue
    try {
      $app.delete(lista[i])
      apagados += 1
    } catch (err) {
      if (erros.length < 5) erros.push(String(err).slice(0, 120))
    }
  }

  return e.json(200, {
    ok: true,
    aplicar: aplicar,
    encontrados: lista.length,
    apagados: apagados,
    erros: erros,
  })
})
