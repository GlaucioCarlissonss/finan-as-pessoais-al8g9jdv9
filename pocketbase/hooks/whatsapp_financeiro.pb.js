/// Financeiro (81359) — POST /backend/v1/whatsapp/webhook (entrada pela Evolution).
///
/// Auth: header `apikey` == secret EVOLUTION_WEBHOOK_KEY. Sem secret -> 503.
/// Grava em lancamentos_user: user_id (dono da instância, nunca do corpo),
/// data, valor, tipo, descricao, pago=true, chave_externa='wa:<key.id>',
/// fonte='whatsapp'.
///
/// CONFIRMAÇÃO (05/12/2026): depois de gravar, responde ao titular na MESMA
/// instância via Evolution (POST /message/sendText/{instancia}). Se a resposta
/// falhar, o lançamento NÃO é desfeito — só vai para o log.
/// O que não virou lançamento recebe uma linha "⚠️" explicando o formato.
/// Aviso a número não autorizado sai uma vez por número por dia.
///
/// SEM LOOP: a confirmação sai pela API, então a Evolution devolve um evento
/// `send.message`. Ele é ignorado aqui (o hook só entra em messages.upsert) e,
/// como segunda trava, qualquer texto que comece com ✅/⚠️ também é ignorado —
/// em algumas versões do Baileys o que a própria instância envia chega como
/// messages.upsert com fromMe=true, e sem a trava a confirmação viraria
/// lançamento novo (R$ 41,00 duas vezes).
///
/// Idempotência: índice único parcial (user_id, chave_externa); reentrega devolve
/// 200 {duplicado:true} sem responder de novo.
///
/// JSVM: callbacks rodam em pool separado e NÃO enxergam funções de topo —
/// por isso todo auxiliar é declarado DENTRO do callback.
/// Corpo da requisição: e.requestInfo().body (e.request.body é ReadCloser).
/// Filtro de findRecordsByFilter vai LITERAL e escapado ({:x} não funciona).

routerAdd('POST', '/backend/v1/whatsapp/webhook', (e) => {
  var env = function (n) {
    try {
      return $os.getenv(n) || ''
    } catch (_) {
      return ''
    }
  }
  var aspas = function (v) {
    return String(v).replace(/\\/g, '\\\\').replace(/"/g, '\\"')
  }
  var pad2 = function (n) {
    return (n < 10 ? '0' : '') + n
  }
  var dataIso = function (a, m, d) {
    return a + '-' + pad2(m) + '-' + pad2(d) + ' 12:00:00.000Z'
  }
  // Dia de fechamento do cartão (0 = não cadastrado). Lido na hora da gravação:
  // o dono pode ter corrigido o fechamento entre o rascunho e o "ok".
  var fechamentoDe = function (cartaoId) {
    if (!cartaoId) return 0
    try {
      var c = $app.findRecordById('cartoes_fatura', cartaoId)
      return c.getInt('dia_fechamento') || 0
    } catch (_) {
      return 0
    }
  }
  // Competência (regra do dono, 08/12/2026): `data` é o 1º dia do mês da
  // fatura; compra feita depois do fechamento cai no mês seguinte.
  var competenciaIso = function (dataConsumo, fechamento) {
    var s = String(dataConsumo)
    var ano = parseInt(s.slice(0, 4), 10)
    var mes = parseInt(s.slice(5, 7), 10)
    var dia = parseInt(s.slice(8, 10), 10)
    if (!ano || !mes || !dia) return s
    if (fechamento >= 1 && dia > fechamento) {
      mes += 1
      if (mes > 12) {
        mes = 1
        ano += 1
      }
    }
    return ano + '-' + pad2(mes) + '-01 12:00:00.000Z'
  }
  // 41 -> "R$ 41,00"; 1234567.5 -> "R$ 1.234.567,50"
  var brl = function (v) {
    var n = Math.round(Number(v) * 100) / 100
    var p = n.toFixed(2).split('.')
    var inteiro = p[0]
    var out = ''
    var cont = 0
    for (var i = inteiro.length - 1; i >= 0; i--) {
      out = inteiro.charAt(i) + out
      cont++
      if (cont % 3 === 0 && i > 0) out = '.' + out
    }
    return 'R$ ' + out + ',' + p[1]
  }
  var numero = function (bruto) {
    var s = String(bruto).replace(/[^\d.,]/g, '')
    if (s === '') return null
    if (s.indexOf(',') >= 0) {
      s = s.replace(/\./g, '').replace(',', '.')
    } else if (s.indexOf('.') >= 0) {
      var p = s.split('.')
      if (p.length > 2 || p[p.length - 1].length === 3) s = s.replace(/\./g, '')
    }
    var n = parseFloat(s)
    if (isNaN(n) || n <= 0 || n >= 100000000) return null
    return Math.round(n * 100) / 100
  }
  var valores = function (texto) {
    var t = String(texto)
    t = t.replace(/\b\d{1,2}\/\d{1,2}(\/\d{2,4})?\b/g, ' ')
    t = t.replace(/\b\d{1,2}:\d{2}(:\d{2})?\b/g, ' ')
    t = t.replace(/\b\d{1,2}\s?h(\s?\d{2})?\b/gi, ' ')
    t = t.replace(/\(\d{2}\)\s?\d{4,5}[-\s]?\d{4}/g, ' ')
    t = t.replace(/\b\d{4,5}[-\s]\d{4}\b/g, ' ')
    t = t.replace(/\b\d{10,13}\b/g, ' ')
    t = t.replace(/\b(19|20)\d{2}\b/g, ' ')
    var achados = []
    var re = /\d+(?:[.,]\d+)*/g
    var m
    while ((m = re.exec(t)) !== null) {
      // Número colado a letra não é valor: "PROVA-E2E-1796" tem um '2' no meio
      // da palavra e isso virava "dois valores" (achado na prova de 06/12).
      var antes = m.index > 0 ? t.charAt(m.index - 1) : ' '
      var depois = m.index + m[0].length < t.length ? t.charAt(m.index + m[0].length) : ' '
      if (/[A-Za-zÀ-ÿ]/.test(antes) || /[A-Za-zÀ-ÿ]/.test(depois)) continue
      var n = numero(m[0])
      if (n !== null) achados.push(n)
    }
    return achados
  }
  // RECEITA: vocabulário amplo. "INSS", "aposentadoria", "13º", "benefício",
  // "PIX recebido", "vale", "auxílio", "entrou", "recebi" — sem isto o
  // lançamento de receita virava despesa e não havia como corrigir conversando.
  var ehReceita = function (texto) {
    return /\b(recebi|recebido|receita|entrou|caiu|sal[aá]rio|pagaram|depositaram|reembolso|estorno|vendi|venda|inss|aposentadoria|benef[ií]cio|aux[ií]lio|13[ºo°]|d[eé]cimo|pix recebido|transferência recebida|vale|rendimento|juros recebidos|juros de rendimento|dividendo|lucro|reembolsaram)\b/i.test(
      String(texto),
    )
  }
  // "receita e não despesa", "era receita", "troca para receita" — correção
  // explícita do tipo, que antes caía na busca de categoria.
  // Sentido da correção. "receita e não despesa" cita AS DUAS palavras: antes
  // era lido como despesa (= nenhuma mudança), caía na busca de categoria e o
  // rascunho era APAGADO. Quem decide é o que vem depois do "não".
  var ehCorrecaoReceita = function (texto) {
    var t = String(texto)
    if (/\bn[ãa]o\s+(é\s+|e\s+)?(despesa|sa[ií]da|gasto)\b/i.test(t)) return true
    if (/\bn[ãa]o\s+(é\s+|e\s+)?(receita|entrada)\b/i.test(t)) return false
    return /\b(receita|entrada)\b/i.test(t)
  }
  var ehCorrecaoDespesa = function (texto) {
    var t = String(texto)
    if (/\bn[ãa]o\s+(é\s+|e\s+)?(receita|entrada)\b/i.test(t)) return true
    if (/\bn[ãa]o\s+(é\s+|e\s+)?(despesa|sa[ií]da|gasto)\b/i.test(t)) return false
    return /\b(despesa|sa[ií]da|gasto)\b/i.test(t)
  }
  var ehPedidoDeCorrecao = function (texto) {
    return /\b(receita|entrada|despesa|sa[ií]da|gasto)\b/i.test(String(texto))
  }
  var descricao = function (texto) {
    var t = String(texto).replace(/R\$/gi, ' ').replace(/reais/gi, ' ')
    // Tira o VALOR do texto: "uber 18,90" vira "uber". Sem isso a lista
    // mostra o número duas vezes e fica feio.
    t = t.replace(/\d+(?:[.,]\d+)*/g, ' ')
    t = t.replace(/\s+/g, ' ').trim()
    // "registre 105 do botijão no cartão Itaú" -> "botijão"
    t = t.replace(/^\s*(registre|registra|registrar|lan[cç]e|lancar|anote|anotar|coloque)\s+/i, '')
    t = t.replace(/\b(no|na|do|da)\s+cart[aã]o\b.*$/i, '')
    t = t.replace(/\bno\s+(cr[eé]dito|d[eé]bito)\b/gi, '')
    t = t.replace(/\s+/g, ' ').trim()
    return (t === '' ? 'Lançamento via WhatsApp' : t).slice(0, 140)
  }
  // Cartão citado na frase: "no cartão Itaú". Procura pelo nome do cartão
  // dentro do texto, sem confundir "cartão" sozinho.
  var cartaoDe = function (uid, texto) {
    var alvo = String(texto).toLowerCase()
    if (alvo.indexOf('cart') < 0) return null
    try {
      // A tela e o lançamento usam cartoes_fatura; 'cartoes' é a coleção legada
      // e não serve como relação (erro de 06/12: "Failed to find all relation
      // records" e o lançamento inteiro falhava).
      var cs = $app.findRecordsByFilter(
        'cartoes_fatura',
        'user_id = "' + aspas(uid) + '"',
        'nome',
        100,
        0,
      )
      var melhor = null
      var melhorTam = 0
      for (var i = 0; i < cs.length; i++) {
        var nome = String(cs[i].getString('nome') || '')
        var curto = nome.replace(/^cart[aã]o\s+/i, '').toLowerCase()
        if (curto.length >= 3 && alvo.indexOf(curto) >= 0 && curto.length > melhorTam) {
          melhor = { id: cs[i].id, nome: nome }
          melhorTam = curto.length
        }
      }
      return melhor
    } catch (_) {
      return null
    }
  }
  // TRANSCRIÇÃO DE ÁUDIO. O Whisper roda na VPS (modelo small, CPU). O áudio
  // vem em base64 pela Evolution e vai para a ponte, que repassa ao Whisper.
  // Medido 06/12: áudio real de 10s transcrito com sucesso.
  // Falha aqui NUNCA derruba o lançamento: devolve '' e o fluxo segue.
  var transcrever = function (idMsg, instancia, jidAudio) {
    var urlEv = env('EVOLUTION_API_URL').replace(/\/+$/, '')
    var keyEv = env('EVOLUTION_API_KEY')
    var ponte = env('WHISPER_PONTE_URL')
    if (!urlEv || !keyEv || !ponte) {
      console.error('[whatsapp-fin] transcricao sem config: ponte=' + (ponte ? 'ok' : 'ausente'))
      return ''
    }
    var b64 = ''
    try {
      var r1 = $http.send({
        url: urlEv + '/chat/getBase64FromMediaMessage/' + instancia,
        method: 'POST',
        headers: { 'Content-Type': 'application/json', apikey: keyEv },
        body: JSON.stringify({
          message: { key: { id: idMsg, remoteJid: jidAudio } },
          convertToMp4: false,
        }),
        timeout: 60,
      })
      if (r1.statusCode >= 400) {
        console.error('[whatsapp-fin] baixar audio HTTP ' + r1.statusCode)
        return ''
      }
      b64 = String((r1.json || {}).base64 || '')
    } catch (err) {
      console.error('[whatsapp-fin] baixar audio: ' + String(err))
      return ''
    }
    if (!b64) return ''
    try {
      var r2 = $http.send({
        url: ponte,
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ file_b64: b64, language: 'pt', filename: 'audio.ogg' }),
        timeout: 180,
      })
      if (r2.statusCode >= 400) {
        console.error('[whatsapp-fin] ponte HTTP ' + r2.statusCode)
        return ''
      }
      return String((r2.json || {}).text || '').trim()
    } catch (err) {
      console.error('[whatsapp-fin] transcrever: ' + String(err))
      return ''
    }
  }

  var textoDe = function (msg) {
    if (!msg) return ''
    var t = msg.conversation || ''
    if (!t && msg.extendedTextMessage) t = msg.extendedTextMessage.text || ''
    if (!t && msg.imageMessage) t = msg.imageMessage.caption || '[foto]'
    if (!t && msg.documentMessage) t = msg.documentMessage.caption || '[documento]'
    if (!t && msg.audioMessage) t = '[áudio: sem transcrição]'
    if (!t && msg.videoMessage) t = msg.videoMessage.caption || '[vídeo]'
    if (!t && msg.stickerMessage) t = '[figurinha]'
    // CATÁLOGO / RESPOSTA INTERATIVA (12/12/2026): pedido do catálogo e resposta
    // de lista/botão não chegavam aqui e a mensagem era descartada. Estes são
    // os formatos do fluxo de registro.
    if (!t && msg.orderMessage) {
      var prods = msg.orderMessage.productItems || []
      var nomesCat = []
      for (var ip = 0; ip < prods.length; ip++) {
        if (prods[ip] && prods[ip].productId) nomesCat.push(String(prods[ip].productId))
      }
      t = String(msg.orderMessage.orderText || msg.orderMessage.message || 'pedido do catalogo')
    }
    if (!t && msg.listResponseMessage) {
      var lr = msg.listResponseMessage
      t = String(lr.title || (lr.singleSelectReply && lr.singleSelectReply.selectedRowId) || '')
    }
    if (!t && msg.buttonsResponseMessage) {
      t = String(
        msg.buttonsResponseMessage.selectedDisplayText ||
          msg.buttonsResponseMessage.selectedButtonId ||
          '',
      )
    }
    if (!t && msg.templateButtonReplyMessage) {
      t = String(msg.templateButtonReplyMessage.selectedDisplayText || '')
    }
    if (!t && msg.interactiveResponseMessage) {
      var ir = msg.interactiveResponseMessage
      t = String(
        (ir.nativeFlowResponseMessage && ir.nativeFlowResponseMessage.name) ||
          (ir.body && ir.body.text) ||
          '',
      )
    }
    return String(t || '')
  }
  // FUSO: o app roda em UTC. Às 22:56 em João Pessoa já é 01:56 UTC do dia
  // seguinte — o print de 07/12 22:56 saiu com data 08/12. O Brasil não tem mais
  // horário de verão desde 2019, então America/Sao_Paulo é UTC-3 fixo.
  var deslocaBrt = function (d) {
    return new Date(d.getTime() - 3 * 60 * 60 * 1000)
  }
  var dataDe = function (texto, tsBruto) {
    var m = String(texto).match(/\b(\d{1,2})\/(\d{1,2})(?:\/(\d{2,4}))?\b/)
    var base = deslocaBrt(new Date())
    var ts = parseInt(tsBruto, 10)
    if (!isNaN(ts) && ts > 1000000000) base = deslocaBrt(new Date(ts * 1000))
    var ano = base.getUTCFullYear()
    if (m) {
      var d = parseInt(m[1], 10)
      var mo = parseInt(m[2], 10)
      var an = m[3] ? parseInt(m[3], 10) : 0
      if (an > 0) ano = an < 100 ? 2000 + an : an
      if (d >= 1 && d <= 31 && mo >= 1 && mo <= 12) {
        if (d <= new Date(Date.UTC(ano, mo, 0)).getUTCDate()) return dataIso(ano, mo, d)
      }
    }
    return dataIso(base.getUTCFullYear(), base.getUTCMonth() + 1, base.getUTCDate())
  }
  var donoDe = function (instancia) {
    var mapa = {}
    var bruto = env('WHATSAPP_FIN_USUARIOS')
    if (bruto) {
      try {
        mapa = JSON.parse(bruto)
      } catch (_) {
        mapa = {}
      }
    }
    // Só o mapa explícito decide de quem é a mensagem. Sem mapa o webhook NÃO
    // grava: a versão anterior usava "primeiro usuário do banco" e gravou na
    // conta errada (teste@financas.app) em vez da conta com a base.
    var email = mapa[instancia] || ''
    if (!email) return null
    try {
      return $app.findAuthRecordByEmail('users', email)
    } catch (_) {
      return null
    }
  }
  var contaDe = function (uid) {
    var cs = $app.findRecordsByFilter('contas', 'user_id = "' + aspas(uid) + '"', 'created', 1, 0)
    return cs.length > 0 ? cs[0].id : ''
  }
  // minúsculas, sem acento, sem pontuação, espaço simples
  var normalizar = function (s) {
    var t = String(s || '')
      .toLowerCase()
      .replace(/[áàâãä]/g, 'a')
      .replace(/[éèêë]/g, 'e')
      .replace(/[íìîï]/g, 'i')
      .replace(/[óòôõö]/g, 'o')
      .replace(/[úùûü]/g, 'u')
      .replace(/[ç]/g, 'c')
      .replace(/[^a-z0-9\s]/g, ' ')
      .replace(/\s+/g, ' ')
      .trim()
    return t
  }
  // Singular grosseiro: só tira o S/EIS final (Restaurantes -> restaurante,
  // Mercados -> mercado). Não mexe em palavras curtas.
  var singularDe = function (s) {
    var t = String(s)
    if (t.length < 5) return t
    if (/eis$/.test(t)) return t.slice(0, -3) + 'el'
    if (/ns$/.test(t)) return t.slice(0, -2) + 'm'
    if (/[aeiou]s$/.test(t)) return t.slice(0, -1)
    return t
  }
  // Nomes que o dono usa e que a base guarda no plural/diferente.
  var ALIAS_CATEGORIA = {
    restaurante: ['restaurantes', 'alimentacao', 'lazer'],
    lanche: ['restaurantes', 'alimentacao'],
    almoco: ['restaurantes', 'alimentacao'],
    jantar: ['restaurantes', 'alimentacao'],
    cafe: ['padaria', 'restaurantes', 'alimentacao'],
    pao: ['padaria', 'mercado'],
    padoca: ['padaria'],
    mercado: ['mercado', 'supermercado', 'mercado carrefour'],
    supermercado: ['supermercado', 'mercado'],
    gasolina: ['combustivel', 'transporte'],
    combustivel: ['combustivel'],
    uber: ['uber', 'transporte'],
    taxi: ['uber', 'transporte'],
    onibus: ['onibus e metro', 'transporte'],
    metro: ['onibus e metro', 'transporte'],
    remedio: ['farmacia', 'saude'],
    farmacia: ['farmacia', 'saude'],
    roupa: ['roupas e calcados', 'compras'],
    presente: ['presentes e brinquedos', 'compras'],
    luz: ['energia', 'energia eletrica'],
    agua: ['agua'],
    internet: ['internet'],
    telefone: ['telefonia e debitos avulsos'],
    aluguel: ['aluguel', 'moradia'],
    condominio: ['condominio', 'moradia'],
    academia: ['academia e esportes', 'saude'],
    escola: ['escola das filhas', 'educacao'],
    faculdade: ['faculdade fies', 'educacao'],
    curso: ['cursos', 'educacao'],
    saude: ['saude', 'plano de saude'],
    cinema: ['lazer', 'passeios'],
    viagem: ['passeios', 'lazer'],
    salario: ['salario'],
    inss: ['inss', 'aposentadoria'],
    aposentadoria: ['aposentadoria', 'inss'],
    reembolso: ['reembolso'],
    estorno: ['reembolso'],
    venda: ['venda'],
    pix: ['transferencia recebida', 'outras receitas'],
  }
  /**
   * Acha a categoria do tipo pedido.
   * `estrito=true` -> só casa EXATO (o que ele digitou == nome da categoria).
   * Ordem quando não é estrito: nome exato > contém o nome > singular/plural >
   * alias. Devolve '' quando não acha nada.
   */
  var categoriaDe = function (uid, texto, tipo, estrito) {
    var cats = []
    try {
      cats = $app.findRecordsByFilter(
        'categorias_user',
        'user_id = "' + aspas(uid) + '" && tipo = "' + aspas(tipo) + '"',
        'ordem',
        300,
        0,
      )
    } catch (_) {
      return ''
    }
    if (!cats.length) return ''
    var alvo = normalizar(texto)
    if (alvo === '') return ''
    var porNome = {}
    var nomes = []
    for (var i = 0; i < cats.length; i++) {
      var nome = String(cats[i].getString('nome') || '')
      var chave = normalizar(nome)
      if (chave === '') continue
      if (porNome[chave] === undefined) {
        porNome[chave] = cats[i].id
        nomes.push(chave)
      }
    }
    // 1. nome exato (o que ele digitou é o nome inteiro)
    if (porNome[alvo] !== undefined) return porNome[alvo]
    if (estrito) return ''
    // 2. o texto contém o nome da categoria inteiro ("mercado carrefour 30")
    var melhor = ''
    var melhorTam = 0
    for (var j = 0; j < nomes.length; j++) {
      var n = nomes[j]
      if (n.length >= 3 && alvo.indexOf(n) >= 0 && n.length > melhorTam) {
        melhor = porNome[n]
        melhorTam = n.length
      }
    }
    if (melhor) return melhor
    // 3. o texto é singular/plural do nome ("Restaurante" -> "Restaurantes")
    var alvoSing = singularDe(alvo)
    for (var k = 0; k < nomes.length; k++) {
      if (singularDe(nomes[k]) === alvoSing) return porNome[nomes[k]]
    }
    // 4. alias conhecido
    var lista = ALIAS_CATEGORIA[alvoSing] || ALIAS_CATEGORIA[alvo] || []
    for (var l = 0; l < lista.length; l++) {
      var ax = normalizar(lista[l])
      if (porNome[ax] !== undefined) return porNome[ax]
      for (var m = 0; m < nomes.length; m++) {
        if (singularDe(nomes[m]) === singularDe(ax)) return porNome[nomes[m]]
      }
    }
    return ''
  }
  /**
   * CRIA CATEGORIA pelo WhatsApp (pedido do dono, 14/12/2026).
   *
   * Print de 13/12 14:52: ele mandou *Caridade* (a resposta à pergunta da
   * categoria), o bot ficou em SILÊNCIO; mandou *Crie a categoria caridade* e o
   * bot ficou em silêncio outra vez. A conversa morreu com o rascunho preso e
   * nada registrado.
   *
   * Duas causas:
   *   1. não existia caminho de criação pelo WhatsApp — só dava pela tela;
   *   2. com rascunho aberto, o que não casava com categoria caía no SILÊNCIO
   *      (portão de 12/12/2026, criado para "quanto gastei?" não virar resposta
   *      de categoria). O portão acertou o alvo errado: calou também a resposta
   *      legítima de quem está sendo perguntado.
   *
   * Regras da criação:
   *   · só com rascunho aberto (é resposta à pergunta da categoria, não comando
   *     solto no vazio);
   *   · o nome vem limpo do prefixo ("Crie a categoria X", "cria categoria X",
   *     "nova categoria X") ou é a própria palavra dita;
   *   · se já existir (exata ou singular/plural), usa a existente e avisa —
   *     nunca cria duplicata;
   *   · a categoria nasce com o tipo do rascunho (despesa vira despesa) e cor
   *     neutra; depois ele troca a cor na tela, se quiser.
   *
   * Devolve { id, nome, criada } ou null quando não era criação.
   */
  var criarCategoria = function (uid, dito, tipo) {
    var bruto = String(dito || '').trim()
    if (bruto === '') return null
    var m = bruto.match(
      /^(?:crie|cria|criar|cadastre|cadastra|cadastrar|adicione|adiciona|adicionar|acrescente|acrescenta|acrescentar|inclua|inclui|incluir|coloque|coloca|colocar|nova|novo)\s+(?:a\s+|uma\s+|o\s+|um\s+)?(?:nova\s+)?categoria\s+(?:de\s+|para\s+)?(.+)$/i,
    )
    if (!m) return null
    var resto = String(m[1] || '')
    /* TIPO declarado no proprio pedido: "categoria de despesa dizimo". Sem
       isto o nome nascia "Despesa dízimo" e a categoria ia para o tipo padrao
       errado — provado em teste, 14/12/2026. */
    var tipoDito = null
    var mt = resto.match(/^(despesa|receita|entrada|ganho|gasto)\s+(.+)$/i)
    if (mt) {
      tipoDito = /^(receita|entrada|ganho)$/i.test(mt[1]) ? 'receita' : 'despesa'
      resto = mt[2]
    }
    var nome = resto
      .replace(/[.!?]+$/g, '')
      .replace(/^["'“”\s]+|["'“”\s]+$/g, '')
      .trim()
    if (nome === '') return null
    // Nome curto e sem cara de frase: até 40 caracteres e no máximo 4 palavras.
    nome = nome.slice(0, 40)
    if (nome.split(/\s+/).length > 4) return null
    // Capitaliza a primeira letra: "caridade" -> "Caridade".
    nome = nome.charAt(0).toUpperCase() + nome.slice(1)

    // Já existe? Então usa e avisa — criar duplicata é pior que reutilizar.
    var ja = categoriaDe(uid, nome, tipo, true)
    if (ja) {
      var nomeJa = nome
      try {
        nomeJa = String($app.findRecordById('categorias_user', ja).getString('nome'))
      } catch (_) {}
      return { id: ja, nome: nomeJa, criada: false }
    }
    // singular/plural também conta como existente ("Caridades" já?).
    var porSingular = categoriaDe(uid, nome, tipo)
    if (porSingular) {
      var nomeS = nome
      try {
        nomeS = String($app.findRecordById('categorias_user', porSingular).getString('nome'))
      } catch (_) {}
      return { id: porSingular, nome: nomeS, criada: false }
    }

    try {
      var col = $app.findCollectionByNameOrId('categorias_user')
      var r = new Record(col)
      r.set('user_id', uid)
      // A coleção pode ter 'nome' ou 'descricao' dependendo da versão do schema;
      // tenta o campo que a coleção realmente tem.
      if (col.fields.getByName('nome')) r.set('nome', nome)
      else r.set('descricao', nome)
      r.set('tipo', tipo)
      if (col.fields.getByName('cor')) r.set('cor', '#64748b')
      if (col.fields.getByName('icone')) r.set('icone', '🏷️')
      if (col.fields.getByName('ordem')) r.set('ordem', 500)
      $app.save(r)
      return { id: r.id, nome: nome, criada: true }
    } catch (err) {
      console.error('[whatsapp-fin] criar categoria: ' + String(err))
      return null
    }
  }
  // Lista curta das categorias do tipo, para mostrar a ele o que existe.
  var categoriasDo = function (uid, tipo, limite) {
    var nomes = []
    try {
      var cs = $app.findRecordsByFilter(
        'categorias_user',
        'user_id = "' + aspas(uid) + '" && tipo = "' + aspas(tipo) + '"',
        'nome',
        200,
        0,
      )
      for (var i = 0; i < cs.length; i++) {
        var n = String(cs[i].getString('nome') || '').trim()
        if (n && nomes.indexOf(n) < 0) nomes.push(n)
      }
    } catch (_) {}
    return nomes.slice(0, limite || 12)
  }
  var registrar = function (uid, inst, tel, txt, idMsg, status, motivo, lanc, val, dt, tp) {
    try {
      var r = new Record($app.findCollectionByNameOrId('entradas_whatsapp'))
      r.set('user_id', uid)
      r.set('instancia', String(inst || '').slice(0, 80))
      r.set('telefone', String(tel || '').slice(0, 30))
      r.set('texto', String(txt || '').slice(0, 1000))
      r.set('evolution_id', String(idMsg || '').slice(0, 120))
      r.set('status', status)
      if (motivo) r.set('motivo', String(motivo).slice(0, 200))
      if (lanc) r.set('lancamento_id', String(lanc).slice(0, 20))
      if (typeof val === 'number') r.set('valor_interpretado', val)
      if (dt) r.set('data_interpretada', dt)
      if (tp) r.set('tipo_interpretado', tp)
      $app.save(r)
    } catch (err) {
      console.error('[whatsapp-fin] entradas_whatsapp: ' + String(err))
    }
  }
  // Responde na MESMA instância, ao número que mandou a mensagem.
  // Nunca lança: falha aqui não desfaz o lançamento.
  var responder = function (inst, telefone, texto) {
    var url = env('EVOLUTION_API_URL').replace(/\/+$/, '')
    var key = env('EVOLUTION_API_KEY')
    if (!url || !key) {
      console.error(
        '[whatsapp-fin] confirmacao nao enviada: EVOLUTION_API_URL/EVOLUTION_API_KEY ausentes',
      )
      return false
    }
    try {
      var res = $http.send({
        url: url + '/message/sendText/' + encodeURIComponent(inst),
        method: 'POST',
        headers: { 'Content-Type': 'application/json', apikey: key },
        body: JSON.stringify({ number: String(telefone), text: String(texto) }),
        timeout: 20,
      })
      if (res.statusCode >= 400) {
        console.error(
          '[whatsapp-fin] confirmacao recusada HTTP ' +
            res.statusCode +
            ' inst=' +
            inst +
            ' corpo=' +
            String(res.raw || '').slice(0, 300),
        )
        return false
      }
      return true
    } catch (err) {
      console.error('[whatsapp-fin] confirmacao falhou: ' + String(err))
      return false
    }
  }

  var chave = env('EVOLUTION_WEBHOOK_KEY')
  if (!chave) {
    return e.json(503, { ok: false, erro: 'nao_configurado' })
  }
  var recebida = ''
  try {
    recebida = e.request.header.get('apikey') || ''
  } catch (_) {
    recebida = ''
  }
  if (!recebida || recebida !== chave) {
    return e.json(401, { ok: false, erro: 'Webhook não autorizado.' })
  }

  var dados = {}
  try {
    var info = e.requestInfo()
    dados = (info && info.body) || {}
  } catch (_) {
    dados = {}
  }
  var evento = String(dados.event || '')
  // (2) SEM DUPLICAR AVISO: a resposta sai pela API e a Evolution devolve
  // `send.message`. Esse evento nunca vira resposta — só messages.upsert entra.
  if (evento.indexOf('messages.upsert') !== 0) {
    if (evento.indexOf('send.message') === 0 || evento.indexOf('send_message') === 0) {
      return e.json(200, { ok: true, ignorado: 'send.message (eco da confirmação)' })
    }
    return e.json(200, { ok: true, ignorado: evento || '(sem evento)' })
  }
  var instancia = String(dados.instance || dados.instanceName || '')
  var k = (dados.data && dados.data.key) || {}
  var remetente = String(k.remoteJid || '')
  if (!remetente || remetente.indexOf('@g.us') > 0 || remetente.indexOf('@status') === 0) {
    return e.json(200, { ok: true, ignorado: 'grupo ou status' })
  }
  // @lid: o WhatsApp novo esconde o número atrás de um identificador interno
  // (@lid) e o número de verdade vem em remoteJidAlt. Enviar para o lid falha
  // ou cai no lugar errado — por isso whitelist, registro e confirmação usam
  // remetenteEfetivo, nunca o @lid cru.
  var remetenteEfetivo = remetente
  if (remetente.indexOf('@lid') > 0 && k.remoteJidAlt) {
    remetenteEfetivo = String(k.remoteJidAlt)
  }
  // Sem número real não há para onde responder: o lançamento entra e a
  // confirmação é pulada (fica no log e na resposta).
  var numeroReal = remetenteEfetivo.indexOf('@lid') < 0
  // O titular falando consigo mesmo: fromMe=true é a forma principal de uso
  // (o dono manda "padaria 32,50" do próprio celular). Antes isso era
  // descartado e o desenho aprovado em 05/12 não funcionava.
  // De quem é a instância — resolvido ANTES da trava de número, porque o aviso
  // de "não autorizado" precisa de um dono para ser registrado e cobrado.
  // Terceiro só entra se o telefone estiver na whitelist da instância.
  var dono = donoDe(instancia)
  if (!dono) {
    return e.json(200, { ok: false, ignorado: 'sem_usuario_dono' })
  }
  var uid = dono.id
  // ========================================================================
  // FATURA DE CARTÃO (ordem do dono, 07/12/2026)
  //   ele manda "registre todos os itens da fatura" e o PDF em seguida;
  //   o fluxo lê, MONTA A PROJEÇÃO e mostra antes de gravar.
  //   Parcelada em 10 com a parcela 5 nesta fatura → lança a 5 e as 5 futuras.
  //
  //   Arquitetura decidida por medição (07/12, fatura Nubank real):
  //   o LLM de visão (qwen2.5vl:3b) gastou 279 s e errou valores por 100x
  //   (R$ 1.999,77 no lugar de R$ 42,49). Para dinheiro não serve.
  //   O texto do PDF fecha centavo a centavo com o total impresso em 0,02 s,
  //   e essa igualdade é a prova de leitura — vale mais que qualquer LLM.
  // ========================================================================
  var PEDIDO_FATURA = function (t) {
    var n = normalizar(t)
    return (
      n.indexOf('fatura') >= 0 &&
      /(registre|registra|registrar|lance|lancar|leia|ler|importe|importar|processe|processar|analise|analisar|confira)/.test(
        n,
      )
    )
  }
  var lerFaturaNaVps = function (b64, nomeArquivo) {
    var base = env('FATURA_LEITOR_URL').replace(/\/+$/, '')
    if (!base) return { ok: false, erro: 'leitor_nao_configurado' }
    try {
      var r = $http.send({
        url: base + '/ler',
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-token': env('FATURA_TOKEN') },
        body: JSON.stringify({ arquivo: nomeArquivo || 'fatura.pdf', b64: b64 }),
        timeout: 150,
      })
      if (r.statusCode >= 400) {
        return {
          ok: false,
          erro: 'leitor_http_' + r.statusCode,
          detalhe: String(r.raw || '').slice(0, 300),
        }
      }
      return r.json || {}
    } catch (err) {
      return { ok: false, erro: 'leitor_falhou', detalhe: String(err).slice(0, 300) }
    }
  }
  var textoFatura = function (res, cartaoNome) {
    var f = res.fatura || {}
    var s = res.resumo || {}
    var out = '🧾 *Fatura ' + pad2(f.mes || 0) + '/' + (f.ano || '') + '*'
    if (cartaoNome) out += ' — ' + cartaoNome
    out +=
      '\n\n✅ *Leitura conferida:* ' +
      (res.compras || []).length +
      ' compras, ' +
      brl(res.soma_compras)
    out += '\n   bate com o total impresso na fatura (' + brl(res.total_impresso) + ')\n'
    if (res.estornos && res.estornos.length) {
      var tE = 0
      for (var ie = 0; ie < res.estornos.length; ie++) tE += res.estornos[ie].valor
      out += '↩️ Estornos: ' + brl(tE) + '\n'
      out += '💰 Líquido da fatura: ' + brl(res.liquido_do_mes) + '\n'
    }
    if (res.pagamentos && res.pagamentos.length) {
      out += '🚫 Pagamento de fatura anterior fica fora (já quitado)\n'
    }
    out += '\n📅 *O que será lançado:*\n'
    out += '• Nesta fatura: ' + brl(s.do_mes) + '\n'
    var chaves = []
    var pm = s.por_mes || {}
    for (var k in pm) if (pm.hasOwnProperty(k)) chaves.push(k)
    chaves.sort()
    if (chaves.length > 1) {
      out += '• Futuros em ' + (chaves.length - 1) + ' meses: ' + brl(s.futuros) + '\n'
      out += '\n*Por mês:*\n'
      for (var j = 0; j < chaves.length; j++) {
        out +=
          '  ' +
          chaves[j].slice(5, 7) +
          '/' +
          chaves[j].slice(0, 4) +
          ' — ' +
          brl(pm[chaves[j]]) +
          '\n'
      }
    }
    out += '\n📦 Total projetado: ' + brl(s.total) + ' em ' + chaves.length + ' meses'
    out += '\n\n✅ *ok* para lançar tudo\n🗑️ *cancela* descarta'
    return out
  }

  var deCasa = k.fromMe === true
  // REGRA CENTRAL: este é o WhatsApp PESSOAL do dono. O bot só age em DOIS casos:
  //   1. mensagem que ele manda para SI MESMO (@lid que aponta para o próprio
  //      número da instância) -> é a "nota para mim mesmo", o fluxo aprovado;
  //   2. mensagem de um número autorizado no secret WHATSAPP_TELEFONES_PERMITIDOS.
  // Qualquer outra coisa (ele conversando com alguém, ou alguém escrevendo para
  // ele) é IGNORADA EM SILÊNCIO — nunca vira lançamento e nunca recebe resposta.
  // Sem esta trava, mandar "Bom dia, consegue mandar fotos e vídeos?" para uma
  // pessoa virava rascunho de lançamento e a pessoa recebia o texto do robô.
  var numeroDaInstancia = ''
  try {
    // O número do dono NÃO vem em connectionState (só traz state). A fonte é
    // fetchInstances, cada item com ownerJid="5583...@s.whatsapp.net".
    // Guardar em cache de 10 min evita uma chamada HTTP por mensagem.
    var cache = null
    try {
      cache = $app.findRecordsByFilter(
        'entradas_whatsapp',
        'evolution_id = "__dono_inst__"',
        '',
        1,
        0,
      )
    } catch (_) {}
    var quando = 0
    var numeroCache = ''
    if (cache && cache.length > 0) {
      numeroCache = cache[0].getString('texto') || ''
      try {
        quando = new Date(cache[0].getString('updated')).getTime()
      } catch (_) {
        quando = 0
      }
    }
    if (numeroCache && Date.now() - quando < 600000) {
      numeroDaInstancia = numeroCache
    } else {
      var lst = $http.send({
        url:
          ($os.getenv('EVOLUTION_API_URL') || '').replace(/\/+$/, '') + '/instance/fetchInstances',
        method: 'GET',
        headers: { apikey: $os.getenv('EVOLUTION_API_KEY') || '' },
        timeout: 15,
      })
      var arr = lst.json
      if (!Array.isArray(arr) && arr && arr.data) arr = arr.data
      if (Array.isArray(arr)) {
        for (var ii = 0; ii < arr.length; ii++) {
          var nm = String(arr[ii].name || arr[ii].instanceName || '')
          if (nm === instancia) {
            numeroDaInstancia = String(arr[ii].ownerJid || '').split('@')[0]
          }
        }
      }
    }
  } catch (err) {
    console.error('[whatsapp-fin] dono da instancia: ' + String(err))
  }
  var altLigado = String(k.remoteJidAlt || '').split('@')[0]
  var jidLigado = String(k.remoteJid || '')
  var numLigado = jidLigado.split('@')[0]
  var ehLid = jidLigado.indexOf('@lid') > 0
  // Conversa consigo mesmo tem três formas na Evolution: (1) veio com
  // remoteJidAlt, o caso normal do iPhone; (2) remoteJid é o próprio número;
  // (3) chat "Minhas notas" chega como @lid SEM alt — foi o caso do áudio das
  // 13:10, que a trava antiga barrava. Só o dono envia fromMe nesse formato.
  var deCasa =
    k.fromMe === true &&
    ((altLigado !== '' && altLigado === numeroDaInstancia) ||
      (numLigado !== '' && numLigado === numeroDaInstancia) ||
      (ehLid && altLigado === ''))

  if (!deCasa) {
    var listaPermitidos = env('WHATSAPP_TELEFONES_PERMITIDOS')
    var telefoneLigado = String(remetenteEfetivo).split('@')[0]
    var liberado = false
    var itensLista = listaPermitidos.split(',')
    for (var il = 0; il < itensLista.length; il++) {
      var digitos = String(itensLista[il]).replace(/[^0-9]/g, '')
      if (digitos !== '' && digitos === telefoneLigado) liberado = true
    }
    if (!liberado) {
      // NUNCA responder a terceiro. Este número é o WhatsApp pessoal do dono:
      // responder a quem escreve é vazar que existe um robô lendo a conversa
      // dele e já gerou constrangimento real (pessoa 558386152104 recebeu
      // "Este número não está autorizado" em 06/12 10:25, e "Bom dia, consegue
      // mandar fotos e vídeos?" 11:02). Silêncio total: só registra no log.
      console.error('[whatsapp-fin] numero nao autorizado (sem resposta): ' + telefoneLigado)
      return e.json(200, {
        ok: true,
        ignorado: 'numero nao autorizado',
        telefone: telefoneLigado,
        avisado: 'silencio',
      })
    }
  }
  var idMsg = String(k.id || '').replace(/[^A-Za-z0-9_.:\-]/g, '')
  if (!idMsg) {
    console.error('[whatsapp-fin] sem key.id — instancia=' + instancia)
    return e.json(200, { ok: true, ignorado: 'sem key.id' })
  }
  var tele = String(remetenteEfetivo).split('@')[0]
  var msgCarregado = (dados.data && dados.data.message) || {}
  var texto = textoDe(msgCarregado)
  if (texto === '') {
    return e.json(200, { ok: true, ignorado: 'sem texto' })
  }
  // (2) Segunda trava contra loop: o que a própria instância escreveu começa
  // com ✅/⚠️. Em algumas versões do Baileys a mensagem enviada volta como
  // messages.upsert com fromMe=true; sem esta trava ela viraria lançamento.
  var inicio = String(texto).replace(/^\s+/, '')
  if (inicio.indexOf('✅') === 0 || inicio.indexOf('⚠') === 0) {
    return e.json(200, { ok: true, ignorado: 'eco da nossa confirmacao' })
  }

  // ---- CATÁLOGO (12/12/2026): o ÚNICO fluxo que o dono quer que responda ----
  // Pedido feito pelo catálogo chega como orderMessage. O total vem em
  // `totalAmount1000` (milésimos) e o texto em `message`/`text`. Aqui só
  // CAPTURO: o rascunho é montado adiante, no mesmo formato do fluxo normal,
  // e nada é gravado sem o *ok* dele. Sem total no payload não há valor — não
  // invento: fica no log e o bot não responde.
  var catalogo = null
  if (msgCarregado && msgCarregado.orderMessage) {
    var om = msgCarregado.orderMessage
    var orderTxt = String(om.message || om.text || om.orderTitle || '').trim()
    var totalMil = Number(om.totalAmount1000 || 0)
    var valorCat = totalMil > 0 ? totalMil / 1000 : 0
    if (orderTxt !== '' && valorCat > 0) {
      catalogo = {
        texto: orderTxt.replace(/\s+/g, ' ').slice(0, 140),
        valor: Math.round(valorCat * 100) / 100,
      }
    } else {
      registrar(
        uid,
        instancia,
        tele,
        orderTxt || '[catalogo]',
        idMsg,
        'ignorado',
        'catalogo sem texto ou sem total',
      )
      return e.json(200, { ok: true, ignorado: 'catalogo_sem_total', respostas: 0 })
    }
  }

  var chaveExt = 'wa:' + idMsg

  var ja = $app.findRecordsByFilter(
    'lancamentos_user',
    'user_id = "' + aspas(uid) + '" && chave_externa = "' + aspas(chaveExt) + '"',
    '',
    1,
    0,
  )
  if (ja.length > 0) {
    // Reentrega: devolve sem gravar e sem responder de novo.
    return e.json(200, { ok: true, duplicado: true, id: ja[0].id })
  }

  // ==========================================================================
  // CONVERSA EM ETAPAS (ordem do dono, 06/12/2026)
  //   1. chega "padaria 32,50" -> monta RASCUNHO e devolve o que entendeu
  //   2. falta campo -> pergunta (uma por vez)
  //   3. completo -> pede autorização
  //   4. só grava com ok/sim/confirmo
  // Estado em entradas_whatsapp (status rascunho|aguardando_ok, texto=RASCUNHO:{json})
  // ==========================================================================
  var PREFIXO = 'RASCUNHO:'
  var txtLimpo = String(texto).trim()
  // Verbo de registro: "registre...", "lance...". Usado duas vezes — no gatilho
  // e para não confundir um lançamento novo com o nome de uma categoria.
  var ehComandoDeRegistro = function (t) {
    return /^\s*(registre|registra|registrar|registrei|lan[cç]a|lan[cç]ar|lance|lan[cç]ou|anota|anote|anotar|gastei|gastou|paguei|pagou|comprei|comprou|recebi|recebeu|entrou|caiu|coloque|bota|adiciona)\b/i.test(
      String(t),
    )
  }
  // PERGUNTA (12/12/2026): pedido do dono — "ele tem respondido a qualquer
  // pergunta". Mensagem interrogativa nunca abre rascunho nem é lida como
  // categoria, mesmo começando por verbo ("gastei quanto no mercado?").
  var ehPergunta = function (t) {
    var n = normalizar(t)
    if (n === '') return false
    if (/\?\s*$/.test(String(t))) return true
    return /^(quanto|quantos|quantas|qual|quais|quando|onde|como|quem|por que|porque|pra que|sera que|tem como|voce sabe|me diz|me fala)\b/.test(
      n,
    )
  }
  var ehOk = /^(ok|okay|sim|confirmo|autorizo|pode|isso|correto|beleza)$/i.test(txtLimpo)
  // CANCELAMENTO (defeito medido em 09/12/2026: "Cancele" virava NOME DE
  // CATEGORIA e o rascunho ficava preso). A régua antiga era
  //   /^(cancela|cancelar|nao|não|esquece|deixa)$/i
  // e falhava em 8 de 12 formas naturais — "Cancele" (o imperativo, que é como
  // o dono escreve), "cancelar!", "cancele!", "cancelar tudo", "cancela isso",
  // "cancelo", "cancelamos".
  // Régua nova: normaliza (minúsculas, sem acento, sem pontuação) e aceita a
  // família do verbo — cancela/cancele/cancelo/cancelamos/cancelem/cancelar/
  // cancelando/cancelou/cancelado — seguida de um alvo opcional ("tudo",
  // "isso", "o pedido", "o rascunho"...). "cancelamento de assinatura" fica
  // de fora de propósito: ainda pode ser nome de categoria.
  var ehFamiliaCancelar = function (t) {
    return /^(cancele|cancela|cancelo|cancelamos|cancelem|cancelar|cancelando|cancelou|cancelado)\b/.test(
      normalizar(t),
    )
  }
  var ehCancelar = function (t) {
    var n = normalizar(t)
    if (n === '') return false
    var alvo =
      '(tudo|todos|todas|isso|isto|esse|essa|este|esta|ele|ela|o|a|os|as|meu|minha|meus|minhas|' +
      'pedido|rascunho|registro|lancamento|proposta|fatura|compra|inteiro|inteira|agora|ja|por|favor)'
    var re = new RegExp(
      '^(cancele|cancela|cancelo|cancelamos|cancelem|cancelar|cancelando|cancelou|cancelado)(\\s+' +
        alvo +
        ')*$',
    )
    if (re.test(n)) return true
    // Sobra de texto ("cancela o pedido inteiro mesmo") ainda é cancelamento:
    // começa com o verbo, não tem número e é curto. Nome de categoria não
    // começa com verbo.
    if (ehFamiliaCancelar(t) && !/\d/.test(n) && n.split(' ').length <= 6) return true
    return /^(nao|deixa|deixa pra la|deixa para la|esquece|esquece isso)$/.test(n)
  }

  var pendente = null
  try {
    var pnd = $app.findRecordsByFilter(
      'entradas_whatsapp',
      'user_id = "' +
        aspas(uid) +
        '" && instancia = "' +
        aspas(instancia) +
        '" && telefone = "' +
        aspas(tele) +
        '" && (status = "rascunho" || status = "aguardando_ok")',
      // 'created' e não '-created': medido 08/12, o PocketBase aqui devolve o
      // MAIS ANTIGO com '-created' — a proposta da fatura era lida como o
      // rascunho de espera e o 'ok' gravava NaN.
      'created',
      1,
      0,
    )
    if (pnd.length > 0) pendente = pnd[0]
  } catch (_) {}

  var lerRascunho = function (rec) {
    try {
      var t = String(rec.getString('texto') || '')
      if (t.indexOf(PREFIXO) !== 0) return null
      return JSON.parse(t.slice(PREFIXO.length))
    } catch (_) {
      return null
    }
  }
  var gravarRascunho = function (obj, status, rec) {
    var r = rec
    if (!r) {
      r = new Record($app.findCollectionByNameOrId('entradas_whatsapp'))
      r.set('user_id', uid)
      r.set('instancia', instancia)
      r.set('telefone', tele)
      r.set('evolution_id', '')
    }
    // SEM truncar: a proposta da fatura passa de 1000 chars e o JSON cortado
    // não faz parse — o 'ok' lia null e gravava NaN (medido 08/12).
    r.set('texto', PREFIXO + JSON.stringify(obj))
    r.set('status', status)
    try {
      $app.save(r)
    } catch (err) {
      console.error('[whatsapp-fin] rascunho: ' + String(err))
    }
    return r
  }
  var dataBr = function (iso) {
    var s = String(iso)
    return s.slice(8, 10) + '/' + s.slice(5, 7) + '/' + s.slice(0, 4)
  }
  var textoRascunho = function (dr, completo, uid) {
    var icone = dr.t === 'receita' ? '💰' : '💸'
    var linhas = []
    linhas.push(icone + ' *' + (dr.t === 'receita' ? 'Receita' : 'Despesa') + ':* ' + brl(dr.v))
    linhas.push('📝 ' + dr.ds)
    // Data no formato brasileiro, e o dia da semana junto: "08/12, segunda".
    var dias = ['domingo', 'segunda', 'terca', 'quarta', 'quinta', 'sexta', 'sabado']
    var db = dataBr(dr.d)
    var diaSem = ''
    try {
      var dtObj = new Date(dr.d)
      diaSem = dias[dtObj.getUTCDay()]
      diaSem = diaSem.replace('terca', 'terça').replace('sabado', 'sábado')
    } catch (_) {}
    linhas.push('📅 ' + db + (diaSem ? ', ' + diaSem : ''))
    linhas.push('🏷️ ' + (dr.cgn ? dr.cgn : '_falta a categoria_'))
    linhas.push('🏦 ' + (dr.ctn ? dr.ctn : '_sem conta_'))
    if (dr.crn) linhas.push('💳 ' + dr.crn)
    if (!completo) {
      // O que falta, em ordem de importância. Aqui só a categoria.
      var sugestoes = uid ? categoriasDo(uid, dr.t, 8) : []
      var bloco = '\n\n❓ *Falta a categoria.*'
      if (sugestoes.length) {
        bloco += '\nResponda com o nome de uma, ex.:\n'
        for (var i = 0; i < sugestoes.length; i++) bloco += '• ' + sugestoes[i] + '\n'
        bloco = bloco.replace(/\n$/, '')
      } else {
        bloco += '\nResponda com o nome de uma.'
      }
      bloco += '\n\n🗑️ *cancela* descarta'
      return '📋 *Confira:*\n\n' + linhas.join('\n') + bloco
    }
    return (
      '📋 *Confira antes de registrar:*\n\n' +
      linhas.join('\n') +
      '\n\n✅ Responda *ok* para registrar' +
      '\n✏️ ou mande a correção (valor, categoria, data)' +
      '\n🗑️ *cancela* descarta'
    )
  }
  // Resposta quando ele manda uma categoria que não existe na base.
  // O rascunho NÃO é apagado: é aqui que ele se perdia antes.
  var textoSemCategoria = function (dr, dito, uid) {
    var sugestoes = uid ? categoriasDo(uid, dr.t, 10) : []
    var out = '🤔 Não achei a categoria *' + String(dito).slice(0, 40) + '*.\n\n'
    out += '📋 O rascunho segue guardado:\n'
    out +=
      (dr.t === 'receita' ? '💰 Receita' : '💸 Despesa') + ' ' + brl(dr.v) + ' — ' + dr.ds + '\n\n'
    if (sugestoes.length) {
      out += '*Categorias de ' + (dr.t === 'receita' ? 'receita' : 'despesa') + ' que você tem:*\n'
      for (var i = 0; i < sugestoes.length; i++) out += '• ' + sugestoes[i] + '\n'
      out += '\nResponda com uma delas'
    } else {
      out += 'Responda com o nome de uma categoria'
    }
    out += ', ou *cancela* para descartar.'
    return out
  }

  // ---- CATÁLOGO: monta o rascunho para ele conferir ------------------------
  if (catalogo && !pendente) {
    var catCat = categoriaDe(uid, catalogo.texto, 'despesa')
    var nomeCatCat = ''
    if (catCat) {
      try {
        nomeCatCat = String($app.findRecordById('categorias_user', catCat).getString('nome'))
      } catch (_) {
        nomeCatCat = ''
      }
    }
    var contaCat = contaDe(uid)
    var nomeContaCat = ''
    if (contaCat) {
      try {
        nomeContaCat = String($app.findRecordById('contas', contaCat).getString('nome'))
      } catch (_) {
        nomeContaCat = ''
      }
    }
    var cartCat = cartaoDe(uid, catalogo.texto)
    var drCat = {
      v: catalogo.valor,
      t: 'despesa',
      d: dataDe('', dados.data && dados.data.messageTimestamp),
      ds: catalogo.texto,
      cg: catCat || '',
      cgn: nomeCatCat,
      ct: contaCat || '',
      ctn: nomeContaCat,
      cr: cartCat ? cartCat.id : '',
      crn: cartCat ? cartCat.nome : '',
    }
    var completoCat = drCat.cg !== '' && drCat.ct !== ''
    gravarRascunho(drCat, completoCat ? 'aguardando_ok' : 'rascunho', null)
    // status 'recebido' e NÃO 'rascunho': a trilha não pode parecer um segundo
    // rascunho aberto (o rascunho de verdade é o registro RASCUNHO:{json}).
    registrar(uid, instancia, tele, catalogo.texto, idMsg, 'recebido', 'pedido do catalogo')
    var envCat = numeroReal
      ? responder(instancia, tele, textoRascunho(drCat, completoCat, uid))
      : false
    return e.json(200, {
      ok: true,
      etapa: completoCat ? 'aguardando_ok' : 'rascunho',
      origem: 'catalogo',
      rascunho: drCat,
      respostas: envCat ? 1 : 0,
    })
  }

  // ---- FATURA: pedido sem anexo -------------------------------------------
  if (PEDIDO_FATURA(txtLimpo)) {
    gravarRascunho({ k: 'fatura' }, 'rascunho', pendente)
    if (numeroReal) {
      responder(
        instancia,
        tele,
        '🧾 Combinado. Manda o *PDF da fatura* agora.\n\n' +
          'Vou ler, conferir a soma com o total impresso e te mostrar a projeção ' +
          'das parcelas futuras *antes* de lançar qualquer coisa.',
      )
    }
    return e.json(200, { ok: true, etapa: 'fatura_aguardando_anexo' })
  }

  // ---- AUTORIZOU A FATURA: grava a projeção inteira -----------------------
  // Aqui a proposta vira lançamento: a parcela do mês + todas as futuras.
  if (pendente && ehOk) {
    var drFat = lerRascunho(pendente)
    if (drFat && drFat.k === 'fatura_ok') {
      var itens = drFat.itens || []
      var gravados = 0
      var falhasLote = 0
      var abertura = 'wa:' + idMsg + '#'
      // Código da compra (pedido do dono, 08/12): a leitura de UMA fatura
      // grava a parcela do mês e as futuras da mesma compra. A mensagem + o total
      // de parcelas + a descrição identificam a compra sem confundir duas
      // compras iguais de meses diferentes da mesma fatura.
      var chaveDoGrupo = function (item) {
        var mp2 = String(item.p || '').match(/(\d{1,3})\s*\/\s*(\d{1,3})/)
        var tot = mp2 ? parseInt(mp2[2], 10) || 0 : 0
        if (tot <= 1) return ''
        return (
          'fat:' +
          idMsg +
          ':' +
          tot +
          ':' +
          String(item.d || '')
            .toLowerCase()
            .slice(0, 24)
        ).slice(0, 60)
      }
      for (var iF = 0; iF < itens.length; iF++) {
        var it = itens[iF]
        var reg = new Record($app.findCollectionByNameOrId('lancamentos_user'))
        reg.set('user_id', uid)
        var mr = it.m || []
        // Competência = mês da fatura. O dia real da compra da parcela é o
        // fechamento do cartão dessa fatura (o item traz o mês, não o dia).
        reg.set('data', String(mr[0]) + '-' + pad2(mr[1]) + '-01 12:00:00.000Z')
        try {
          reg.set('data_consumo', String(mr[0]) + '-' + pad2(mr[1]) + '-01 12:00:00.000Z')
        } catch (_) {}
        // "3/10" -> parcela_num 3, parcela_total 10, texto e valor cheio.
        var pNum = 0
        var pTot = 0
        var mp = String(it.p || '').match(/(\d{1,3})\s*\/\s*(\d{1,3})/)
        if (mp) {
          pNum = parseInt(mp[1], 10) || 0
          pTot = parseInt(mp[2], 10) || 0
        }
        if (pNum > 0 && pTot >= pNum) {
          reg.set('parcela_num', pNum)
          reg.set('parcela_total', pTot)
          reg.set('parcela_texto', pNum + ' de ' + pTot)
          if (pTot > 1 && it.v > 0) {
            reg.set('valor_total_compra', Math.round(pTot * it.v * 100) / 100)
          }
        }
        reg.set('valor', it.v)
        reg.set('tipo', it.v < 0 ? 'receita' : 'despesa')
        reg.set('descricao', String(it.d).slice(0, 140))
        reg.set('pago', it.j ? false : true)
        reg.set('chave_externa', abertura + iF)
        reg.set('fonte', 'fatura')
        var gFat = chaveDoGrupo(it)
        if (gFat) {
          try {
            reg.set('grupo_parcela', gFat)
          } catch (_) {}
        }
        var obs = 'Fatura ' + pad2(drFat.fatura.mes) + '/' + drFat.fatura.ano
        if (it.p) obs += ' · parcela ' + it.p
        if (it.j) obs += ' · projeção'
        reg.set('observacao', obs.slice(0, 300))
        try {
          $app.save(reg)
          gravados++
        } catch (errLote) {
          console.error('[whatsapp-fin] fatura item ' + iF + ': ' + String(errLote))
          falhasLote++
        }
      }
      try {
        $app.delete(pendente)
      } catch (_) {}
      var sF = drFat.resumo || {}
      var nMes = 0
      for (var kF in sF.por_mes || {}) if (sF.por_mes.hasOwnProperty(kF)) nMes++
      if (numeroReal) {
        responder(
          instancia,
          tele,
          '✅ *Fatura lançada!*\n\n📦 ' +
            gravados +
            ' lançamentos em ' +
            nMes +
            ' meses\n' +
            '• Nesta fatura: ' +
            brl(sF.do_mes || 0) +
            '\n' +
            '• Futuros: ' +
            brl(sF.futuros || 0) +
            '\n' +
            '• Total: ' +
            brl(sF.total || 0) +
            (falhasLote ? '\n\n⚠️ ' + falhasLote + ' itens falharam' : ''),
        )
      }
      return e.json(200, {
        ok: true,
        etapa: 'fatura_gravada',
        gravados: gravados,
        falhas: falhasLote,
      })
    }
  }

  // ---- "CRIE A CATEGORIA X" SEM RASCUNHO (14/12/2026) ----------------------
  // Depois do *cancela descarta*, o rascunho some — e o pedido *Crie a categoria
  // caridade* do print chegou nesse estado. Sem rascunho não havia onde pendurar
  // a categoria nova, e o bot ficou calado. Aqui ele cria e responde: é comando
  // explícito, então ganha resposta mesmo sem rascunho aberto.
  if (!pendente) {
    var mCria = txtLimpo.match(
      /^(?:crie|criar|cria|adiciona|adicionar|acrescenta|acrescentar|inclui|incluir)\s+(?:a\s+|uma\s+|o\s+|um\s+)?(?:nova\s+)?categoria\s+(?:de\s+|para\s+)?(.+)$/i,
    )
    if (mCria) {
      /* Tipo: o da palavra dentro do pedido ("categoria de despesa X") ou
         despesa por padrão — é o caso comum e o que ele quis no print. */
      var tipoCat = /\b(receita|entrada|ganho)\b/i.test(txtLimpo) ? 'receita' : 'despesa'
      var feita = criarCategoria(uid, txtLimpo, tipoCat)
      if (feita) {
        var respCat = feita.criada
          ? '🆕 Criei a categoria *' +
            feita.nome +
            '* (' +
            (tipoCat === 'receita' ? 'receita' : 'despesa') +
            ').\n\nMande o lançamento de novo (ex.: _registre 4 de dízimo na igreja_) que eu já classifico.'
          : '🏷️ A categoria *' +
            feita.nome +
            '* já existe (' +
            (tipoCat === 'receita' ? 'receita' : 'despesa') +
            ').'
        if (numeroReal) responder(instancia, tele, respCat)
        registrar(
          uid,
          instancia,
          tele,
          txtLimpo,
          idMsg,
          feita.criada ? 'categoria_criada' : 'ignorado',
          feita.criada ? 'categoria criada pelo whatsapp (sem rascunho)' : 'categoria ja existia',
        )
        return e.json(200, {
          ok: true,
          etapa: 'categoria_criada',
          categoria: feita.nome,
          criada: feita.criada,
        })
      }
    }
  }

  // ---- CANCELAR -----------------------------------------------------------
  // Testado ANTES da categoria e do gatilho: com rascunho aberto, qualquer
  // forma de cancelar descarta e responde em UMA linha. Era a ordem que faltava
  // — "Cancele" caía no ramo da categoria, o bot respondia "não achei a
  // categoria Cancele" e o rascunho ficava preso (defeito de 09/12/2026).
  if (pendente && ehCancelar(txtLimpo)) {
    var drCanc = lerRascunho(pendente)
    var eraProposta = !!(drCanc && drCanc.k)
    try {
      $app.delete(pendente)
    } catch (_) {}
    var txtCanc = eraProposta
      ? '🗑️ Cancelei a proposta. Nada foi registrado.'
      : '🗑️ Cancelei o rascunho. Nada foi registrado.'
    if (numeroReal) responder(instancia, tele, txtCanc)
    registrar(uid, instancia, tele, txtLimpo, idMsg, 'cancelado', 'cancelado pelo whatsapp')
    return e.json(200, { ok: true, cancelado: true, resposta: txtCanc })
  }

  // ---- AUTORIZOU: grava o rascunho -----------------------------------------
  if (pendente && ehOk) {
    var drOk = lerRascunho(pendente)
    if (drOk) {
      // Sem categoria? Usa "Outros" do tipo certo.
      if (!drOk.cg) {
        var catFallback = categoriaDe(uid, 'outros', drOk.t)
        if (catFallback) {
          drOk.cg = catFallback
          try {
            drOk.cgn = String($app.findRecordById('categorias_user', catFallback).getString('nome'))
          } catch (_) {
            drOk.cgn = 'Outros'
          }
        }
      }
      var regOk = new Record($app.findCollectionByNameOrId('lancamentos_user'))
      regOk.set('user_id', uid)
      // `data` é o 1º dia do mês da COMPETÊNCIA; o dia real fica em data_consumo.
      regOk.set('data', competenciaIso(drOk.d, fechamentoDe(drOk.cr)))
      try {
        regOk.set('data_consumo', drOk.d)
      } catch (_) {}
      regOk.set('valor', drOk.v)
      regOk.set('tipo', drOk.t)
      regOk.set('descricao', drOk.ds)
      regOk.set('pago', true)
      regOk.set('chave_externa', 'wa:' + idMsg)
      regOk.set('fonte', 'whatsapp')
      regOk.set('observacao', ('WhatsApp ' + instancia + ': ' + texto).slice(0, 300))
      if (drOk.ct) regOk.set('conta_id', drOk.ct)
      if (drOk.cg) regOk.set('categoria_id', drOk.cg)
      if (drOk.cr) {
        try {
          regOk.set('cartao_id', drOk.cr)
        } catch (_) {}
      }
      var salvou = false
      try {
        $app.save(regOk)
        salvou = true
      } catch (errCartao) {
        console.error('[whatsapp-fin] gravar com cartao falhou: ' + String(errCartao))
        if (drOk.cr) {
          try {
            regOk.set('cartao_id', '')
            $app.save(regOk)
            salvou = true
          } catch (errSem) {
            console.error('[whatsapp-fin] gravar sem cartao: ' + String(errSem))
          }
        }
      }
      if (!salvou) {
        return e.json(500, { ok: false, erro: 'falha_gravacao' })
      }
      try {
        $app.delete(pendente)
      } catch (_) {}
      var iconeOk = drOk.t === 'receita' ? '💰' : '💸'
      var envOk = numeroReal
        ? responder(
            instancia,
            tele,
            '✅ *Registrado!*\n\n' +
              iconeOk +
              ' ' +
              (drOk.t === 'receita' ? 'Receita' : 'Despesa') +
              ': ' +
              brl(drOk.v) +
              '\n📝 ' +
              drOk.ds +
              '\n📅 ' +
              dataBr(drOk.d) +
              (drOk.cgn ? '\n🏷️ ' + drOk.cgn : '') +
              (drOk.ctn ? '\n🏦 ' + drOk.ctn : '') +
              (drOk.crn ? '\n💳 ' + drOk.crn : ''),
          )
        : false
      registrar(
        uid,
        instancia,
        tele,
        txtLimpo,
        idMsg,
        'recebido',
        'autorizado pelo whatsapp',
        regOk.id,
        drOk.v,
        drOk.d,
        drOk.t,
      )
      return e.json(200, {
        ok: true,
        id: regOk.id,
        valor: drOk.v,
        tipo: drOk.t,
        data: drOk.d,
        confirmacao: envOk ? 'enviada' : 'pulada',
      })
    }
  }

  // ---- CORRIGIU O TIPO: "receita e não despesa" -------------------------
  if (pendente && (ehCorrecaoReceita(txtLimpo) || ehCorrecaoDespesa(txtLimpo))) {
    var drT = lerRascunho(pendente)
    if (drT) {
      var novoTipo =
        ehCorrecaoReceita(txtLimpo) && !ehCorrecaoDespesa(txtLimpo) ? 'receita' : 'despesa'
      if (novoTipo !== drT.t) {
        drT.t = novoTipo
        var catNova = categoriaDe(uid, drT.ds, novoTipo)
        drT.cg = catNova || ''
        if (catNova) {
          try {
            drT.cgn = String($app.findRecordById('categorias_user', catNova).getString('nome'))
          } catch (_) {
            drT.cgn = ''
          }
        } else {
          drT.cgn = ''
        }
        var completoT = drT.cg !== '' && drT.ct !== ''
        gravarRascunho(drT, completoT ? 'aguardando_ok' : 'rascunho', pendente)
        if (numeroReal) {
          responder(
            instancia,
            tele,
            '🔄 Troquei para *' +
              (novoTipo === 'receita' ? 'Receita' : 'Despesa') +
              '*.\n\n' +
              textoRascunho(drT, completoT, uid),
          )
        }
        return e.json(200, {
          ok: true,
          etapa: completoT ? 'aguardando_ok' : 'rascunho',
          tipo: novoTipo,
        })
      }
    }
  }

  // ---- FALOU DO TIPO SEM MUDAR NADA: responde e SEGURA o rascunho ----------
  if (pendente && ehPedidoDeCorrecao(txtLimpo) && valores(txtLimpo).length === 0) {
    var drC = lerRascunho(pendente)
    if (drC) {
      if (numeroReal) {
        responder(
          instancia,
          tele,
          '👌 O rascunho segue como *' +
            (drC.t === 'receita' ? 'Receita' : 'Despesa') +
            '* de ' +
            brl(drC.v) +
            '.\n\n' +
            (drC.cg
              ? 'Responda *ok* para registrar ou *cancela* para descartar.'
              : '❓ Falta a categoria. Responda com uma, ex.: _Mercado_'),
        )
      }
      return e.json(200, { ok: true, etapa: 'sem_mudanca', tipo: drC.t })
    }
  }

  // ---- FATURA: anexo -------------------------------------------------------
  // Fluxo em duas mensagens: primeiro o pedido, depois o PDF. Entre as duas
  // fica um rascunho de espera (k='fatura').
  var ehDocumento = msgCarregado && (msgCarregado.documentMessage || msgCarregado.imageMessage)
  if (ehDocumento) {
    var nomeArquivo = msgCarregado.documentMessage
      ? String(msgCarregado.documentMessage.fileName || 'fatura.pdf')
      : 'fatura.jpg'
    var legendaArq = textoDe(msgCarregado)
    var drAnexo = pendente ? lerRascunho(pendente) : null
    var esperandoFatura = drAnexo && drAnexo.k === 'fatura'
    if (!esperandoFatura && !/fatura/i.test(String(legendaArq || ''))) {
      return e.json(200, { ok: true, ignorado: 'anexo_sem_pedido_de_fatura' })
    }
    var base64Arq = ''
    try {
      var rB64 = $http.send({
        url:
          env('EVOLUTION_API_URL').replace(/\/+$/, '') +
          '/chat/getBase64FromMediaMessage/' +
          instancia,
        method: 'POST',
        headers: { 'Content-Type': 'application/json', apikey: env('EVOLUTION_API_KEY') },
        body: JSON.stringify({
          message: { key: { id: idMsg, remoteJid: String(k.remoteJid || '') } },
          convertToMp4: false,
        }),
        timeout: 90,
      })
      if (rB64.statusCode < 400) base64Arq = String((rB64.json || {}).base64 || '')
    } catch (err) {
      console.error('[whatsapp-fin] anexo: ' + String(err))
    }
    if (!base64Arq) {
      if (numeroReal) {
        responder(
          instancia,
          tele,
          '📎 Recebi o arquivo mas não consegui baixar o conteúdo. Manda de novo?',
        )
      }
      return e.json(200, { ok: true, ignorado: 'anexo_sem_conteudo' })
    }
    var resFat = lerFaturaNaVps(base64Arq, nomeArquivo)
    if (!resFat || !resFat.ok) {
      if (numeroReal) {
        responder(
          instancia,
          tele,
          '⚠️ Não consegui ler essa fatura.\nMotivo: ' +
            String((resFat && (resFat.erro || resFat.detalhe)) || 'desconhecido').slice(0, 120) +
            '\n\nSe for PDF digitalizado, me mande o PDF original do banco.',
        )
      }
      return e.json(200, { ok: true, ignorado: 'fatura_ilegivel', leitor: resFat })
    }
    // ===== CADASTRA O CARTÃO SOZINHO (ordem do dono, 08/12) =====
    // A fatura traz titular, final, limite, fechamento e vencimento. O cartão
    // nasce/atualiza antes de a proposta existir, para as despesas já saírem
    // vinculadas. A rota é do Sistemas (cartoes_garantir.pb.js) e casa por
    // final: mesmo cartão nunca duplica.
    var cartaoGarantido = ''
    var nomeCartao = ''
    var cartaoInfo = resFat.cartao || {}
    if (cartaoInfo.nome) {
      try {
        var rCart = $http.send({
          url:
            (env('PB_INSTANCE_URL') || env('POCKETBASE_INTERNO')) + '/backend/v1/cartoes/garantir',
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'x-service-key': env('CARTOES_SERVICE_KEY') || env('FATURA_TOKEN'),
          },
          body: JSON.stringify({
            user_id: uid,
            nome: cartaoInfo.nome,
            titular: cartaoInfo.titular || '',
            final: cartaoInfo.final || '',
            limite_total: cartaoInfo.limite_total || 0,
            dia_fechamento: cartaoInfo.dia_fechamento || 0,
            dia_vencimento: cartaoInfo.dia_vencimento || 0,
          }),
          timeout: 30,
        })
        if (rCart.statusCode < 400) {
          var dCart = rCart.json || {}
          if (dCart.cartao_id) {
            cartaoGarantido = String(dCart.cartao_id)
            nomeCartao = String(cartaoInfo.nome)
          }
        } else {
          console.error('[whatsapp-fin] garantir cartao HTTP ' + rCart.statusCode)
        }
      } catch (errCart) {
        console.error('[whatsapp-fin] garantir cartao: ' + String(errCart))
      }
    }
    var itensMin = []
    var listaFat = resFat.lancamentos || []
    for (var iM = 0; iM < listaFat.length; iM++) {
      var xM = listaFat[iM]
      itensMin.push({
        d: xM.descricao,
        v: xM.valor,
        m: xM.mes_ref,
        p: xM.parcela_rotulo,
        j: xM.projecao ? 1 : 0,
      })
    }
    var proposta = {
      k: 'fatura_ok',
      fatura: resFat.fatura,
      cartao: cartaoGarantido,
      cartaoNome: nomeCartao,
      confere: resFat.confere,
      soma: resFat.soma_compras,
      impresso: resFat.total_impresso,
      nEstornos: (resFat.estornos || []).length,
      resumo: resFat.resumo,
      itens: itensMin,
      anexo: nomeArquivo,
    }
    // ATUALIZA o rascunho de espera: criar outro deixava DOIS abertos e o ok
    // podia cair no de espera (gravava NaN) — medido 08/12.
    gravarRascunho(proposta, 'aguardando_ok', pendente)
    var envF = numeroReal ? responder(instancia, tele, textoFatura(resFat, '')) : false
    registrar(
      uid,
      instancia,
      tele,
      'fatura ' + nomeArquivo,
      idMsg,
      'recebido',
      'proposta de fatura',
    )
    return e.json(200, {
      ok: true,
      etapa: 'fatura_proposta',
      compras: (resFat.compras || []).length,
      confere: resFat.confere,
      resumo: resFat.resumo,
      confirmacao: envF ? 'enviada' : 'pulada',
    })
  }

  // Saudação e conversa fiada NUNCA são tentativa de categoria.
  var ehConversa = function (t) {
    var n = normalizar(t)
    return /^(bom dia|boa tarde|boa noite|oi|ola|opa|e ai|tudo bem|tudo bom|blz|beleza|obrigado|obrigada|valeu|deixa|esquece|nada|teste|testando)(\s+(dona|dono|assessor|acessor|bot))?$/.test(
      n,
    )
  }

  // Saudação com rascunho aberto não recebe resposta.
  if (pendente && ehConversa(txtLimpo)) {
    return e.json(200, { ok: true, ignorado: 'conversa_com_rascunho_aberto' })
  }

  // ---- CANCELOU SEM TER RASCUNHO ------------------------------------------
  // Antes isto virava "não achei a categoria Cancele" ou silêncio. Resposta
  // honesta em uma linha. "não" sozinho fica de fora: pode ser resposta a
  // outra coisa e não merece um "não há nada pendente" na cara.
  if (!pendente && ehCancelar(txtLimpo) && normalizar(txtLimpo) !== 'nao') {
    // PORTÃO (12/12/2026): sem rascunho não há o que cancelar e o bot NÃO
    // responde. Antes ele mandava "Não há nada pendente para cancelar" — e isso
    // é o mesmo "responde a qualquer coisa" que o dono pediu para cortar.
    registrar(
      uid,
      instancia,
      tele,
      txtLimpo,
      idMsg,
      'cancelado',
      'cancelar sem rascunho (sem resposta)',
    )
    return e.json(200, { ok: true, cancelado: false, sem_rascunho: true, respostas: 0 })
  }

  // ---- RESPONDEU A PERGUNTA DA CATEGORIA -----------------------------------
  // Defeito medido em 07/12 22:57: ele respondeu "Restaurante" e a base guarda
  // "Restaurantes". A busca exigia nome exato, não achava, APAGAVA o rascunho em
  // silêncio e ainda pedia verbo de registro — nenhuma resposta, lançamento
  // perdido. Agora: com rascunho aberto, frase SEM número e SEM verbo de
  // registro é lida como categoria (inclusive para TROCAR). Se não casar, o
  // rascunho fica e ele recebe a lista.
  if (pendente) {
    var drP = lerRascunho(pendente)
    if (
      drP &&
      txtLimpo !== '' &&
      !ehPergunta(txtLimpo) &&
      valores(txtLimpo).length === 0 &&
      !ehComandoDeRegistro(txtLimpo) &&
      !ehConversa(txtLimpo)
    ) {
      var catResp = categoriaDe(uid, txtLimpo, drP.t)
      if (catResp) {
        var trocou = drP.cg !== '' && drP.cg !== catResp
        drP.cg = catResp
        try {
          drP.cgn = String($app.findRecordById('categorias_user', catResp).getString('nome'))
        } catch (_) {
          drP.cgn = txtLimpo.slice(0, 40)
        }
        gravarRascunho(drP, 'aguardando_ok', pendente)
        if (numeroReal) {
          responder(
            instancia,
            tele,
            (trocou ? '🔄 Troquei a categoria para *' + drP.cgn + '*.\n\n' : '') +
              textoRascunho(drP, true, uid),
          )
        }
        return e.json(200, {
          ok: true,
          etapa: 'aguardando_ok',
          categoria: drP.cgn,
          trocou: trocou,
        })
      }
      /* PEDIDO EXPLÍCITO DE CRIAR A CATEGORIA (14/12/2026).
         O print de 13/12 14:52 é o caso: ele respondeu *Caridade* — sem
         categoria com esse nome — e depois *Crie a categoria caridade*. Nas
         duas vezes o bot ficou calado. Aqui nasce o caminho que faltava. */
      var novaCat = criarCategoria(uid, txtLimpo, drP.t)
      if (novaCat) {
        drP.cg = novaCat.id
        drP.cgn = novaCat.nome
        gravarRascunho(drP, 'aguardando_ok', pendente)
        var avisoCat = novaCat.criada
          ? '🆕 Criei a categoria *' + novaCat.nome + '* e já usei neste lançamento.\n\n'
          : '🏷️ A categoria *' + novaCat.nome + '* já existia e usei essa.\n\n'
        if (numeroReal) {
          responder(instancia, tele, avisoCat + textoRascunho(drP, true, uid))
        }
        registrar(
          uid,
          instancia,
          tele,
          txtLimpo,
          idMsg,
          'aguardando_ok',
          novaCat.criada ? 'categoria criada pelo whatsapp' : 'categoria existente reaproveitada',
        )
        return e.json(200, {
          ok: true,
          etapa: 'aguardando_ok',
          categoria: novaCat.nome,
          criada: novaCat.criada,
        })
      }

      /* NÃO CASOU NADA — E NÃO PODE FICAR EM SILÊNCIO (mudança de 14/12/2026).
         O silêncio de 12/12/2026 foi criado para "quanto gastei?" não virar
         resposta de categoria. Mas ele calou também quem está sendo PERGUNTADO
         e respondeu algo plausível: no print, *Caridade* (sem categoria) ficou
         sem resposta e a conversa morreu ali.
         Regra nova, sem abrir a porteira: só continua calado o que é pergunta
         de verdade. Resposta curta (até 6 palavras) a um rascunho aberto recebe
         sempre uma resposta, com a lista de categorias e as duas saídas. */
      var palavrasSoltas = txtLimpo.split(/\s+/).filter(Boolean)
      if (!ehPergunta(txtLimpo) && palavrasSoltas.length <= 6) {
        var sugestoesP = uid ? categoriasDo(uid, drP.t, 8) : []
        var outP = '🏷️ Não tenho a categoria *' + txtLimpo.slice(0, 40) + '*.'
        outP += '\n\n📋 Seu rascunho segue guardado: '
        outP +=
          (drP.t === 'receita' ? '💰 Receita' : '💸 Despesa') + ' ' + brl(drP.v) + ' — ' + drP.ds
        if (sugestoesP.length) {
          outP += '\n\nEscolha uma destas:'
          for (var sP = 0; sP < sugestoesP.length; sP++) outP += '\n• ' + sugestoesP[sP]
        }
        outP +=
          '\n\n🆕 ou escreva *crie a categoria ' +
          txtLimpo.slice(0, 30).toLowerCase() +
          '* para eu criar'
        outP += '\n🗑️ *cancela* descarta'
        if (numeroReal) responder(instancia, tele, outP)
        registrar(
          uid,
          instancia,
          tele,
          txtLimpo,
          idMsg,
          'ignorado',
          'categoria nao encontrada (respondido)',
        )
        return e.json(200, {
          ok: true,
          etapa: 'categoria_nao_encontrada',
          dito: txtLimpo.slice(0, 40),
          respostas: 1,
        })
      }

      // Só a pergunta de verdade segue em silêncio (é o caso que o portão
      // protege: "quanto gastei?" no meio de um rascunho).
      registrar(
        uid,
        instancia,
        tele,
        txtLimpo,
        idMsg,
        'ignorado',
        'pergunta com rascunho aberto, rascunho mantido',
      )
      return e.json(200, {
        ok: true,
        etapa: 'categoria_nao_encontrada',
        dito: txtLimpo.slice(0, 40),
        respostas: 0,
      })
    }
  }

  // ---- ÁUDIO: transcreve antes de qualquer coisa --------------------------
  var ehAudio = msgCarregado && msgCarregado.audioMessage
  if (ehAudio) {
    var transcrito = transcrever(idMsg, instancia, String(k.remoteJid || ''))
    if (!transcrito) {
      // PORTÃO (12/12/2026): áudio que não vira texto NÃO recebe resposta — o
      // número é pessoal e o bot não pode "puxar conversa" com áudio qualquer.
      // Só fica no log.
      registrar(uid, instancia, tele, '[audio]', idMsg, 'ignorado', 'audio sem transcricao')
      return e.json(200, { ok: true, ignorado: 'audio_sem_transcricao', respostas: 0 })
    }
    texto = transcrito
    txtLimpo = String(texto).trim()
  }

  // GATILHO (ordem do dono, 06/12): só age quando a mensagem COMEÇA com verbo
  // de registro. Resposta a rascunho aberto continua valendo.
  var ehComando =
    /^\s*(registre|registra|registrar|lan[cç]a|lan[cç]ar|lance|lan[cç]ou|anota|anote|anotar|gastei|gastou|paguei|pagou|comprei|comprou|recebi|recebeu|entrou|caiu|coloque|bota|adiciona)\b/i.test(
      txtLimpo,
    )
  // VOCATIVO: "Dona, registre 22 de almoço" e "Meu acessor, registre..." eram
  // IGNORADAS EM SILÊNCIO porque o ^ exigia o verbo na primeira palavra
  // (print de 07/12: 18:11 e 18:12, duas mensagens sem resposta).
  if (!ehComando) {
    var semVocativo = txtLimpo.replace(
      /^\s*(dona|dono|meu acessor|meu assessor|assessor|acessor|assistente|bot|iarx)\s*[,:.!-]?\s+/i,
      '',
    )
    if (semVocativo !== txtLimpo && ehComandoDeRegistro(semVocativo)) {
      ehComando = true
      texto = semVocativo
      txtLimpo = semVocativo
    }
  }
  // PERGUNTA NÃO É REGISTRO (12/12/2026). "gastei quanto no mercado?" começa com
  // verbo de registro e abria rascunho; agora não abre nada e não responde.
  if (ehPergunta(txtLimpo)) {
    if (!pendente) {
      registrar(uid, instancia, tele, txtLimpo, idMsg, 'ignorado', 'pergunta, sem registro')
      return e.json(200, { ok: true, ignorado: 'pergunta', respostas: 0 })
    }
    registrar(uid, instancia, tele, txtLimpo, idMsg, 'ignorado', 'pergunta com rascunho aberto')
    return e.json(200, { ok: true, ignorado: 'pergunta_com_rascunho', respostas: 0 })
  }
  if (!pendente && !ehComando) {
    // PORTÃO PRINCIPAL (12/12/2026): mensagem que não é do catálogo, nem comando
    // de registro, nem resposta a rascunho aberto -> SILÊNCIO TOTAL. Sem menu,
    // sem "não entendi", sem aviso. Só fica no log (entradas_whatsapp
    // status=ignorado) para eu poder mostrar depois o que passou sem resposta.
    registrar(uid, instancia, tele, txtLimpo, idMsg, 'ignorado', 'fora do fluxo de registro')
    return e.json(200, {
      ok: true,
      ignorado: 'sem_gatilho',
      texto: txtLimpo.slice(0, 40),
      respostas: 0,
    })
  }
  // Lançamento novo com rascunho aberto: o antigo é substituído, e ele é AVISADO.
  var avisoSubstituiu = ''
  if (pendente && ehComando) {
    var drAntigo = lerRascunho(pendente)
    if (drAntigo) {
      avisoSubstituiu =
        'ℹ️ Descartei o rascunho anterior de ' +
        brl(drAntigo.v) +
        ' — ' +
        drAntigo.ds +
        ' — e comecei este novo.\n\n'
    }
    try {
      $app.delete(pendente)
    } catch (_) {}
    pendente = null
  }

  var vals = valores(texto)
  var unicos = []
  for (var i = 0; i < vals.length; i++) {
    if (unicos.indexOf(vals[i]) < 0) unicos.push(vals[i])
  }
  if (unicos.length === 0) {
    registrar(uid, instancia, tele, texto, idMsg, 'nao_entendido', 'sem valor identificado')
    responder(
      instancia,
      tele,
      '⚠️ Não achei um valor nessa mensagem.\n\nMande assim: _padaria 32,50_\n' +
        'Se era para completar o rascunho, responda *ok* para registrar o que já está lá ' +
        'ou *cancela* para descartar.',
    )
    return e.json(200, { ok: true, ignorado: 'sem_valor' })
  }
  // "comprei 2 cafés 10,50": o inteiro solto é quantidade, e o valor é o que tem
  // centavos. Só vale quando EXATAMENTE um tem centavos.
  if (unicos.length > 1) {
    var comCentavos = []
    for (var ic = 0; ic < unicos.length; ic++) {
      if (Math.round(unicos[ic] * 100) % 100 !== 0) comCentavos.push(unicos[ic])
    }
    if (comCentavos.length === 1) unicos = comCentavos
  }
  if (unicos.length > 1) {
    registrar(
      uid,
      instancia,
      tele,
      texto,
      idMsg,
      'nao_entendido',
      'mais de um valor: ' + unicos.join(' / '),
    )
    var listaV = []
    for (var iv = 0; iv < unicos.length && iv < 3; iv++) listaV.push(brl(unicos[iv]))
    responder(
      instancia,
      tele,
      '⚠️ Vi ' +
        unicos.length +
        ' valores (' +
        listaV.join(' e ') +
        '). Mande um por mensagem: padaria 32,50',
    )
    return e.json(200, { ok: true, ignorado: 'valores_ambiguos', valores: unicos })
  }

  var valor = unicos[0]
  var tipo = ehReceita(texto) ? 'receita' : 'despesa'
  var dt = dataDe(texto, dados.data && dados.data.messageTimestamp)
  var desc = descricao(texto)

  // Monta o rascunho e MOSTRA ao dono. Só grava com ok (bloco acima).
  var catR = categoriaDe(uid, texto, tipo)
  var nomeCat = ''
  if (catR) {
    try {
      nomeCat = String($app.findRecordById('categorias_user', catR).getString('nome'))
    } catch (_) {
      nomeCat = ''
    }
  }
  var idContaR = contaDe(uid)
  var nomeConta = ''
  if (idContaR) {
    try {
      nomeConta = String($app.findRecordById('contas', idContaR).getString('nome'))
    } catch (_) {
      nomeConta = ''
    }
  }

  var cart = cartaoDe(uid, texto)
  var dr = {
    v: valor,
    t: tipo,
    d: dt,
    ds: desc,
    cg: catR || '',
    cgn: nomeCat,
    ct: idContaR || '',
    ctn: nomeConta,
    cr: cart ? cart.id : '',
    crn: cart ? cart.nome : '',
  }
  var completo = dr.cg !== '' && dr.ct !== ''
  gravarRascunho(dr, completo ? 'aguardando_ok' : 'rascunho', pendente)

  var envR = numeroReal
    ? responder(instancia, tele, avisoSubstituiu + textoRascunho(dr, completo, uid))
    : false
  return e.json(200, {
    ok: true,
    etapa: completo ? 'aguardando_ok' : 'rascunho',
    rascunho: dr,
    confirmacao: envR ? 'enviada' : 'pulada',
  })
})

routerAdd('GET', '/backend/v1/whatsapp/diagnostico', (e) => {
  if (!e.requestInfo().auth) {
    return e.json(401, { ok: false, erro: 'Sessão necessária.' })
  }
  var temChave = false
  var temConfirmacao = false
  var evoUrl = ''
  var evoKey = ''
  try {
    temChave = ($os.getenv('EVOLUTION_WEBHOOK_KEY') || '') !== ''
    evoUrl = ($os.getenv('EVOLUTION_API_URL') || '').replace(/\/+$/, '')
    evoKey = $os.getenv('EVOLUTION_API_KEY') || ''
    temConfirmacao = evoUrl !== '' && evoKey !== ''
  } catch (_) {}
  var evo = { configurado: temConfirmacao, alcancavel: false, estado: 'nao_testado' }
  if (temConfirmacao) {
    try {
      var rEvo = $http.send({
        url: evoUrl + '/instance/connectionState/grupo-bhc',
        method: 'GET',
        headers: { 'Content-Type': 'application/json', apikey: evoKey },
        timeout: 10,
      })
      evo.alcancavel = true
      evo.http = rEvo.statusCode
      var dEvo = rEvo.json || {}
      evo.estado = String((dEvo.instance && dEvo.instance.state) || dEvo.state || 'desconhecido')
    } catch (err) {
      evo.estado = 'erro'
      evo.detalhe = String(err).slice(0, 200)
    }
  }
  var total = 0
  try {
    total = $app.findRecordsByFilter('lancamentos_user', '', '', 5000, 0).length
  } catch (_) {}
  var whats = 0
  try {
    whats = $app.findRecordsByFilter('lancamentos_user', 'fonte = "whatsapp"', '', 5000, 0).length
  } catch (_) {}
  var entradas = 0
  try {
    entradas = $app.findRecordsByFilter('entradas_whatsapp', '', '', 5000, 0).length
  } catch (_) {}
  var naoEntendidas = 0
  try {
    naoEntendidas = $app.findRecordsByFilter(
      'entradas_whatsapp',
      'status = "nao_entendido"',
      '',
      5000,
      0,
    ).length
  } catch (_) {}
  var ultima = null
  try {
    var ls = $app.findRecordsByFilter('lancamentos_user', 'fonte = "whatsapp"', '-created', 1, 0)
    if (ls.length > 0) {
      var r = ls[0]
      var email = ''
      try {
        email = String($app.findRecordById('users', r.getString('user_id')).getString('email'))
      } catch (_) {}
      ultima = {
        id: r.id,
        data: r.getString('data'),
        valor: r.getFloat('valor'),
        tipo: r.getString('tipo'),
        chave_externa: r.getString('chave_externa'),
        user_id: r.getString('user_id'),
        usuario_email: email,
        created: r.getString('created'),
      }
    }
  } catch (_) {}
  return e.json(200, {
    ok: true,
    chave_configurada: temChave,
    confirmacao_configurada: temConfirmacao,
    evolution: evo,
    rota: '/backend/v1/whatsapp/webhook',
    mapa_configurado: ($os.getenv('WHATSAPP_FIN_USUARIOS') || '') !== '',
    contas: (function () {
      var lista = []
      try {
        var us = $app.findRecordsByFilter('users', '', 'created', 50, 0)
        for (var u = 0; u < us.length; u++) {
          var q = 0
          try {
            q = $app.findRecordsByFilter(
              'lancamentos_user',
              'user_id = "' + us[u].id + '"',
              '',
              5000,
              0,
            ).length
          } catch (_) {}
          lista.push({ email: us[u].getString('email'), user_id: us[u].id, lancamentos: q })
        }
      } catch (_) {}
      return lista
    })(),
    lancamentos_total: total,
    lancamentos_whatsapp: whats,
    entradas_whatsapp: entradas,
    entradas_nao_entendidas: naoEntendidas,
    ultima_whatsapp: ultima,
  })
})
