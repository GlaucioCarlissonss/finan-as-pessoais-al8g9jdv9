/// GET /backend/v1/recorrencias — diagnóstico e leitura das recorrências.
///
///   ?acao=ambiente (padrão) -> o que este runtime aceita (require? load? cron
///                             registrado?) e o estado da coleção recorrentes
///   ?acao=modelos            -> os modelos do usuário logado, com janela e
///                             próxima geração
///
/// Exige sessão de usuário ($apis.requireAuth). A escrita fica em
/// recorrentes_prova_post.pb.js (o Skip exige UMA rota por arquivo).
///
/// A regra vive em recorrentes_regras.js, carregada por
/// `require(__hooks + '/recorrentes_regras.js')` DENTRO do callback: `load()`
/// não existe no PocketBase 0.36.7 e declarações de nível superior do arquivo
/// não chegam ao callback de qualquer forma.
routerAdd(
  'GET',
  '/backend/v1/recorrencias',
  (e) => {
    var uid = ''
    try {
      uid = e.auth ? String(e.auth.id) : ''
    } catch (_) {
      uid = ''
    }
    if (uid === '') return e.json(401, { ok: false, erro: 'sessao necessaria' })

    var acao = 'ambiente'
    try {
      acao = String(e.request.url.query().get('acao') || 'ambiente')
    } catch (_) {
      acao = 'ambiente'
    }

    if (acao === 'ambiente') {
      var cronRegistrado = false
      try {
        var jobs = $app.cron().jobs()
        for (var i = 0; i < jobs.length; i++) {
          if (String(jobs[i].id) === 'gerar-recorrentes') cronRegistrado = true
        }
      } catch (errCron) {
        cronRegistrado = 'erro: ' + String(errCron).slice(0, 60)
      }

      var regrasOk = 'nao testado'
      var regrasProva = ''
      try {
        var R = require(__hooks + '/recorrentes_regras.js')
        regrasOk = typeof R.proximaGeracao
        regrasProva = String(R.proximaGeracao('2026-12-05', '2027-03', '', '', 'mensal'))
      } catch (errReq) {
        regrasOk = 'erro: ' + String(errReq).slice(0, 120)
      }

      var estado = {}
      try {
        estado = {
          total: $app.countRecords('recorrentes'),
          sem_proxima: $app.countRecords('recorrentes', 'proxima_geracao = ""'),
          sem_mes_inicio: $app.countRecords('recorrentes', 'mes_inicio = ""'),
        }
      } catch (errConta) {
        estado = { erro: String(errConta).slice(0, 120) }
      }

      return e.json(200, {
        ok: true,
        runtime: {
          require: typeof require,
          load: typeof load,
          cron_gerar_recorrentes: cronRegistrado,
          regras_proxima_geracao: regrasOk,
        },
        prova_da_regra_03_2027: regrasProva,
        recorrentes: estado,
      })
    }

    if (acao === 'modelos') {
      var lista = []
      try {
        lista = $app.findRecordsByFilter(
          'recorrentes',
          'user_id = "' + uid + '"',
          '-created',
          200,
          0,
        )
      } catch (errLista) {
        return e.json(500, { ok: false, erro: String(errLista) })
      }
      var itens = []
      for (var k = 0; k < lista.length; k++) {
        var r = lista[k]
        var gerados = 0
        try {
          gerados = $app.countRecords(
            'lancamentos_user',
            'recorrente_id = "' + r.id + '" && user_id = "' + uid + '"',
          )
        } catch (_) {
          gerados = 0
        }
        itens.push({
          id: r.id,
          descricao: r.getString('descricao'),
          valor: r.getFloat('valor'),
          tipo: r.getString('tipo'),
          frequencia: r.getString('frequencia'),
          ativo: r.getBool('ativo'),
          data_inicial: String(r.getString('data_inicial') || '').slice(0, 10),
          mes_inicio: r.getString('mes_inicio'),
          mes_fim: r.getString('mes_fim'),
          proxima_geracao: String(r.getString('proxima_geracao') || '').slice(0, 10),
          gerados: gerados,
        })
      }
      return e.json(200, { ok: true, total: itens.length, itens: itens })
    }

    return e.json(400, {
      ok: false,
      erro: 'acao desconhecida: use ambiente ou modelos (provar e limpar são POST)',
    })
  },
  $apis.requireAuth(),
)
