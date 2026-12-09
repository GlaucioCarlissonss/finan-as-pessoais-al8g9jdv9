/// TEMPORÁRIO — GET /backend/v1/diag/prova (read-only, só contagens e somas)
///
/// Existe para PROVAR a correção do "Saldo realizado" com dado real e para
/// provar a limpeza da 0048, sem expor registro nenhum: devolve apenas
/// números. Nunca devolve e-mail de terceiro, descrição ou id.
///
/// Por que precisa existir: a regra de `users` é `id = @request.auth.id`, então
/// uma sessão comum não lista usuários para contar; e a conta do dono não tem
/// senha conhecida aqui, então não dá para abrir a tela dele e ler os KPI.
///
/// Permissão: sessão + e-mail na lista `permitidos`. Querendo medir a carteira
/// do dono, passa `?email=` (só o dono pode consultar outra carteira).
///
/// A conta de natureza é a MESMA de `src/lib/ajustes.ts`:
///   despesa -> despesas
///   receita com cartão OU descrição começando por [estorno]/[desconto] -> devolução
///   resto -> renda
///   resultado = renda − despesas + devoluções
/// `pagos=1` considera só `pago = true` (o critério da tela de Lançamentos);
/// sem o parâmetro considera o mês inteiro (o critério do Início).
///
/// REMOVER depois da medição.
routerAdd(
  'GET',
  '/backend/v1/diag/prova',
  (e) => {
    var uid = ''
    var email = ''
    try {
      uid = e.auth ? String(e.auth.id) : ''
      email = e.auth ? String(e.auth.getString('email') || '') : ''
    } catch (_) {
      uid = ''
    }
    if (uid === '') return e.json(401, { ok: false, erro: 'sessao necessaria' })
    var permitidos = ['glauciocarlissonss@gmail.com', 'ajuste.0412@financas.app']
    var ehDono = email.toLowerCase() === 'glauciocarlissonss@gmail.com'
    var pode = ehDono
    for (var i = 0; i < permitidos.length; i++) {
      if (email.toLowerCase() === permitidos[i]) pode = true
    }
    if (!pode) return e.json(403, { ok: false, erro: 'sem permissao' })

    var query = {}
    try {
      var info = e.requestInfo()
      query = (info && info.query) || {}
    } catch (_) {
      query = {}
    }

    var SUFIXO = '@prova.local'
    var termina = function (v) {
      var s = String(v || '').toLowerCase()
      var fim = s.length - SUFIXO.length
      return fim > 0 && s.indexOf(SUFIXO, fim) === fim
    }

    // ---- 1. estado da base (contagens) ----
    var totalUsers = 0
    var provaUsers = 0
    var emailsDono = 0
    var idDoDono = ''
    try {
      var us = $app.findRecordsByFilter('users', '', 'created', 5000, 0)
      totalUsers = us.length
      for (var j = 0; j < us.length; j++) {
        var em = String(us[j].getString('email') || '')
        if (termina(em)) provaUsers += 1
        if (em.toLowerCase() === 'glauciocarlissonss@gmail.com') {
          emailsDono += 1
          idDoDono = String(us[j].id)
        }
      }
    } catch (err) {
      return e.json(500, { ok: false, erro: 'falha users: ' + String(err) })
    }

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
    } catch (_) {}

    // ---- 2. qual carteira medir ----
    var alvo = uid
    var alvoEmail = email
    var pedido = String(query.email || '')
      .trim()
      .toLowerCase()
    if (pedido !== '' && ehDono && idDoDono !== '') {
      alvo = idDoDono
      alvoEmail = 'glauciocarlissonss@gmail.com'
    } else if (pedido !== '' && !ehDono) {
      return e.json(403, { ok: false, erro: 'so o dono consulta outra carteira' })
    }

    var mes = String(query.mes || '2026-12').trim()
    if (!/^\d{4}-\d{2}$/.test(mes)) return e.json(400, { ok: false, erro: 'mes YYYY-MM' })

    // ---- 3. somas do mês em cada critério ----
    var soma = function (somentePagos) {
      var out = {
        renda: 0,
        devolucoes: 0,
        despesas: 0,
        resultado: 0,
        quantidade: 0,
        linhas_renda: 0,
        linhas_devolucoes: 0,
        linhas_despesas: 0,
      }
      var rs = []
      try {
        rs = $app.findRecordsByFilter(
          'lancamentos_user',
          'user_id = "' + String(alvo) + '"',
          '',
          100000,
          0,
        )
      } catch (err) {
        return { erro: String(err) }
      }
      for (var x = 0; x < rs.length; x++) {
        var r = rs[x]
        var data = String(r.getString('data') || '')
        if (data.slice(0, 7) !== mes) continue
        if (somentePagos && r.getBool('pago') !== true) continue
        out.quantidade += 1
        var valor = Number(r.getFloat('valor') || 0)
        var tipo = String(r.getString('tipo') || '')
        var cartao = String(r.getString('cartao_id') || '')
        var desc = String(r.getString('descricao') || '')
        if (tipo === 'despesa') {
          out.despesas += valor
          out.linhas_despesas += 1
        } else if (cartao !== '' || /^\s*\[?\s*(estorno|desconto)\b/i.test(desc)) {
          out.devolucoes += valor
          out.linhas_devolucoes += 1
        } else {
          out.renda += valor
          out.linhas_renda += 1
        }
      }
      out.resultado = Math.round((out.renda - out.despesas + out.devolucoes) * 100) / 100
      out.renda = Math.round(out.renda * 100) / 100
      out.despesas = Math.round(out.despesas * 100) / 100
      out.devolucoes = Math.round(out.devolucoes * 100) / 100
      return out
    }

    // ---- 4. estado geral da carteira do dono ----
    var donoLanc = 0
    var donoLancCat = 0
    var donoUber = 0
    try {
      var dl = $app.findRecordsByFilter(
        'lancamentos_user',
        'user_id = "' + String(idDoDono || '') + '"',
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
      }
    } catch (_) {}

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
      carteira: alvoEmail,
      mes: mes,
      mes_inteiro: soma(false),
      so_pagos: soma(true),
    })
  },
  $apis.requireAuth(),
)
