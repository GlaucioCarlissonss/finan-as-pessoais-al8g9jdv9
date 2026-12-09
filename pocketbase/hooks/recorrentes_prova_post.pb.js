/// POST /backend/v1/recorrencias — prova e limpeza das recorrências.
///
///   body { acao: 'provar', id?: '<modelo>' }
///     Roda AGORA a geração devida (o mesmo gerarDevidos do cron) para os modelos
///     do usuário logado — ou só para o `id` — e devolve o que criou. Só cria
///     lançamentos do PRÓPRIO usuário da sessão.
///
///   body { acao: 'limpar', id: '<modelo>' }
///     Apaga os lançamentos gerados por esse modelo (do próprio usuário) e
///     recalcula a próxima geração pela janela. Serve para desfazer uma prova.
///
/// Exige sessão de usuário ($apis.requireAuth). É com esta rota que a janela de
/// meses é provada numa conta de TESTE — a do dono não recebe teste (ordem dele).
routerAdd(
  'POST',
  '/backend/v1/recorrencias',
  (e) => {
    var uid = ''
    try {
      uid = e.auth ? String(e.auth.id) : ''
    } catch (_) {
      uid = ''
    }
    if (uid === '') return e.json(401, { ok: false, erro: 'sessao necessaria' })

    var corpo = {}
    try {
      var info = e.requestInfo()
      corpo = (info && info.body) || {}
    } catch (_) {
      corpo = {}
    }
    var acao = String(corpo.acao || '')
    var hoje = new Date().toISOString().slice(0, 10)

    var R = null
    try {
      R = require(__hooks + '/recorrentes_regras.js')
    } catch (errReq) {
      return e.json(500, { ok: false, erro: 'regras nao carregaram: ' + String(errReq) })
    }

    if (acao === 'provar') {
      var modelos = []
      try {
        if (corpo.id) {
          var um = $app.findRecordById('recorrentes', String(corpo.id))
          if (String(um.getString('user_id')) !== uid) {
            return e.json(403, { ok: false, erro: 'modelo de outra conta' })
          }
          modelos = [um]
        } else {
          modelos = $app.findRecordsByFilter(
            'recorrentes',
            'user_id = "' + uid + '" && ativo = true',
            'created',
            200,
            0,
          )
        }
      } catch (errBusca) {
        return e.json(500, { ok: false, erro: String(errBusca) })
      }

      var saida = []
      for (var i = 0; i < modelos.length; i++) {
        var modelo = modelos[i]
        try {
          var res = R.gerarDevidos($app, modelo, hoje)
          if (String(modelo.getString('mes_inicio') || '') === '') {
            modelo.set('mes_inicio', R.mesDeData(String(modelo.getString('data_inicial') || '')))
          }
          modelo.set('proxima_geracao', R.dataMeioDia(res.proxima))
          $app.save(modelo)
          saida.push({
            id: modelo.id,
            descricao: modelo.getString('descricao'),
            criados: res.criados,
            datas: res.datas,
            proxima_geracao: res.proxima,
            mes_inicio: modelo.getString('mes_inicio'),
            mes_fim: modelo.getString('mes_fim'),
          })
        } catch (errModelo) {
          saida.push({
            id: modelo.id,
            descricao: modelo.getString('descricao'),
            erro: String(errModelo),
          })
        }
      }
      return e.json(200, { ok: true, hoje: hoje, resultados: saida })
    }

    if (acao === 'limpar') {
      var idModelo = String(corpo.id || '')
      if (idModelo === '') return e.json(400, { ok: false, erro: 'informe o id do modelo' })
      var gerados = []
      try {
        gerados = $app.findRecordsByFilter(
          'lancamentos_user',
          'recorrente_id = "' + idModelo + '" && user_id = "' + uid + '"',
          '-data',
          500,
          0,
        )
      } catch (errLer) {
        return e.json(500, { ok: false, erro: String(errLer) })
      }
      var apagados = 0
      for (var j = 0; j < gerados.length; j++) {
        try {
          $app.delete(gerados[j])
          apagados += 1
        } catch (_) {}
      }
      try {
        var m = $app.findRecordById('recorrentes', idModelo)
        if (String(m.getString('user_id')) === uid) {
          R.recalcular($app, m)
          $app.save(m)
        }
      } catch (_) {}
      return e.json(200, { ok: true, apagados: apagados })
    }

    return e.json(400, { ok: false, erro: 'acao desconhecida: use provar ou limpar' })
  },
  $apis.requireAuth(),
)
