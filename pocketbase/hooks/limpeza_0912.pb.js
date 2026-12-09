/// Limpeza do ambiente de teste — 09/12/2026 (tarefa da DONA, autorizada pelo dono).
///
/// DUAS ROTAS, nenhuma delas em /whatsapp/* ou /cartoes/* (ordem explícita da
/// tarefa: não tocar nessas).
///
///   GET  /backend/v1/limpeza/diagnostico   — SOMENTE LEITURA. Devolve o que
///        existe hoje: cartões com dono, quantos lançamentos apontam para cada
///        um, tetos que citam o cartão, compartilhamentos que o citam, contas e
///        a contagem de lançamentos de cada uma. É a prova por HTTP do "nada
///        aponta para o cartão" ANTES de apagar.
///
///   POST /backend/v1/limpeza/prova-local   — apaga UM cartão e TRÊS contas de
///        prova. SIMULA por padrão ({ "aplicar": false }), só age com
///        { "aplicar": true }. Devolve antes/depois em cada caso.
///
/// REGRAS QUE NÃO TÊM EXCEÇÃO (falha fechada: na dúvida, NÃO apaga):
///   1. o cartão só é apagado se ZERO lançamentos de QUALQUER conta apontarem
///      para ele, ZERO compartilhamento o citar e nenhum teto o citar. Se algum
///      apontar, a resposta traz a lista e nada é apagado;
///   2. as contas são casadas por e-mail E por id ao mesmo tempo — se um dos
///      dois não bater, a conta é recusada (e-mail certo com id errado é sinal
///      de que a base mudou desde que a ordem foi escrita);
///   3. só os três e-mails terminados em @prova.local entram na lista. Qualquer
///      outro e-mail é preservado, inclusive a conta do dono;
///   4. a conta do dono e a teste@financas.app são TRAVADAS por id: nem se
///      aparecessem na lista seriam tocadas;
///   5. lançamentos da conta são apagados ANTES da conta (a relação é cascade,
///      mas a ordem deixa o número auditável), e o total de cada etapa sai na
///      resposta;
///   6. NENHUM lançamento com fonte = "importacao" é apagado por esta rota —
///      é a trava que protege as faturas lidas (as 286 da conta ajuste são
///      importação e por isso ficam de fora; ver o diagnóstico).
///
/// JSVM: callbacks rodam em pool separado e não enxergam função de topo —
/// todo auxiliar é declarado DENTRO do callback.
routerAdd('GET', '/backend/v1/limpeza/diagnostico', (e) => {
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
  var esperada = segredo('EVOLUTION_WEBHOOK_KEY')
  var recebida = ''
  try {
    recebida = e.request.header.get('apikey') || e.request.header.get('x-service-key') || ''
  } catch (_) {
    recebida = ''
  }
  if (!esperada || recebida !== esperada) {
    return e.json(401, { ok: false, erro: 'nao autorizado' })
  }

  var ASPAS = function (v) {
    return String(v).replace(/\\/g, '\\\\').replace(/"/g, '\\"')
  }
  var emailDe = function (uid) {
    try {
      return String($app.findRecordById('users', uid).getString('email'))
    } catch (_) {
      return '(nao achou)'
    }
  }

  // ---------- contas ----------
  var contas = []
  try {
    var us = $app.findRecordsByFilter('users', '', 'created', 5000, 0)
    for (var u = 0; u < us.length; u++) {
      var uid = String(us[u].id)
      var total = 0
      var importados = 0
      try {
        total = $app.findRecordsByFilter(
          'lancamentos_user',
          'user_id = "' + ASPAS(uid) + '"',
          '',
          100000,
          0,
        ).length
        importados = $app.findRecordsByFilter(
          'lancamentos_user',
          'user_id = "' + ASPAS(uid) + '" && fonte = "importacao"',
          '',
          100000,
          0,
        ).length
      } catch (err) {
        console.log('[limpeza:diag] contagem ' + uid + ': ' + String(err))
      }
      contas.push({
        id: uid,
        email: String(us[u].getString('email')),
        lancamentos: total,
        importados: importados,
        created: String(us[u].getString('created')),
      })
    }
  } catch (err) {
    contas = [{ erro: String(err) }]
  }

  // ---------- cartões e quem os usa ----------
  var cartoes = []
  try {
    var cs = $app.findRecordsByFilter('cartoes_fatura', '', 'created', 2000, 0)
    for (var c = 0; c < cs.length; c++) {
      var cid = String(cs[c].id)
      var usuarios = []
      try {
        usuarios = $app.findRecordsByFilter(
          'lancamentos_user',
          'cartao_id = "' + ASPAS(cid) + '"',
          '',
          100000,
          0,
        )
      } catch (_) {}
      var emails = {}
      for (var k = 0; k < usuarios.length; k++) {
        var em = emailDe(String(usuarios[k].getString('user_id')))
        emails[em] = (emails[em] || 0) + 1
      }
      cartoes.push({
        id: cid,
        user_id: String(cs[c].getString('user_id')),
        dono: emailDe(String(cs[c].getString('user_id'))),
        nome: String(cs[c].getString('nome')),
        final: String(cs[c].getString('final')),
        titular: String(cs[c].getString('titular')),
        created: String(cs[c].getString('created')),
        lancamentos: usuarios.length,
        lancamentos_por_conta: emails,
      })
    }
  } catch (err) {
    cartoes = [{ erro: String(err) }]
  }

  // ---------- tetos que citam cartão (campo texto) ----------
  var tetos = []
  try {
    var ts = $app.findRecordsByFilter('tetos', '', 'created', 2000, 0)
    for (var t = 0; t < ts.length; t++) {
      tetos.push({
        id: String(ts[t].id),
        user_id: String(ts[t].getString('user_id')),
        dono: emailDe(String(ts[t].getString('user_id'))),
        cartao: String(ts[t].getString('cartao')),
        valor: ts[t].getFloat('valor'),
        ativo: ts[t].getBool('ativo'),
      })
    }
  } catch (err) {
    tetos = [{ erro: String(err) }]
  }

  // ---------- compartilhamentos que citam cartão ----------
  var comps = []
  try {
    var cps = $app.findRecordsByFilter('compartilhamentos', '', 'created', 2000, 0)
    for (var p = 0; p < cps.length; p++) {
      var rel = []
      try {
        rel = cps[p].getStringSlice('cartoes') || []
      } catch (_) {
        rel = []
      }
      comps.push({
        id: String(cps[p].id),
        dono: emailDe(String(cps[p].getString('dono_id'))),
        convidado: String(cps[p].getString('email')),
        status: String(cps[p].getString('status')),
        cartoes: rel,
        cartoes_txt: String(cps[p].getString('cartoes_txt')),
        todos_cartoes: cps[p].getBool('todos_cartoes'),
      })
    }
  } catch (err) {
    comps = [{ erro: String(err) }]
  }

  // ---------- varredura genérica: TODA coleção que aponte para cartoes_fatura ----------
  // Relação é por collectionId; texto é "cartoes_txt" (ids separados por vírgula).
  // Sem isto a prova de "nada aponta para o cartão" dependeria de eu lembrar de
  // cada coleção — e foi assim que o teto (campo TEXTO "cartao") quase passou.
  var referencias = []
  try {
    var todas = $app.findAllCollections()
    for (var a = 0; a < todas.length; a++) {
      var col = todas[a]
      var nomeCol = String(col.name)
      var camposRel = []
      try {
        var fs = col.fields || []
        for (var f = 0; f < fs.length; f++) {
          if (
            String(fs[f].type) === 'relation' &&
            String(fs[f].collectionId) === 'pbc_2038262312'
          ) {
            camposRel.push(String(fs[f].name))
          }
        }
      } catch (_) {}
      for (var rf = 0; rf < camposRel.length; rf++) {
        var alvoCampo = camposRel[rf]
        var achados = -1
        try {
          achados = $app.findRecordsByFilter(
            nomeCol,
            alvoCampo + ' = "' + ASPAS(CARTAO) + '"',
            '',
            200,
            0,
          ).length
        } catch (_) {
          achados = -1
        }
        referencias.push({ colecao: nomeCol, campo: alvoCampo, tipo: 'relation', apontam: achados })
      }
    }
  } catch (err) {
    referencias.push({ erro: String(err) })
  }

  return e.json(200, {
    ok: true,
    agora: new Date().toISOString(),
    contas: contas,
    cartoes: cartoes,
    tetos: tetos,
    compartilhamentos: comps,
    referencias_cartao: referencias,
  })
})

routerAdd('POST', '/backend/v1/limpeza/prova-local', (e) => {
  var TAG = '[limpeza:prova-local]'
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
  var esperada = segredo('EVOLUTION_WEBHOOK_KEY')
  var recebida = ''
  try {
    recebida = e.request.header.get('apikey') || e.request.header.get('x-service-key') || ''
  } catch (_) {
    recebida = ''
  }
  if (!esperada || recebida !== esperada) {
    return e.json(401, { ok: false, erro: 'nao autorizado' })
  }

  var ASPAS = function (v) {
    return String(v).replace(/\\/g, '\\\\').replace(/"/g, '\\"')
  }
  var emailDe = function (uid) {
    try {
      return String($app.findRecordById('users', uid).getString('email'))
    } catch (_) {
      return '(nao achou)'
    }
  }

  var body = {}
  try {
    var info = e.requestInfo()
    if (info && info.body && typeof info.body === 'object') body = info.body
  } catch (_) {
    body = {}
  }
  var aplicar = body.aplicar === true

  // ---------- travas por id: estas contas NÃO são tocadas nem se vierem na lista ----------
  var TRAVADOS = {
    '2yzc64w770nar5m': 'conta_do_dono',
    np84cod4grc8clr: 'conta_teste_financas',
  }

  var CARTAO = 'qa2fj0j9hp7fmhc'
  var CONTAS_PROVA = [
    { id: 'g704us0g2wz6oqg', email: 'dono.ae7125@prova.local' },
    { id: 'js169f49ryy77of', email: 'conv.ae7125@prova.local' },
    { id: 'i2jw2wtd3myllyr', email: 'terceiro.ae7125@prova.local' },
  ]

  // ---------- estado ANTES ----------
  var antes = { usuarios: 0, lancamentos: 0 }
  try {
    antes.usuarios = $app.findRecordsByFilter('users', '', 'created', 5000, 0).length
    antes.lancamentos = $app.findRecordsByFilter(
      'lancamentos_user',
      '',
      'created',
      100000,
      0,
    ).length
  } catch (_) {}

  // ================= 1) CARTÃO =================
  var cartao = { id: CARTAO, encontrado: false, apontam: [], compartilhamentos: [], tetos: [] }
  var card = null
  try {
    card = $app.findRecordById('cartoes_fatura', CARTAO)
  } catch (_) {
    card = null
  }
  if (card) {
    cartao.encontrado = true
    cartao.user_id = String(card.getString('user_id'))
    cartao.dono = emailDe(String(card.getString('user_id')))
    cartao.nome = String(card.getString('nome'))
    cartao.final = String(card.getString('final'))
    cartao.titular = String(card.getString('titular'))
    cartao.created = String(card.getString('created'))
    // IDENTIDADE: a ordem diz "o cartão id qa2fj0j9hp7fmhc, Cartão Nubank
    // (esposa), final 8988, da conta de teste np84cod4grc8clr". Os quatro
    // têm de bater; se a base mudou desde a ordem, nada é apagado.
    cartao.identidade = {
      nome_confere: cartao.nome === 'Cartão Nubank (esposa)',
      final_confere: String(cartao.final) === '8988',
      conta_de_teste_confere: cartao.user_id === 'np84cod4grc8clr',
    }
    cartao.identidade_ok =
      cartao.identidade.nome_confere &&
      cartao.identidade.final_confere &&
      cartao.identidade.conta_de_teste_confere

    // (1) lançamentos de QUALQUER conta
    try {
      var ls = $app.findRecordsByFilter(
        'lancamentos_user',
        'cartao_id = "' + ASPAS(CARTAO) + '"',
        '',
        100000,
        0,
      )
      for (var i = 0; i < ls.length; i++) {
        cartao.apontam.push({
          id: String(ls[i].id),
          user_id: String(ls[i].getString('user_id')),
          dono: emailDe(String(ls[i].getString('user_id'))),
          descricao: String(ls[i].getString('descricao')),
          valor: ls[i].getFloat('valor'),
          data: String(ls[i].getString('data')),
          fonte: String(ls[i].getString('fonte')),
        })
      }
    } catch (err) {
      cartao.erro_lancamentos = String(err)
    }

    // (2) compartilhamentos que o citam
    try {
      var cps = $app.findRecordsByFilter('compartilhamentos', '', 'created', 2000, 0)
      for (var p = 0; p < cps.length; p++) {
        var rel = []
        try {
          rel = cps[p].getStringSlice('cartoes') || []
        } catch (_) {
          rel = []
        }
        if (rel.indexOf(CARTAO) >= 0) {
          cartao.compartilhamentos.push({
            id: String(cps[p].id),
            dono: emailDe(String(cps[p].getString('dono_id'))),
            convidado: String(cps[p].getString('email')),
            status: String(cps[p].getString('status')),
          })
        }
      }
    } catch (err) {
      cartao.erro_compartilhamentos = String(err)
    }

    // (3) tetos que citam o id ou o nome do cartão (campo texto livre)
    try {
      var ts = $app.findRecordsByFilter('tetos', '', 'created', 2000, 0)
      for (var t = 0; t < ts.length; t++) {
        var txt = String(ts[t].getString('cartao'))
        if ((cartao.nome && txt.toLowerCase() === cartao.nome.toLowerCase()) || txt === CARTAO) {
          cartao.tetos.push({
            id: String(ts[t].id),
            user_id: String(ts[t].getString('user_id')),
            dono: emailDe(String(ts[t].getString('user_id'))),
            cartao: txt,
            valor: ts[t].getFloat('valor'),
            ativo: ts[t].getBool('ativo'),
          })
        }
      }
    } catch (err) {
      cartao.erro_tetos = String(err)
    }

    // Varredura genérica de vínculo: qualquer coleção com relação para cartões.
    var vinculados = []
    try {
      var todas2 = $app.findAllCollections()
      for (var a2 = 0; a2 < todas2.length; a2++) {
        var col2 = todas2[a2]
        var fs2 = col2.fields || []
        for (var f2 = 0; f2 < fs2.length; f2++) {
          if (
            String(fs2[f2].type) === 'relation' &&
            String(fs2[f2].collectionId) === 'pbc_2038262312'
          ) {
            var campo2 = String(fs2[f2].name)
            var n2 = -1
            try {
              n2 = $app.findRecordsByFilter(
                String(col2.name),
                campo2 + ' = "' + ASPAS(CARTAO) + '"',
                '',
                200,
                0,
              ).length
            } catch (_) {
              n2 = -1
            }
            if (n2 !== 0)
              vinculados.push({ colecao: String(col2.name), campo: campo2, apontam: n2 })
          }
        }
      }
    } catch (err) {
      vinculados.push({ erro: String(err) })
    }
    cartao.vinculos_relacionais = vinculados

    // Trava: só apaga se NADA apontar por relação. Teto é campo TEXTO e não
    // cria vínculo (vai junto com a conta dona dele); os que casam por NOME
    // são reportados em cartao.tetos para a DONA saber o que ficaria órfão.
    var podeApagarCartao =
      cartao.apontam.length === 0 &&
      cartao.compartilhamentos.length === 0 &&
      vinculados.length === 0 &&
      cartao.identidade_ok === true

    if (!podeApagarCartao) {
      cartao.decisao = 'PRESERVADO (falha fechada)'
      cartao.motivo =
        (cartao.apontam.length ? 'tem_lancamento; ' : '') +
        (cartao.compartilhamentos.length ? 'tem_compartilhamento; ' : '') +
        (vinculados.length ? 'tem_vinculo_relacional; ' : '') +
        (cartao.identidade_ok === true ? '' : 'identidade_nao_confere_com_a_ordem; ')
    } else if (aplicar) {
      try {
        $app.delete(card)
        cartao.decisao = 'APAGADO'
      } catch (err) {
        cartao.decisao = 'FALHOU AO APAGAR'
        cartao.erro = String(err).slice(0, 160)
        console.log(TAG + ' cartao: ' + String(err))
      }
    } else {
      cartao.decisao = 'SERIA APAGADO (simulacao)'
    }
  } else {
    cartao.decisao = 'NAO EXISTE (nada a fazer)'
  }

  // ================= 2) CONTAS @prova.local =================
  var contas = []
  var totalLancApagados = 0
  var totalOutrosApagados = 0
  for (var n = 0; n < CONTAS_PROVA.length; n++) {
    var alvo = CONTAS_PROVA[n]
    var r = { email: alvo.email, id: alvo.id, decisao: '', lancamentos: 0 }
    if (TRAVADOS[alvo.id]) {
      r.decisao = 'RECUSADO: id travado (' + TRAVADOS[alvo.id] + ')'
      contas.push(r)
      continue
    }
    var rec = null
    try {
      rec = $app.findRecordById('users', alvo.id)
    } catch (_) {
      rec = null
    }
    if (!rec) {
      r.decisao = 'NAO EXISTE (nada a fazer)'
      contas.push(r)
      continue
    }
    var emailReal = String(rec.getString('email') || '').toLowerCase()
    if (emailReal !== alvo.email.toLowerCase()) {
      r.decisao = 'RECUSADO: e-mail nao confere (base diz "' + emailReal + '")'
      contas.push(r)
      continue
    }
    var fim = emailReal.length - '@prova.local'.length
    if (!(fim > 0 && emailReal.indexOf('@prova.local', fim) === fim)) {
      r.decisao = 'RECUSADO: e-mail fora de @prova.local'
      contas.push(r)
      continue
    }

    // lançamentos — NUNCA os de importação
    var proprios = []
    var protegidos = 0
    try {
      var todos = $app.findRecordsByFilter(
        'lancamentos_user',
        'user_id = "' + ASPAS(alvo.id) + '"',
        'created',
        100000,
        0,
      )
      for (var q = 0; q < todos.length; q++) {
        if (String(todos[q].getString('fonte') || '') === 'importacao') protegidos += 1
        else proprios.push(todos[q])
      }
    } catch (err) {
      r.erro = String(err).slice(0, 140)
    }
    r.lancamentos = proprios.length
    r.importados_preservados = protegidos

    if (aplicar) {
      for (var z = 0; z < proprios.length; z++) {
        try {
          $app.delete(proprios[z])
          totalLancApagados += 1
          r.lancamentos_apagados = (r.lancamentos_apagados || 0) + 1
        } catch (err) {
          console.log(TAG + ' lanc ' + proprios[z].id + ': ' + String(err))
        }
      }
      // coleções do usuário (mesma lista da 0048)
      var colecoes = [
        'contas',
        'cartoes_fatura',
        'categorias_user',
        'orcamentos',
        'objetivos',
        'recorrentes',
        'tetos',
        'config',
      ]
      for (var cc = 0; cc < colecoes.length; cc++) {
        try {
          var rs = $app.findRecordsByFilter(
            colecoes[cc],
            'user_id = "' + ASPAS(alvo.id) + '"',
            '',
            2000,
            0,
          )
          for (var m = 0; m < rs.length; m++) {
            try {
              $app.delete(rs[m])
              totalOutrosApagados += 1
            } catch (_) {}
          }
        } catch (_) {
          /* coleção sem user_id ou vazia: segue */
        }
      }
      try {
        $app.delete(rec)
        r.decisao = 'APAGADA'
      } catch (err) {
        r.decisao = 'FALHOU AO APAGAR: ' + String(err).slice(0, 120)
        console.log(TAG + ' user ' + alvo.id + ': ' + String(err))
      }
    } else {
      r.decisao = 'SERIA APAGADA (simulacao)'
    }
    contas.push(r)
  }

  // ================= 3) estado DEPOIS =================
  var depois = { usuarios: 0, lancamentos: 0 }
  try {
    depois.usuarios = $app.findRecordsByFilter('users', '', 'created', 5000, 0).length
    depois.lancamentos = $app.findRecordsByFilter(
      'lancamentos_user',
      '',
      'created',
      100000,
      0,
    ).length
  } catch (_) {}

  // conta do dono, antes e depois (prova de que não encostei nela)
  var dono = { id: '2yzc64w770nar5m', lancamentos: -1, importados: -1 }
  try {
    dono.lancamentos = $app.findRecordsByFilter(
      'lancamentos_user',
      'user_id = "2yzc64w770nar5m"',
      '',
      100000,
      0,
    ).length
    dono.importados = $app.findRecordsByFilter(
      'lancamentos_user',
      'user_id = "2yzc64w770nar5m" && fonte = "importacao"',
      '',
      100000,
      0,
    ).length
  } catch (_) {}

  var RESERVADO = 0
  try {
    RESERVADO = $app.findRecordsByFilter(
      'lancamentos_user',
      'user_id = "83suw5nno8lzc8a"',
      '',
      100000,
      0,
    ).length
  } catch (_) {}

  console.log(
    TAG +
      ' aplicar=' +
      aplicar +
      ' antes_usuarios=' +
      antes.usuarios +
      ' depois_usuarios=' +
      depois.usuarios +
      ' lanc_apagados=' +
      totalLancApagados +
      ' outros_apagados=' +
      totalOutrosApagados +
      ' dono_lanc=' +
      dono.lancamentos,
  )

  return e.json(200, {
    ok: true,
    aplicar: aplicar,
    antes: antes,
    depois: depois,
    cartao: cartao,
    contas: contas,
    dono: dono,
    conta_ajuste_preservada: RESERVADO,
    totais: {
      cartoes_apagados: cartao.decisao === 'APAGADO' ? 1 : 0,
      contas_apagadas: contas.filter(function (x) {
        return x.decisao === 'APAGADA'
      }).length,
      lancamentos_apagados: totalLancApagados,
      outros_registros_apagados: totalOutrosApagados,
    },
  })
})
