/// TEMPORÁRIO — GET /backend/v1/diag/prova (read-only, só contagens)
///
/// Existe para PROVAR a limpeza da 0048 sem expor dado de ninguém: devolve
/// apenas NÚMEROS, nunca e-mail, descrição ou id de registro.
///
/// Precisa existir porque a regra de `users` é `id = @request.auth.id`: uma
/// sessão comum não consegue listar usuários para contar quantos sobraram, e a
/// migração 0048 não deixou o console.log visível nos logs do Skip.
///
/// Restrita: exige sessão E o e-mail do dono da base ou da conta de ajuste.
/// REMOVER depois da medição (arquivo `diag_prova.pb.js`).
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
    var pode = false
    for (var i = 0; i < permitidos.length; i++) {
      if (email.toLowerCase() === permitidos[i]) pode = true
    }
    if (!pode) return e.json(403, { ok: false, erro: 'sem permissao' })

    var SUFIXO = '@prova.local'
    var termina = function (v) {
      var s = String(v || '').toLowerCase()
      var fim = s.length - SUFIXO.length
      return fim > 0 && s.indexOf(SUFIXO, fim) === fim
    }

    var totalUsers = 0
    var provaUsers = 0
    var emailsDono = 0
    try {
      var us = $app.findRecordsByFilter('users', '', 'created', 5000, 0)
      totalUsers = us.length
      for (var j = 0; j < us.length; j++) {
        var em = String(us[j].getString('email') || '')
        if (termina(em)) provaUsers += 1
        if (em.toLowerCase() === 'glauciocarlissonss@gmail.com') emailsDono += 1
      }
    } catch (err) {
      return e.json(500, { ok: false, erro: 'falha users: ' + String(err) })
    }

    var lancA = 0
    var lancB = 0
    var donoLanc = 0
    var donoLancCat = 0
    var donoUber = 0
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

    try {
      var dl = $app.findRecordsByFilter(
        'lancamentos_user',
        'user_id = "' + String(uid) + '"',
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
    })
  },
  $apis.requireAuth(),
)
