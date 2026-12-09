// 0048_limpa_contas_de_prova.js — limpeza pedida pela DONA (09/12/2026).
//
// As provas da matriz de compartilhamento criam contas descartáveis a cada
// rodada (`dono.<tag>@prova.local`, `conv.<tag>@prova.local`,
// `terceiro.<tag>@prova.local`, duas contas e dois lançamentos cada). Sobraram
// 18 contas e 10 lançamentos "lanc A"/"lanc B" na base.
//
// REGRAS (falha fechada — nada de suposição):
//  - só apaga usuário cujo e-mail TERMINA em '@prova.local' (comparação exata
//    no fim da string, sem LIKE que possa casar outra coisa);
//  - apaga primeiro os lançamentos desses usuários (contagem para o log) e
//    depois o usuário — a relação user_id é cascade, mas apagar em ordem deixa
//    o número auditável;
//  - NUNCA toca em conta real: qualquer e-mail que não termine em
//    '@prova.local' é preservado, e a conta do dono é contada antes e depois
//    para provar que nada dela mudou;
//  - nenhuma linha é alterada em `contas`/`cartoes_fatura` de quem fica.
//
// O log desta migração é a prova: ele imprime ANTES e DEPOIS (ver
// skip_cloud_list_logs, source=hooks/migrations). Nada é apagado sem aparecer
// lá o número.
migrate(
  (app) => {
    var TAG = '[0048]'
    var SUFIXO = '@prova.local'
    var DONO = 'glauciocarlissonss@gmail.com'

    var terminaComSufixo = function (email) {
      var e = String(email || '').toLowerCase()
      var fim = e.length - SUFIXO.length
      return fim > 0 && e.indexOf(SUFIXO, fim) === fim
    }
    var contarLanc = function (uid) {
      try {
        return app.findRecordsByFilter(
          'lancamentos_user',
          'user_id = "' + String(uid) + '"',
          '',
          100000,
          0,
        ).length
      } catch (_) {
        return -1
      }
    }

    var usuarios = []
    try {
      usuarios = app.findRecordsByFilter('users', '', 'created', 5000, 0)
    } catch (err) {
      console.log(TAG + ' nao consegui listar users: ' + String(err))
      return
    }

    // ---------- ANTES ----------
    var alvos = []
    var preservados = []
    var donoAntes = -1
    for (var i = 0; i < usuarios.length; i++) {
      var email = String(usuarios[i].getString('email') || '')
      if (terminaComSufixo(email)) alvos.push(usuarios[i])
      else {
        preservados.push(email)
        if (email.toLowerCase() === DONO) donoAntes = contarLanc(usuarios[i].id)
      }
    }
    var lancProvaAntes = 0
    for (var a = 0; a < alvos.length; a++) {
      var n = contarLanc(alvos[a].id)
      if (n > 0) lancProvaAntes += n
    }
    console.log(
      TAG +
        ' ANTES usuarios_total=' +
        usuarios.length +
        ' usuarios_prova=' +
        alvos.length +
        ' lancamentos_prova=' +
        lancProvaAntes +
        ' dono_lancamentos=' +
        donoAntes,
    )

    // ---------- LIMPEZA ----------
    var lancApagados = 0
    var outrosApagados = 0
    for (var j = 0; j < alvos.length; j++) {
      var u = alvos[j]
      var filtroDono = 'user_id = "' + String(u.id) + '"'
      try {
        var ls = app.findRecordsByFilter('lancamentos_user', filtroDono, '', 5000, 0)
        for (var k = 0; k < ls.length; k++) {
          app.delete(ls[k])
          lancApagados += 1
        }
      } catch (err) {
        console.log(TAG + ' lancamentos de ' + u.id + ': ' + String(err))
      }
      var colecoes = ['contas', 'cartoes_fatura', 'categorias_user', 'orcamentos', 'objetivos']
      for (var c = 0; c < colecoes.length; c++) {
        try {
          var rs = app.findRecordsByFilter(colecoes[c], filtroDono, '', 2000, 0)
          for (var m = 0; m < rs.length; m++) {
            app.delete(rs[m])
            outrosApagados += 1
          }
        } catch (_) {
          /* coleção vazia ou inexistente: segue */
        }
      }
      try {
        app.delete(u)
      } catch (err) {
        console.log(TAG + ' falhou apagar user ' + u.id + ': ' + String(err))
      }
    }

    // ---------- DEPOIS ----------
    var depois = []
    try {
      depois = app.findRecordsByFilter('users', '', 'created', 5000, 0)
    } catch (_) {
      depois = []
    }
    var restantes = 0
    var donoDepois = -1
    for (var d = 0; d < depois.length; d++) {
      var em2 = String(depois[d].getString('email') || '')
      if (terminaComSufixo(em2)) restantes += 1
      if (em2.toLowerCase() === DONO) donoDepois = contarLanc(depois[d].id)
    }
    console.log(
      TAG +
        ' DEPOIS usuarios_total=' +
        depois.length +
        ' restantes_prova=' +
        restantes +
        ' lancamentos_apagados=' +
        lancApagados +
        ' outros_apagados=' +
        outrosApagados +
        ' dono_lancamentos=' +
        donoDepois +
        ' preservados=' +
        preservados.length,
    )
    for (var p = 0; p < preservados.length; p++) {
      console.log(TAG + ' preservado: ' + preservados[p])
    }
  },
  (app) => {
    console.log('[0048] rollback: contas de prova nao voltam')
  },
)
