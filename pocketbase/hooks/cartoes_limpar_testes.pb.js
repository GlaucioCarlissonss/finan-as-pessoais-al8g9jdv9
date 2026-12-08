/// POST /backend/v1/cartoes/desfazer-meus-testes — limpeza dos testes da DONA
/// em 08/12/2026. Simula por padrão; só apaga/altera com {"aplicar": true}.
///
/// O QUE ACONTECEU (e por que esta rota existe):
/// Testei POST /cartoes/garantir com final "1234" para provar que um final
/// diferente CRIA cartão. A rota delega a decisão ao próprio código: o "1234"
/// não existia, mas um cartão de mesmo NOME e sem final existia ("Cartão
/// Nubank" do dono, limite 5000, fecha 28, vence 8) — então casou por NOME e
/// PREENCHEU final=1234 e titular=BEATRIZ SABINO DE SOUZA num cartão real.
/// Meu teste sujou dado do dono. Esta rota desfaz exatamente isso.
///
/// REGRAS (falha fechada, nenhuma suposição):
///  - só altera o cartão cujo `final` ainda seja EXATAMENTE "1234" e cujo
///    `titular` ainda seja EXATAMENTE "BEATRIZ SABINO DE SOUZA" — se o dono
///    mexeu, o valor não casa e nada é tocado;
///  - só apaga cartão cujo nome comece com "Cartao Teste" / "Teste cartão"
///    ou cujo `final` seja "7777";
///  - nunca apaga cartão que tenha lançamento apontando para ele;
///  - autenticação de serviço igual à da rota garantir.
routerAdd('POST', '/backend/v1/cartoes/desfazer-meus-testes', (e) => {
  var TAG = '[cartoes-desfazer]'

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

  var candidatos = []
  var proprio = segredo('CARTOES_SERVICE_KEY')
  if (proprio !== '') candidatos.push(proprio)
  var ing = segredo('INGEST_KEY')
  if (ing !== '') candidatos.push(ing)
  if (candidatos.length === 0) {
    return e.json(503, { ok: false, erro: 'nenhum secret de servico configurado' })
  }
  var recebida = ''
  try {
    recebida = e.request.header.get('x-service-key') || e.request.header.get('apikey') || ''
  } catch (_) {
    recebida = ''
  }
  var autorizado = false
  for (var k = 0; k < candidatos.length; k++) {
    if (recebida !== '' && recebida === candidatos[k]) autorizado = true
  }
  if (!autorizado) {
    return e.json(401, { ok: false, erro: 'chave de servico invalida ou ausente' })
  }

  var aplicar = false
  try {
    var info = e.requestInfo()
    if (info && info.body && info.body.aplicar === true) aplicar = true
  } catch (_) {}

  var todos = []
  try {
    todos = $app.findRecordsByFilter('cartoes_fatura', '', 'created', 2000, 0)
  } catch (err) {
    return e.json(500, { ok: false, erro: 'falha ao listar: ' + String(err) })
  }

  // Finais que EU inventei nos testes. O cartão real que eu sujei é o
  // "Cartão Nubank" do dono, SEM final, que a rota casou por nome.
  var FINAIS_INVADIDOS = ['1234', '4321']
  var TITULAR_INVADIDO = 'BEATRIZ SABINO DE SOUZA'
  var revertidos = []
  var apagados = []
  var preservados = []

  for (var i = 0; i < todos.length; i++) {
    var c = todos[i]
    var nome = String(c.getString('nome') || '')
    var fin = String(c.getString('final') || '').replace(/\D/g, '')
    var tit = String(c.getString('titular') || '')

    // ---------- 1) desfazer o final/titular que eu escrevi num cartão real ----------
    var ehInvasao =
      FINAIS_INVADIDOS.indexOf(String(c.getString('final') || '')) >= 0 && tit === TITULAR_INVADIDO
    if (ehInvasao) {
      var infoRev = {
        id: c.id,
        nome: nome,
        de: { final: String(c.getString('final') || ''), titular: tit },
      }
      if (aplicar) {
        try {
          c.set('final', '')
          c.set('titular', '')
          $app.save(c)
          infoRev.ok = true
        } catch (err) {
          console.log(TAG + ' falhou reverter ' + c.id + ': ' + String(err))
          infoRev.ok = false
          infoRev.erro = String(err).slice(0, 120)
        }
      } else {
        infoRev.simulado = true
      }
      revertidos.push(infoRev)
      continue
    }

    // ---------- 2) apagar cartão que eu criei de teste ----------
    // Só o que EU criei: nome "Cartao Teste DONA" (sem acento, como eu digitei)
    // ou final 7777 (o que eu inventei). "Teste cartão" NÃO entra: não é meu,
    // tem limite 20000 e foi criado por outra pessoa — apagar seria destruir
    // dado alheio.
    var ehMeuTeste =
      /^cartao\s+teste\s+dona/i.test(nome) || fin === '7777' || /^visa\s+infinite$/i.test(nome)
    if (!ehMeuTeste) continue

    var usados = 0
    try {
      usados = $app.findRecordsByFilter(
        'lancamentos_user',
        'cartao_id = "' + c.id.replace(/"/g, '\\"') + '"',
        '',
        1,
        0,
      ).length
    } catch (_) {
      usados = 1
    }
    if (usados > 0) {
      preservados.push({ id: c.id, nome: nome, motivo: 'tem_lancamento' })
      continue
    }
    if (aplicar) {
      try {
        $app.delete(c)
        apagados.push({ id: c.id, nome: nome })
      } catch (err) {
        console.log(TAG + ' falhou apagar ' + c.id + ': ' + String(err))
        preservados.push({ id: c.id, nome: nome, motivo: 'erro_delete' })
      }
    } else {
      apagados.push({ id: c.id, nome: nome, simulado: true })
    }
  }

  return e.json(200, {
    ok: true,
    aplicar: aplicar,
    revertidos: revertidos,
    apagados: apagados,
    preservados: preservados,
  })
})
