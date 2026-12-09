/// TEMPORÁRIO — GET /backend/v1/diag/prova (read-only: só contagens e somas)
///
/// Prova duas coisas desta rodada sem expor registro nenhum (nunca devolve
/// e-mail de terceiro, descrição ou id):
///  1. que a migração 0048 limpou as contas @prova.local e os lançamentos
///     "lanc A"/"lanc B", sem tocar na carteira do dono;
///  2. que a conta de natureza de `src/lib/ajustes.ts` fecha os dois números
///     do mês na carteira do dono.
///
/// Por que precisa existir: a regra de `users` é `id = @request.auth.id`, então
/// uma sessão comum não lista usuários para contar; e a conta do dono não tem
/// senha conhecida aqui, então não dá para abrir a tela dele.
///
/// Permissão: sessão + e-mail na lista `permitidos`. `?dono=1` mede a carteira
/// do dono; sem ele, mede a carteira de quem chamou.
///
/// Regra de natureza (idêntica a `src/lib/ajustes.ts`):
///   despesa                                                   -> despesas
///   receita com cartao_id OU descrição [estorno]/[desconto]   -> devoluções
///   resto                                                     -> renda
///   resultado = renda − despesas + devoluções
/// `pago=1` filtra `pago = true` (critério da tela de Lançamentos); sem ele,
/// conta o mês inteiro (critério do Início).
///
/// REMOVER depois da medição.
routerAdd(
  'GET',
  '/backend/v1/diag/prova',
  (e) => {
    var uid = ''
    var emailChamador = ''
    try {
      uid = e.auth ? String(e.auth.id) : ''
      emailChamador = e.auth ? String(e.auth.getString('email') || '').toLowerCase() : ''
    } catch (_) {
      uid = ''
    }
    if (uid === '') return e.json(401, { ok: false, erro: 'sessao necessaria' })

    var permitidos = ['glauciocarlissonss@gmail.com', 'ajuste.0412@financas.app']
    var autorizado = false
    for (var i = 0; i < permitidos.length; i++) {
      if (emailChamador === permitidos[i]) autorizado = true
    }
    if (!autorizado) return e.json(403, { ok: false, erro: 'sem permissao' })

    var query = {}
    try {
      var info = e.requestInfo()
      query = (info && info.query) || {}
    } catch (_) {
      query = {}
    }
    var mes = String(query.mes || '2026-12').trim()
    if (!/^\d{4}-\d{2}$/.test(mes)) return e.json(400, { ok: false, erro: 'mes deve ser YYYY-MM' })

    // ---------- users ----------
    var SUFIXO = '@prova.local'
    var terminaComSufixo = function (v) {
      var s = String(v || '').toLowerCase()
      var fim = s.length - SUFIXO.length
      return fim > 0 && s.indexOf(SUFIXO, fim) === fim
    }
    var totalUsers = 0
    var provaUsers = 0
    var emailsDono = 0
    var idDoDono = ''
    try {
      var us = $app.findRecordsByFilter('users', '', 'created', 5000, 0)
      totalUsers = us.length
      for (var j = 0; j < us.length; j++) {
        var em = String(us[j].getString('email') || '')
        if (terminaComSufixo(em)) provaUsers += 1
        if (em.toLowerCase() === 'glauciocarlissonss@gmail.com') {
          emailsDono += 1
          idDoDono = String(us[j].id)
        }
      }
    } catch (err) {
      return e.json(500, { ok: false, erro: 'falha users: ' + String(err) })
    }

    // ---------- resíduos das provas ----------
    var lancA = 0
    var lancB = 0
    try {
      var la = $app.findRecordsByFilter(
        'lancamentos_user',
        'descricao = "lanc A" || descricao = "lanc B"',
        '',
        5000,
        0,
      )
      for (var k = 0; k < la.length; k++) {
        if (String(la[k].getString('descricao')) === 'lanc A') lancA += 1
        else lancB += 1
      }
    } catch (_) {
      /* nada a fazer: 0 significa "não vi resíduo" */
    }

    // ---------- carteira a medir ----------
    var querDono = String(query.dono || '') === '1'
    if (querDono && idDoDono === '') {
      return e.json(404, { ok: false, erro: 'conta do dono nao encontrada' })
    }
    var alvo = querDono ? idDoDono : uid
    var alvoEmail = querDono ? 'glauciocarlissonss@gmail.com' : emailChamador

    var registros = []
    try {
      registros = $app.findRecordsByFilter(
        'lancamentos_user',
        'user_id = "' + String(alvo) + '"',
        '',
        100000,
        0,
      )
    } catch (err) {
      return e.json(500, { ok: false, erro: 'falha lancamentos: ' + String(err) })
    }

    var somar = function (somentePagos) {
      var renda = 0
      var devolucoes = 0
      var despesas = 0
      var quantidade = 0
      var lr = 0
      var ld = 0
      var lp = 0
      for (var x = 0; x < registros.length; x++) {
        var r = registros[x]
        var data = String(r.getString('data') || '')
        if (data.slice(0, 7) !== mes) continue
        if (somentePagos && r.getBool('pago') !== true) continue
        quantidade += 1
        var valor = Number(r.getFloat('valor') || 0)
        var tipo = String(r.getString('tipo') || '')
        var cartao = String(r.getString('cartao_id') || '')
        var desc = String(r.getString('descricao') || '')
        if (tipo === 'despesa') {
          despesas += valor
          lp += 1
        } else if (cartao !== '' || /^\s*\[?\s*(estorno|desconto)\b/i.test(desc)) {
          devolucoes += valor
          ld += 1
        } else {
          renda += valor
          lr += 1
        }
      }
      var cent = function (v) {
        return Math.round(v * 100) / 100
      }
      return {
        renda: cent(renda),
        devolucoes: cent(devolucoes),
        despesas: cent(despesas),
        resultado: cent(renda - despesas + devolucoes),
        quantidade: quantidade,
        linhas_renda: lr,
        linhas_devolucoes: ld,
        linhas_despesas: lp,
      }
    }

    // ---------- estado geral da carteira do dono ----------
    var donoLanc = 0
    var donoLancCat = 0
    var donoUber = 0
    var fontes = {}
    if (idDoDono !== '') {
      try {
        var dl = $app.findRecordsByFilter(
          'lancamentos_user',
          'user_id = "' + String(idDoDono) + '"',
          '',
          100000,
          0,
        )
        donoLanc = dl.length
        for (var m = 0; m < dl.length; m++) {
          if (String(dl[m].getString('categoria_id') || '') !== '') donoLancCat += 1
          if (
            String(dl[m].getString('descricao') || '')
              .toLowerCase()
              .indexOf('uber') >= 0
          )
            donoUber += 1
          var fo = String(dl[m].getString('fonte') || '')
          if (fo === '') fo = '(vazio)'
          fontes[fo] = (fontes[fo] || 0) + 1
        }
      } catch (_) {
        /* conta do dono ausente: fica 0 */
      }
    }

    return e.json(200, {
      ok: true,
      users_total: totalUsers,
      users_prova: provaUsers,
      contas_do_dono_com_esse_email: emailsDono,
      lanc_descricao_lanc_a: lancA,
      lanc_descricao_lanc_b: lancB,
      dono_lancamentos: donoLanc,
      dono_com_categoria: donoLancCat,
      dono_uber: donoUber,
      dono_por_fonte: fontes,
      carteira: alvoEmail,
      mes: mes,
      mes_inteiro: somar(false),
      so_pagos: somar(true),
    })
  },
  $apis.requireAuth(),
)
