/// POST /backend/v1/recorrencias/prova — diagnóstico, leitura, prova e limpeza.
///
/// body { acao }
///   ambiente -> o que este runtime aceita e o estado da coleção recorrentes
///   modelos  -> os modelos do usuário logado, com janela e próxima geração
///   provar   -> RODA AGORA a geração devida (mesma regra do cron) dos modelos do
///               usuário logado, ou só do `id`; só mexe no que é dele
///   limpar   -> apaga os lançamentos gerados por um modelo (`id`) do usuário e
///               recalcula a próxima geração pela janela (desfaz uma prova)
///
/// Exige sessão de usuário. É com esta rota que a janela de meses é provada numa
/// conta de TESTE — a do dono não recebe teste (ordem dele).
///
/// Uma rota por arquivo (regra do Skip) e NENHUM `load()`/`require`: `load` não
/// existe no PocketBase 0.36.7 e `require` de arquivo do projeto dá "Invalid
/// module" aqui (medido 09/12/2026). A regra é repetida dentro do callback.
routerAdd(
  'POST',
  '/backend/v1/recorrencias/prova',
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

    /* ---------- regra (cópia local; ver recorrentes_colecao.pb.js) ---------- */
    function mesDeData(iso) {
      return iso ? String(iso).slice(0, 7) : ''
    }
    function dataMeioDia(iso) {
      return iso ? String(iso).slice(0, 10) + ' 12:00:00.000Z' : ''
    }
    function dataNoMes(ano, mes, dia) {
      var ultimoDia = new Date(Date.UTC(ano, mes, 0)).getUTCDate()
      var d = dia > ultimoDia ? ultimoDia : dia
      return ano + '-' + (mes < 10 ? '0' + mes : mes) + '-' + (d < 10 ? '0' + d : d)
    }
    function avancar(iso, frequencia) {
      var p = String(iso).slice(0, 10).split('-')
      var ano = parseInt(p[0], 10)
      var mes = parseInt(p[1], 10)
      var dia = parseInt(p[2], 10)
      if (frequencia === 'semanal') {
        var d = new Date(Date.UTC(ano, mes - 1, dia))
        d.setUTCDate(d.getUTCDate() + 7)
        return d.toISOString().slice(0, 10)
      }
      if (frequencia === 'anual') {
        ano += 1
      } else {
        mes += 1
        if (mes > 12) {
          mes = 1
          ano += 1
        }
      }
      return dataNoMes(ano, mes, dia)
    }
    function proximaGeracao(dataInicial, mesInicio, mesFim, ultimo, frequencia) {
      if (!dataInicial) return ''
      var inicio = mesInicio || mesDeData(dataInicial)
      var atual = String(dataInicial).slice(0, 10)
      var limite = String(ultimo || '').slice(0, 10)
      var passos = 0
      while (mesDeData(atual) < inicio) {
        if (++passos > 4000) return ''
        atual = avancar(atual, frequencia)
      }
      while (limite !== '' && atual <= limite) {
        if (++passos > 4000) return ''
        atual = avancar(atual, frequencia)
      }
      if (mesFim && mesDeData(atual) > mesFim) return ''
      return atual
    }
    function ultimoGerado(idModelo) {
      try {
        var achados = $app.findRecordsByFilter(
          'lancamentos_user',
          'recorrente_id = "' + idModelo + '"',
          '-data',
          1,
          0,
        )
        return achados.length > 0 ? String(achados[0].getString('data') || '').slice(0, 10) : ''
      } catch (_) {
        return ''
      }
    }
    function janelaDo(rec) {
      var dataInicial = String(rec.getString('data_inicial') || '').slice(0, 10)
      return {
        dataInicial: dataInicial,
        mesInicio: String(rec.getString('mes_inicio') || '') || mesDeData(dataInicial),
        mesFim: String(rec.getString('mes_fim') || ''),
        frequencia: String(rec.getString('frequencia') || '') || 'mensal',
      }
    }

    /* ---------------------------- ações ---------------------------- */
    var hoje = new Date().toISOString().slice(0, 10)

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

      var total = 0
      var semProxima = 0
      var semMes = 0
      var exemplos = []
      try {
        var todos = $app.findRecordsByFilter('recorrentes', '', 'created', 200, 0)
        total = todos.length
        for (var k = 0; k < todos.length; k++) {
          var r = todos[k]
          var prox = String(r.getString('proxima_geracao') || '')
          var mes = String(r.getString('mes_inicio') || '')
          if (prox === '') semProxima += 1
          if (mes === '') semMes += 1
          if (k < 6) {
            exemplos.push({
              descricao: r.getString('descricao'),
              data_inicial: String(r.getString('data_inicial') || '').slice(0, 10),
              mes_inicio: mes,
              mes_fim: String(r.getString('mes_fim') || ''),
              proxima_geracao: prox.slice(0, 10),
              ativo: r.getBool('ativo'),
            })
          }
        }
      } catch (errConta) {
        semProxima = 'erro: ' + String(errConta).slice(0, 80)
      }

      return e.json(200, {
        ok: true,
        hoje: hoje,
        runtime: {
          load: typeof load,
          require: typeof require,
          cron_gerar_recorrentes: cronRegistrado,
        },
        recorrentes: { total: total, sem_proxima_geracao: semProxima, sem_mes_inicio: semMes },
        exemplos: exemplos,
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
      for (var j = 0; j < lista.length; j++) {
        var m = lista[j]
        var jl = janelaDo(m)
        var gerados = 0
        try {
          gerados = $app.findRecordsByFilter(
            'lancamentos_user',
            'recorrente_id = "' + m.id + '"',
            '',
            500,
            0,
          ).length
        } catch (_) {
          gerados = 0
        }
        itens.push({
          id: m.id,
          descricao: m.getString('descricao'),
          valor: m.getFloat('valor'),
          tipo: m.getString('tipo'),
          frequencia: jl.frequencia,
          ativo: m.getBool('ativo'),
          data_inicial: jl.dataInicial,
          mes_inicio: jl.mesInicio,
          mes_fim: jl.mesFim,
          proxima_geracao: String(m.getString('proxima_geracao') || '').slice(0, 10),
          gerados: gerados,
        })
      }
      return e.json(200, { ok: true, hoje: hoje, total: itens.length, itens: itens })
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
      var totalCriados = 0
      for (var n = 0; n < modelos.length; n++) {
        var modelo = modelos[n]
        try {
          var jm = janelaDo(modelo)
          var ultimo = ultimoGerado(modelo.id)
          var proxima = proximaGeracao(
            jm.dataInicial,
            jm.mesInicio,
            jm.mesFim,
            ultimo,
            jm.frequencia,
          )
          var criados = 0
          var datas = []
          var guarda = 0
          while (proxima !== '' && proxima <= hoje && guarda < 400) {
            guarda++
            var existe = false
            try {
              existe =
                $app.findRecordsByFilter(
                  'lancamentos_user',
                  'recorrente_id = "' +
                    modelo.id +
                    '" && data >= "' +
                    proxima +
                    ' 00:00:00.000Z" && data <= "' +
                    proxima +
                    ' 23:59:59.000Z"',
                  '',
                  1,
                  0,
                ).length > 0
            } catch (_) {
              existe = false
            }
            if (!existe) {
              var novo = new Record($app.findCollectionByNameOrId('lancamentos_user'))
              novo.set('user_id', modelo.getString('user_id'))
              novo.set('data', dataMeioDia(proxima))
              novo.set('descricao', modelo.getString('descricao'))
              novo.set('valor', modelo.getFloat('valor'))
              novo.set('tipo', modelo.getString('tipo'))
              novo.set('recorrente_id', modelo.id)
              var cat = modelo.getString('categoria_id')
              if (cat !== '') novo.set('categoria_id', cat)
              var cta = modelo.getString('conta_id')
              if (cta !== '') novo.set('conta_id', cta)
              $app.save(novo)
              criados++
              datas.push(proxima)
            }
            ultimo = proxima
            proxima = proximaGeracao(jm.dataInicial, jm.mesInicio, jm.mesFim, ultimo, jm.frequencia)
          }
          modelo.set('mes_inicio', jm.mesInicio)
          modelo.set('proxima_geracao', dataMeioDia(proxima))
          $app.save(modelo)
          totalCriados += criados
          saida.push({
            id: modelo.id,
            descricao: modelo.getString('descricao'),
            janela: jm.mesInicio + '..' + (jm.mesFim || 'nunca'),
            criados: criados,
            datas: datas,
            proxima_geracao: proxima,
          })
        } catch (errModelo) {
          saida.push({ id: modelo.id, erro: String(errModelo) })
        }
      }
      return e.json(200, { ok: true, hoje: hoje, total_criados: totalCriados, resultados: saida })
    }

    if (acao === 'limpar') {
      var idModelo = String(corpo.id || '')
      if (idModelo === '') return e.json(400, { ok: false, erro: 'informe o id do modelo' })
      var geradosLista = []
      try {
        geradosLista = $app.findRecordsByFilter(
          'lancamentos_user',
          'recorrente_id = "' + idModelo + '"',
          '-data',
          500,
          0,
        )
      } catch (errLer) {
        return e.json(500, { ok: false, erro: String(errLer) })
      }
      var apagados = 0
      for (var q = 0; q < geradosLista.length; q++) {
        if (String(geradosLista[q].getString('user_id')) !== uid) continue
        try {
          $app.delete(geradosLista[q])
          apagados += 1
        } catch (_) {}
      }
      try {
        var mm = $app.findRecordById('recorrentes', idModelo)
        if (String(mm.getString('user_id')) === uid) {
          var jx = janelaDo(mm)
          mm.set('mes_inicio', jx.mesInicio)
          mm.set(
            'proxima_geracao',
            dataMeioDia(
              proximaGeracao(
                jx.dataInicial,
                jx.mesInicio,
                jx.mesFim,
                ultimoGerado(idModelo),
                jx.frequencia,
              ),
            ),
          )
          $app.save(mm)
        }
      } catch (_) {}
      return e.json(200, { ok: true, apagados: apagados })
    }

    return e.json(400, {
      ok: false,
      erro: 'acao desconhecida: use ambiente, modelos, provar ou limpar',
    })
  },
  $apis.requireAuth(),
)
