// ingest.js — POST /backend/v1/ingest
// Entrada de lançamento vinda de automação externa (n8n, WhatsApp, script).
// Autenticação: header X-Ingest-Key contra o secret INGEST_KEY. Sem isso a
// rota não grava nada. Idempotente por (user_id, chave_externa).
//
// Nada aqui é declarado fora do callback: o handler roda em outro pool de VM.
// Este runtime NÃO aceita filtro parametrizado ({:x} com argumentos extras):
// por isso todo valor entra num literal com aspas escapadas por `aspas()`.
routerAdd('POST', '/backend/v1/ingest', (e) => {
  const esperado = $secrets.get('INGEST_KEY')
  if (!esperado || esperado.length < 16) {
    // Falha fechada: sem segredo configurado a rota não aceita nada.
    return e.json(503, {
      erro: 'Ingestão não configurada no backend (INGEST_KEY).',
      campo: 'INGEST_KEY',
    })
  }
  const recebida = e.request.header.get('X-Ingest-Key') || ''
  // Comparação por hash, não por ===: não vaza tamanho nem prefixo da chave.
  if (!recebida || $security.sha256(recebida) !== $security.sha256(esperado)) {
    return e.json(401, {
      erro: 'Chave de ingestão ausente ou inválida.',
      campo: 'X-Ingest-Key',
    })
  }

  const falha = (campo, msg) => e.json(400, { erro: msg, campo: campo })
  // Literal seguro para filtro do PocketBase: barra invertida e aspas.
  const aspas = (v) => '"' + String(v).replace(/\\/g, '\\\\').replace(/"/g, '\\"') + '"'

  const body = e.requestInfo().body || {}
  const txt = (v) => (v === undefined || v === null ? '' : String(v).trim())

  // ---- validação, campo a campo, na ordem em que o cliente deve corrigir ----
  const email = txt(body.user_email).toLowerCase()
  if (!email) return falha('user_email', 'Informe o e-mail do usuário dono do lançamento.')

  const chave = txt(body.chave_externa)
  if (!chave) {
    return falha(
      'chave_externa',
      'chave_externa é obrigatória: é o que impede o lançamento duplicado.',
    )
  }
  if (chave.length > 200) {
    return falha('chave_externa', 'chave_externa aceita no máximo 200 caracteres.')
  }

  const dataBruta = txt(body.data)
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dataBruta)) {
    return falha('data', 'data deve estar no formato YYYY-MM-DD.')
  }
  const ano = parseInt(dataBruta.slice(0, 4), 10)
  const mes = parseInt(dataBruta.slice(5, 7), 10)
  const dia = parseInt(dataBruta.slice(8, 10), 10)
  const conferencia = new Date(Date.UTC(ano, mes - 1, dia))
  if (
    conferencia.getUTCFullYear() !== ano ||
    conferencia.getUTCMonth() !== mes - 1 ||
    conferencia.getUTCDate() !== dia
  ) {
    return falha('data', 'data não existe no calendário (ex.: 2026-02-30).')
  }
  // Meio-dia UTC: meia-noite UTC recua um dia em fuso negativo ao ser exibida.
  const dataIso = dataBruta + ' 12:00:00.000Z'
  const competencia = dataBruta.slice(0, 7)

  const valorBruto = body.valor
  if (valorBruto === undefined || valorBruto === null || txt(valorBruto) === '') {
    return falha('valor', 'valor é obrigatório.')
  }
  const valor =
    typeof valorBruto === 'number' ? valorBruto : parseFloat(txt(valorBruto).replace(',', '.'))
  if (!isFinite(valor) || isNaN(valor)) {
    return falha('valor', 'valor deve ser um número (ex.: 123.45).')
  }
  if (valor === 0) return falha('valor', 'valor não pode ser zero.')

  const fluxo = txt(body.fluxo).toUpperCase()
  if (['R', 'E', 'D'].indexOf(fluxo) === -1) {
    return falha('fluxo', 'fluxo deve ser R (receita), E (entrada) ou D (despesa).')
  }

  let tipo = txt(body.tipo).toLowerCase()
  const tipoDoFluxo = fluxo === 'D' ? 'despesa' : 'receita'
  if (tipo === '') {
    tipo = tipoDoFluxo
  } else if (tipo !== 'receita' && tipo !== 'despesa') {
    return falha('tipo', 'tipo deve ser "receita" ou "despesa".')
  } else if (tipo !== tipoDoFluxo) {
    return falha('tipo', 'tipo "' + tipo + '" não combina com fluxo "' + fluxo + '".')
  }

  const descricao = txt(body.descricao)
  const cartao = txt(body.cartao)
  const estabelecimento = txt(body.estabelecimento)

  const fonteBruta = txt(body.fonte).toLowerCase() || 'externa'
  if (!/^[a-z0-9_-]{1,40}$/.test(fonteBruta)) {
    return falha(
      'fonte',
      'fonte aceita apenas letras, números, hífen e underline (ex.: whatsapp, n8n).',
    )
  }
  const origem = 'api:' + fonteBruta

  let pago = true
  if (body.pago !== undefined && body.pago !== null) {
    if (typeof body.pago !== 'boolean') return falha('pago', 'pago deve ser true ou false.')
    pago = body.pago
  }

  // Usuário dono do lançamento.
  let user = null
  try {
    user = $app.findAuthRecordByEmail('users', email)
  } catch (_) {
    return falha('user_email', 'Nenhum usuário com o e-mail ' + email + '.')
  }

  // Categoria por nome (opcional). Nome inexistente é erro, não silêncio:
  // gravar sem categoria esconderia um typo do cliente.
  let categoriaId = ''
  const categoriaNome = txt(body.categoria_nome)
  if (categoriaNome) {
    let cats = []
    try {
      cats = $app.findRecordsByFilter('categorias', 'nome = ' + aspas(categoriaNome), '', 1, 0)
    } catch (_) {
      cats = []
    }
    if (!cats || cats.length === 0) {
      return falha(
        'categoria_nome',
        'Categoria "' + categoriaNome + '" não existe. Use o nome exato.',
      )
    }
    categoriaId = cats[0].id
  }

  // Idempotência: mesma chave_externa do mesmo usuário = mesmo lançamento.
  // Busca por prefixo limpo e comparação EXATA em JS: a chave original manda.
  const jaExiste = () => {
    let achados = []
    try {
      achados = $app.findRecordsByFilter(
        'lancamentos',
        'user_id = ' + aspas(user.id) + ' && chave_externa = ' + aspas(chave),
        '',
        5,
        0,
      )
    } catch (_) {
      return null
    }
    for (let i = 0; i < achados.length; i++) {
      if (achados[i].getString('chave_externa') === chave) return achados[i]
    }
    return null
  }

  const existente = jaExiste()
  if (existente) {
    return e.json(200, {
      duplicado: true,
      id: existente.id,
      origem: existente.getString('origem'),
      chave_externa: chave,
    })
  }

  const registro = {
    user_email: email,
    user_id: user.id,
    data: dataBruta,
    competencia: competencia,
    valor: valor,
    tipo: tipo,
    fluxo: fluxo,
    descricao: descricao,
    cartao: cartao,
    estabelecimento: estabelecimento,
    categoria_nome: categoriaNome || null,
    origem: origem,
    pago: pago,
    chave_externa: chave,
  }

  // dry_run: valida tudo e diz o que gravaria, sem gravar.
  if (body.dry_run === true) {
    return e.json(200, { dry_run: true, duplicado: false, gravaria: registro })
  }

  const col = $app.findCollectionByNameOrId('lancamentos')
  const rec = new Record(col)
  rec.set('user_id', user.id)
  rec.set('data', dataIso)
  rec.set('competencia', competencia)
  rec.set('valor', valor)
  rec.set('tipo', tipo)
  rec.set('fluxo', fluxo)
  rec.set('descricao', descricao)
  rec.set('cartao', cartao)
  rec.set('estabelecimento', estabelecimento)
  rec.set('pago', pago)
  rec.set('origem', origem)
  rec.set('chave_externa', chave)
  rec.set('fonte', fonteBruta)
  if (categoriaId) rec.set('categoria', categoriaId)

  try {
    $app.save(rec)
  } catch (err) {
    // Corrida entre duas requisições com a mesma chave: o índice único barra a
    // segunda. Nesse caso a resposta certa é "duplicado", não erro.
    const deNovo = jaExiste()
    if (deNovo) {
      return e.json(200, {
        duplicado: true,
        id: deNovo.id,
        origem: deNovo.getString('origem'),
        chave_externa: chave,
      })
    }
    $app
      .logger()
      .error('falha ao gravar lançamento de ingestão', 'erro', String(err), 'fonte', origem)
    return e.json(400, { erro: 'Não foi possível gravar: ' + String(err), campo: 'lancamentos' })
  }

  $app
    .logger()
    .info('lançamento criado por ingestão', 'id', rec.id, 'fonte', origem, 'user', user.id)

  return e.json(201, {
    duplicado: false,
    id: rec.id,
    origem: origem,
    data: dataBruta,
    competencia: competencia,
    valor: valor,
  })
})
