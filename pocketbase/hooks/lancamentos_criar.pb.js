/// Escrita na carteira compartilhada — POST /backend/v1/lancamentos/criar
///
/// ITEM 9 DA MATRIZ DE PERMISSÕES (09/12/2026). Estado medido antes desta rota:
///   - editor (convite ativo, papel = editor) criando em conta do escopo -> 400;
///   - fora do escopo -> 400 (esse já estava certo, mas por acidente: qualquer
///     escrita do convidado era barrada, então o negativo "passava" sem que a
///     regra soubesse a diferença).
///
/// A 0047 devolveu `lancamentos_user` para dono-apenas, e está certo: a regra de
/// coleção não consegue separar "convidado escreve no escopo" de "convidado não
/// escreve fora dele" (o join `@collection.compartilhamentos` não casa neste
/// backend — medido na 0046). Então a escrita do convidado sai da coleção e vem
/// para cá, exatamente como a leitura (`lancamentos_listar`).
///
/// CONTRATO
///   POST /backend/v1/lancamentos/criar           (sessão de usuário, requireAuth)
///   corpo: os campos do lançamento + `carteira` (id do dono; ausente = a minha)
///      { carteira?, data, data_consumo?, descricao, valor, tipo,
///        categoria_id?, conta_id?, cartao_id?, pago?, tags?, observacao?,
///        parcela_num?, parcela_total?, parcela_texto?, valor_total_compra?,
///        grupo_parcela?, chave_externa?, fonte? }
///   200 { ok: true, id, carteira: { dono_id, proprio, papel } }
///   400 campo inválido · 401 sem sessão · 403 sem convite / fora do escopo
///
/// REGRA DE ESCOPO (a MESMA função da leitura, linha por linha):
///   - tem cartão  -> precisa de `todos_cartoes` ou do cartão na lista;
///   - só conta    -> precisa de `todas_contas` ou da conta na lista;
///   - sem os dois -> só entra em convite de carteira inteira (as duas listas);
///   - período      -> `periodo_de`/`periodo_ate` têm de cobrir a data.
///   - papel        -> só `editor` e `administrador` escrevem; `visualizador`
///                     recebe 403 (nunca 400: não é erro de formulário).
///
/// O REGISTRO É GRAVADO COM `$app.save()`, que não passa pela regra de coleção —
/// é por isso que TODA validação de escopo tem de estar aqui dentro. Nada de
/// confiar no corpo para decidir `user_id`: ele vem do convite (ou é o próprio
/// usuário), nunca de um campo enviado pelo cliente.
///
/// A conta/cartão informados também são conferidos: precisam existir e ser da
/// carteira em que se está gravando. Sem isso, um convidado com `todas_contas`
/// poderia apontar `conta_id` para a conta de um terceiro.
routerAdd(
  'POST',
  '/backend/v1/lancamentos/criar',
  (e) => {
    var TAG = '[lanc:criar]'
    var uid = ''
    try {
      uid = e.auth ? String(e.auth.id) : ''
    } catch (_) {
      uid = ''
    }
    if (uid === '') return e.json(401, { ok: false, erro: 'sessao necessaria' })

    var aspas = function (v) {
      return String(v).replace(/\\/g, '\\\\').replace(/"/g, '\\"')
    }

    var body = {}
    try {
      var info = e.requestInfo()
      if (info && info.body && typeof info.body === 'object') body = info.body
    } catch (_) {
      body = {}
    }

    // ---- 1. Qual carteira ----
    var cartaParam = String(body.carteira || '').trim()
    var donoId = uid
    var compartilhamento = null
    var papel = 'dono'
    if (cartaParam !== '' && cartaParam !== uid) {
      var achados = []
      try {
        achados = $app.findRecordsByFilter(
          'compartilhamentos',
          'dono_id = "' +
            aspas(cartaParam) +
            '" && convidado_id = "' +
            aspas(uid) +
            '" && status = "ativo"',
          '',
          1,
          0,
        )
      } catch (err) {
        console.log(TAG + ' convite: ' + String(err))
        achados = []
      }
      if (!achados.length) {
        return e.json(403, { ok: false, erro: 'sem convite ativo para esta carteira' })
      }
      compartilhamento = achados[0]
      donoId = cartaParam
      papel = String(compartilhamento.getString('papel') || 'visualizador')
      if (papel !== 'editor' && papel !== 'administrador') {
        return e.json(403, { ok: false, erro: 'seu papel nesta carteira permite apenas leitura' })
      }
    }

    // ---- 2. Campos (validação de forma; nada é gravado antes) ----
    var texto = function (v, max) {
      return String(v === undefined || v === null ? '' : v)
        .trim()
        .slice(0, max)
    }
    var data = String(body.data || '').trim()
    if (!/^\d{4}-\d{2}-\d{2}/.test(data)) {
      return e.json(400, { ok: false, erro: 'data deve ser YYYY-MM-DD' })
    }
    var dia = data.slice(0, 10)

    var valorNum = typeof body.valor === 'number' ? body.valor : Number(body.valor)
    if (!isFinite(valorNum) || valorNum <= 0) {
      return e.json(400, { ok: false, erro: 'valor deve ser maior que zero' })
    }
    var tipo = String(body.tipo || '').trim()
    if (tipo !== 'receita' && tipo !== 'despesa') {
      return e.json(400, { ok: false, erro: 'tipo deve ser receita ou despesa' })
    }
    var contaId = texto(body.conta_id, 15)
    var cartaoId = texto(body.cartao_id, 15)
    if (contaId !== '' && cartaoId !== '') {
      return e.json(400, { ok: false, erro: 'escolha conta OU cartao, nao os dois' })
    }

    // ---- 3. Escopo (só quando é carteira alheia) ----
    var contem = function (lista, valor) {
      for (var i = 0; i < lista.length; i++) {
        if (String(lista[i]) === valor) return true
      }
      return false
    }
    var todasContas = true
    var todosCartoes = true
    var contas = []
    var cartoes = []
    var periodoDe = ''
    var periodoAte = ''
    if (compartilhamento) {
      todasContas = compartilhamento.getBool('todas_contas')
      todosCartoes = compartilhamento.getBool('todos_cartoes')
      try {
        contas = compartilhamento.getStringSlice('contas') || []
      } catch (_) {
        contas = []
      }
      try {
        cartoes = compartilhamento.getStringSlice('cartoes') || []
      } catch (_) {
        cartoes = []
      }
      periodoDe = String(compartilhamento.getString('periodo_de') || '')
      periodoAte = String(compartilhamento.getString('periodo_ate') || '')

      var noEscopo = false
      if (cartaoId !== '') noEscopo = todosCartoes || contem(cartoes, cartaoId)
      else if (contaId !== '') noEscopo = todasContas || contem(contas, contaId)
      else noEscopo = todasContas && todosCartoes
      if (!noEscopo) {
        return e.json(403, {
          ok: false,
          erro: 'conta ou cartao fora do escopo deste convite',
        })
      }
      if (periodoDe !== '' && dia < periodoDe) {
        return e.json(403, { ok: false, erro: 'data antes do inicio do periodo do convite' })
      }
      if (periodoAte !== '' && dia > periodoAte) {
        return e.json(403, { ok: false, erro: 'data depois do fim do periodo do convite' })
      }
    }

    // ---- 4. A conta/cartão tem de ser DESTA carteira ----
    var pertence = function (colecao, id) {
      if (id === '') return true
      var r = null
      try {
        r = $app.findRecordById(colecao, id)
      } catch (_) {
        return false
      }
      return String(r.getString('user_id') || '') === donoId
    }
    if (!pertence('contas', contaId)) {
      return e.json(400, { ok: false, erro: 'conta nao encontrada nesta carteira' })
    }
    if (!pertence('cartoes_fatura', cartaoId)) {
      return e.json(400, { ok: false, erro: 'cartao nao encontrado nesta carteira' })
    }
    var categoriaId = texto(body.categoria_id, 15)
    if (categoriaId !== '') {
      var cat = null
      try {
        cat = $app.findRecordById('categorias_user', categoriaId)
      } catch (_) {
        cat = null
      }
      if (!cat) return e.json(400, { ok: false, erro: 'categoria nao encontrada' })
    }

    // ---- 5. Grava ----
    var novo = new Record($app.findCollectionByNameOrId('lancamentos_user'))
    novo.set('user_id', donoId)
    novo.set('data', data)
    novo.set('valor', valorNum)
    novo.set('tipo', tipo)
    novo.set('descricao', texto(body.descricao, 140))
    if (contaId !== '') novo.set('conta_id', contaId)
    if (cartaoId !== '') novo.set('cartao_id', cartaoId)
    if (categoriaId !== '') novo.set('categoria_id', categoriaId)
    novo.set('pago', body.pago === true)
    novo.set('tags', texto(body.tags, 140))
    novo.set('observacao', texto(body.observacao, 300))
    if (body.data_consumo) {
      var dc = String(body.data_consumo).trim()
      if (/^\d{4}-\d{2}-\d{2}/.test(dc)) novo.set('data_consumo', dc)
    }
    var inteiro = function (v, max) {
      if (v === undefined || v === null || v === '') return 0
      var n = Math.floor(Number(v))
      if (!isFinite(n) || n < 1) return 0
      return n > max ? max : n
    }
    var pnum = inteiro(body.parcela_num, 360)
    var ptot = inteiro(body.parcela_total, 360)
    if (pnum > 0) novo.set('parcela_num', pnum)
    if (ptot > 0) novo.set('parcela_total', ptot)
    if (body.parcela_texto) novo.set('parcela_texto', texto(body.parcela_texto, 20))
    if (body.valor_total_compra !== undefined && body.valor_total_compra !== null) {
      var vtc = Number(body.valor_total_compra)
      if (isFinite(vtc) && vtc >= 0) novo.set('valor_total_compra', vtc)
    }
    if (body.grupo_parcela) novo.set('grupo_parcela', texto(body.grupo_parcela, 60))
    if (body.chave_externa) novo.set('chave_externa', texto(body.chave_externa, 200))
    novo.set('fonte', texto(body.fonte, 40) || (compartilhamento ? 'compartilhado' : 'app'))

    try {
      $app.save(novo)
    } catch (err) {
      // chave_externa repetida: a importação é idempotente e o chamador não deve
      // tratar como erro de permissão — devolve o id do que já existe.
      var msg = String(err)
      if (msg.indexOf('UNIQUE') >= 0 || msg.indexOf('unique') >= 0) {
        var existente = []
        try {
          existente = $app.findRecordsByFilter(
            'lancamentos_user',
            'user_id = "' +
              aspas(donoId) +
              '" && chave_externa = "' +
              aspas(novo.getString('chave_externa')) +
              '"',
            '',
            1,
            0,
          )
        } catch (_) {
          existente = []
        }
        if (existente.length) {
          return e.json(200, {
            ok: true,
            id: existente[0].id,
            ja_existia: true,
            carteira: {
              dono_id: donoId,
              proprio: compartilhamento === null,
              papel: papel,
            },
          })
        }
      }
      console.log(TAG + ' save: ' + msg)
      return e.json(400, { ok: false, erro: 'nao foi possivel gravar: ' + msg.slice(0, 160) })
    }

    return e.json(200, {
      ok: true,
      id: novo.id,
      carteira: {
        dono_id: donoId,
        proprio: compartilhamento === null,
        papel: papel,
      },
    })
  },
  $apis.requireAuth(),
)
