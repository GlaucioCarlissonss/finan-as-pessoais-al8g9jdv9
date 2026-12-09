/// Leitura da carteira compartilhada — GET /backend/v1/lancamentos/listar
///
/// O item C do compartilhamento (08/12/2026) ficou pela metade: a regra de
/// coleção não libera a leitura. Medido na 0046 (regra MÍNIMA, sem escopo):
/// convidado com convite ativo continuava recebendo 0 lançamentos, embora a
/// MESMA expressão `@collection.compartilhamentos.*` funcione como bloqueio.
/// Conclusão já registrada: liberar leitura aqui não se faz por regra de
/// coleção — tem de ser filtro no servidor.
///
/// Esta rota é esse filtro. A regra da coleção segue dono-apenas (0047): o
/// convidado NÃO lê `lancamentos_user` pela API direta, nem por curl. Quem tem
/// convite ativo lê por aqui — e só o que o convite cobre:
///
///   - dono da carteira = `dono_id` do convite;
///   - convite `status = ativo` e `convidado_id = @request.auth.id`;
///   - escopo por conta: `todas_contas` ou a conta em `contas`;
///   - escopo por cartão: `todos_cartoes` ou o cartão em `cartoes`;
///   - escopo por período: `periodo_de` / `periodo_ate` (vazios = sem limite).
///
/// Regra de escopo, por linha (é a mesma para qualquer combinação de escopo):
///   - tem cartão  -> precisa de `todos_cartoes` ou do cartão na lista;
///   - só conta    -> precisa de `todas_contas` ou da conta na lista;
///   - sem os dois -> só entra em convite de carteira inteira (as duas listas).
///
/// Sem convite, a rota devolve 403 — recusa explícita, nunca lista vazia.
/// Lista vazia seria indistinguível de "não tem lançamento" e é exatamente o
/// que escondeu o defeito até aqui.
routerAdd(
  'GET',
  '/backend/v1/lancamentos/listar',
  (e) => {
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
    var doisDig = function (n) {
      return n < 10 ? '0' + n : String(n)
    }
    var query = {}
    try {
      var info = e.requestInfo()
      query = (info && info.query) || {}
    } catch (_) {
      query = {}
    }
    var cartaParam = String(query.carteira || '').trim()
    var mesParam = String(query.mes || '').trim()

    // ---- 1. Qual carteira e com que convite ----
    var donoId = uid
    var compartilhamento = null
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
        achados = []
      }
      if (!achados.length) {
        return e.json(403, { ok: false, erro: 'sem convite ativo para esta carteira' })
      }
      compartilhamento = achados[0]
      donoId = cartaParam
    }

    // ---- 2. Escopo ----
    var todasContas = true
    var todosCartoes = true
    var contas = []
    var cartoes = []
    var periodoDe = ''
    var periodoAte = ''
    var papel = 'dono'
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
      papel = String(compartilhamento.getString('papel') || 'visualizador')
    }

    var contem = function (lista, valor) {
      for (var i = 0; i < lista.length; i++) {
        if (String(lista[i]) === valor) return true
      }
      return false
    }

    // ---- 3. Filtro (deixa o banco fazer o grosso; o escopo é conferido por
    //         linha logo abaixo, com a mesma função que a escrita usará) ----
    var filtro = 'user_id = "' + aspas(donoId) + '"'
    if (mesParam !== '') {
      var m = mesParam.match(/^(\d{4})-(\d{2})$/)
      if (!m) return e.json(400, { ok: false, erro: 'mes deve ser YYYY-MM' })
      var ano = Number(m[1])
      var mes = Number(m[2])
      var proxAno = mes === 12 ? ano + 1 : ano
      var proxMes = mes === 12 ? 1 : mes + 1
      filtro += ' && data >= "' + m[1] + '-' + m[2] + '-01 00:00:00.000Z"'
      filtro += ' && data < "' + proxAno + '-' + doisDig(proxMes) + '-01 00:00:00.000Z"'
    }
    if (periodoDe !== '') filtro += ' && data >= "' + aspas(periodoDe) + '"'
    if (periodoAte !== '') filtro += ' && data <= "' + aspas(periodoAte) + '"'

    var noEscopo = function (conta, cartao) {
      if (!compartilhamento) return true
      if (cartao !== '') return todosCartoes || contem(cartoes, cartao)
      if (conta !== '') return todasContas || contem(contas, conta)
      return todasContas && todosCartoes
    }

    var lista = []
    try {
      lista = $app.findRecordsByFilter('lancamentos_user', filtro, '-data,-created', 2000, 0)
    } catch (err) {
      console.error('[lanc:listar] ' + String(err))
      return e.json(500, { ok: false, erro: 'falha ao ler lancamentos' })
    }

    var itens = []
    for (var k = 0; k < lista.length; k++) {
      var r = lista[k]
      var conta = String(r.getString('conta_id') || '')
      var cartao = String(r.getString('cartao_id') || '')
      if (!noEscopo(conta, cartao)) continue
      itens.push({
        id: r.id,
        user_id: String(r.getString('user_id') || ''),
        data: r.getString('data'),
        data_consumo: r.getString('data_consumo'),
        descricao: r.getString('descricao'),
        valor: r.getFloat('valor'),
        tipo: r.getString('tipo'),
        categoria_id: String(r.getString('categoria_id') || ''),
        conta_id: conta,
        cartao_id: cartao,
        pago: r.getBool('pago'),
        tags: r.getString('tags'),
        observacao: r.getString('observacao'),
        parcela_num: r.getInt('parcela_num'),
        parcela_total: r.getInt('parcela_total'),
        parcela_texto: r.getString('parcela_texto'),
        valor_total_compra: r.getFloat('valor_total_compra'),
        grupo_parcela: r.getString('grupo_parcela'),
        anexo: r.getString('anexo'),
        anexo_url: r.getString('anexo_url'),
        fonte: r.getString('fonte'),
        chave_externa: r.getString('chave_externa'),
      })
    }

    return e.json(200, {
      ok: true,
      carteira: {
        dono_id: donoId,
        proprio: compartilhamento === null,
        papel: papel,
        pode_escrever: compartilhamento === null || papel === 'editor' || papel === 'administrador',
      },
      escopo: {
        todas_contas: todasContas,
        todos_cartoes: todosCartoes,
        contas: contas,
        cartoes: cartoes,
        periodo_de: periodoDe,
        periodo_ate: periodoAte,
      },
      total: itens.length,
      itens: itens,
    })
  },
  $apis.requireAuth(),
)
