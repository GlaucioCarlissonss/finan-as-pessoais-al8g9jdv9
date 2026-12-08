/// Ajuda por tela — POST /backend/v1/ajuda/perguntar
///
/// Pedido do dono (08/12/2026): "um chat no app que explica cada tela, sabendo
/// em qual tela o usuário está, listando as perguntas-chave dela, com as regras
/// do sistema, e atualizando a base a cada versão".
///
/// O contrato é estreito de propósito: a tela manda o SLUG e a pergunta, e o
/// assistente responde SÓ com a base daquela tela (coleção ajuda_telas). Sem
/// contexto de outras telas, ele não mistura regra de fatura com regra de
/// orçamento.
///
/// Duas camadas:
///   1. $ai.chat com as perguntas/respostas daquela tela como contexto, e a
///      instrução de dizer "não está na base" quando não souber;
///   2. se o $ai falhar (sem crédito, sem configuração), responde por casamento
///      de palavra-chave na própria base — nunca deixa o chat mudo.
///
/// A resposta não grava nada e não lê dado do usuário: só texto de ajuda.
routerAdd(
  'POST',
  '/backend/v1/ajuda/perguntar',
  (e) => {
    var auth = null
    try {
      auth = e.auth
    } catch (_) {
      auth = null
    }
    if (!auth || !auth.id) {
      return e.json(401, { ok: false, erro: 'Sessão necessária para usar a ajuda.' })
    }

    var corpo = {}
    try {
      var info = e.requestInfo()
      corpo = (info && info.body) || {}
    } catch (_) {
      corpo = {}
    }
    var tela = String(corpo.tela || '')
      .trim()
      .slice(0, 60)
    var pergunta = String(corpo.pergunta || '')
      .trim()
      .slice(0, 500)
    if (!tela) return e.json(400, { ok: false, erro: 'Informe a tela.' })

    var aspas = function (v) {
      return String(v).replace(/\\/g, '\\\\').replace(/"/g, '\\"')
    }

    var linhas = []
    try {
      linhas = $app.findRecordsByFilter(
        'ajuda_telas',
        'tela = "' + aspas(tela) + '" && ativo = true',
        'ordem',
        60,
        0,
      )
    } catch (errBusca) {
      console.error('[ajuda] base indisponível: ' + String(errBusca))
      return e.json(500, { ok: false, erro: 'Base de ajuda indisponível.' })
    }

    if (linhas.length === 0) {
      return e.json(200, {
        ok: true,
        tela: tela,
        resposta: 'Ainda não tenho perguntas cadastradas para esta tela.',
        fonte: 'sem_base',
      })
    }

    var perguntas = []
    var base = ''
    for (var i = 0; i < linhas.length; i++) {
      var p = String(linhas[i].getString('pergunta'))
      var r = String(linhas[i].getString('resposta'))
      perguntas.push({ pergunta: p, resposta: r })
      base += 'P: ' + p + '\nR: ' + r + '\n\n'
    }
    var nomeTela = String(linhas[0].getString('tela_nome') || tela)
    var versao = String(linhas[0].getString('versao_sistema') || '')

    // Sem pergunta: a pessoa abriu o chat e quer ver as perguntas-chave.
    if (pergunta === '') {
      return e.json(200, {
        ok: true,
        tela: tela,
        tela_nome: nomeTela,
        versao_sistema: versao,
        resposta: '',
        perguntas: perguntas,
        fonte: 'lista',
      })
    }

    // ---- 1) casamento por palavra-chave (também é o plano B) ----
    var normal = function (t) {
      return String(t)
        .toLowerCase()
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
    }
    var alvo = normal(pergunta)
    var melhor = null
    var melhorPeso = 0
    for (var k = 0; k < linhas.length; k++) {
      var palavras = normal(linhas[k].getString('palavras') || '')
      var peso = 0
      var lista = palavras.split(/\s+/)
      for (var w = 0; w < lista.length; w++) {
        var termo = lista[w]
        if (termo.length < 3) continue
        if (alvo.indexOf(termo) >= 0) peso += termo.length
      }
      // pergunta escrita quase igual também conta
      var qn = normal(linhas[k].getString('pergunta'))
      if (qn && (alvo.indexOf(qn.slice(0, 12)) >= 0 || qn.indexOf(alvo.slice(0, 12)) >= 0))
        peso += 40
      if (peso > melhorPeso) {
        melhorPeso = peso
        melhor = linhas[k]
      }
    }
    var melhorTexto = melhor ? String(melhor.getString('resposta')) : ''
    var melhorPergunta = melhor ? String(melhor.getString('pergunta')) : ''

    // ---- 2) resposta do modelo, restrita a esta tela ----
    var texto = ''
    var fonte = 'ia'
    try {
      var sistema =
        'Você é o assistente de ajuda do app Meu Bolso (controle financeiro pessoal). ' +
        'A pessoa está na tela "' +
        nomeTela +
        '". Responda SOMENTE com base nas perguntas e respostas abaixo, que são ' +
        'as regras oficiais desta tela. Regras: responda em português do Brasil, ' +
        'em no máximo 4 frases, direto, sem jargão; não invente número, valor, ' +
        'prazo nem regra que não esteja na base; se a resposta não estiver na ' +
        'base, diga exatamente que isso não está na base de ajuda desta tela e ' +
        'sugira olhar a Central de Ajuda; não fale de outras telas.\n\nBASE:\n' +
        base
      var resp = $ai.chat({
        model: 'fast',
        messages: [
          { role: 'system', content: sistema },
          { role: 'user', content: pergunta },
        ],
      })
      texto = String((resp.choices[0] || {}).message ? resp.choices[0].message.content : '')
    } catch (errIa) {
      console.error('[ajuda] IA indisponível: ' + String(errIa).slice(0, 200))
      texto = ''
      fonte = 'base'
    }

    if (!texto.trim()) {
      texto = melhorTexto
        ? melhorTexto
        : 'Não encontrei essa resposta na base de ajuda desta tela. Veja a Central de Ajuda ou fale com o suporte.'
      fonte = 'base'
    }

    return e.json(200, {
      ok: true,
      tela: tela,
      tela_nome: nomeTela,
      versao_sistema: versao,
      resposta: texto,
      sugestao: melhorPergunta || '',
      perguntas: perguntas.slice(0, 8),
      fonte: fonte,
    })
  },
  $apis.requireAuth(),
)
