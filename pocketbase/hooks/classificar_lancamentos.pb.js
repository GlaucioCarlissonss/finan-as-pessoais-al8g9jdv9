/// POST /backend/v1/whatsapp/classificar — grava categoria em lote (DONA, 08/12).
///
/// Por que existe: os 574 lançamentos importados da fatura estavam TODOS sem
/// categoria — a importação grava a linha e deixa `categoria_id` vazio, e não
/// havia rota para preencher depois sem editar um por um na tela.
///
/// Corpo:
///   { "atualizacoes": [ {"id": "<lancamento>", "categoria_id": "<categoria>"} ] }
///
/// Regras, para não estragar dado:
///   - só toca lançamento de `fonte = "importacao"` (o que veio de fatura);
///   - só preenche `categoria_id` VAZIO — não sobrescreve categoria que o dono
///     já escolheu na tela;
///   - a categoria tem de existir e ser do mesmo usuário e do mesmo tipo.
///
/// Autenticação: `apikey` = EVOLUTION_WEBHOOK_KEY, igual à importação.
routerAdd('POST', '/backend/v1/whatsapp/classificar', (e) => {
  var env = function (n) {
    try {
      return $os.getenv(n) || ''
    } catch (_) {
      return ''
    }
  }
  var chave = env('EVOLUTION_WEBHOOK_KEY')
  var recebida = ''
  try {
    recebida = e.request.header.get('apikey') || ''
  } catch (_) {
    recebida = ''
  }
  if (!chave || recebida !== chave) {
    return e.json(401, { ok: false, erro: 'nao autorizado' })
  }

  var corpo = {}
  try {
    var info = e.requestInfo()
    corpo = (info && info.body) || {}
  } catch (_) {
    corpo = {}
  }
  var ups = corpo.atualizacoes || []
  if (!ups.length) return e.json(400, { ok: false, erro: 'atualizacoes vazio' })

  // cache de categorias válidas (id -> {user, tipo})
  var cats = {}
  try {
    var todos = $app.findRecordsByFilter('categorias_user', '', 'ordem', 2000, 0)
    for (var i = 0; i < todos.length; i++) {
      cats[todos[i].id] = {
        user: String(todos[i].getString('user_id') || ''),
        tipo: String(todos[i].getString('tipo') || ''),
      }
    }
  } catch (errC) {
    return e.json(500, { ok: false, erro: 'categorias: ' + String(errC) })
  }

  var gravados = 0
  var pulados = []
  var erros = []

  for (var k = 0; k < ups.length; k++) {
    var id = String(ups[k].id || '')
    var cid = String(ups[k].categoria_id || '')
    if (!id || !cid) {
      pulados.push({ id: id, motivo: 'id_ou_categoria_vazio' })
      continue
    }
    var cat = cats[cid]
    if (!cat) {
      pulados.push({ id: id, motivo: 'categoria_inexistente' })
      continue
    }
    var reg = null
    try {
      reg = $app.findRecordById('lancamentos_user', id)
    } catch (_) {
      pulados.push({ id: id, motivo: 'lancamento_inexistente' })
      continue
    }
    // só o que veio de fatura, e só se ainda não tem categoria
    if (String(reg.getString('fonte') || '') !== 'importacao') {
      pulados.push({ id: id, motivo: 'fonte_diferente' })
      continue
    }
    if (String(reg.getString('categoria_id') || '') !== '') {
      pulados.push({ id: id, motivo: 'ja_tinha_categoria' })
      continue
    }
    if (String(reg.getString('user_id') || '') !== cat.user) {
      pulados.push({ id: id, motivo: 'categoria_de_outro_usuario' })
      continue
    }
    if (cat.tipo !== String(reg.getString('tipo') || '')) {
      pulados.push({ id: id, motivo: 'tipo_diferente' })
      continue
    }
    try {
      reg.set('categoria_id', cid)
      $app.save(reg)
      gravados++
    } catch (errS) {
      if (erros.length < 10) erros.push({ id: id, erro: String(errS).slice(0, 120) })
    }
  }

  return e.json(200, {
    ok: true,
    recebidas: ups.length,
    gravados: gravados,
    pulados: pulados.length,
    motivos: pulados.slice(0, 10),
    erros: erros,
  })
})
