/// Financeiro (81359) — POST /backend/v1/whatsapp/webhook (entrada pela Evolution).
///
/// Auth: header `apikey` == secret EVOLUTION_WEBHOOK_KEY. Sem secret -> 503.
///
/// "ESTÁ DIGITANDO" (pedido do dono, 14/12/2026): enquanto o fluxo processa
/// (transcrição de áudio, leitura de fatura) a Evolution recebe
/// `presence: composing` e o WhatsApp mostra "digitando…" ao dono; ao responder,
/// `paused`. Ver `presenca`/`Digitando` abaixo.
///
/// JSVM: callbacks rodam em pool separado e NÃO enxergam funções de topo —
/// por isso todo auxiliar é declarado DENTRO do callback.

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
  // Dia de fechamento do cartão (0 = não cadastrado). Lido na hora da gravação.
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
  // 41 -> "R$ 41,00"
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
      var antes = m.index > 0 ? t.charAt(m.index - 1) : ' '
      var depois = m.index + m[0].length < t.length ? t.charAt(m.index + m[0].length) : ' '
      if (/[A-Za-zÀ-ÿ]/.test(antes) || /[A-Za-zÀ-ÿ]/.test(depois)) continue
      var n = numero(m[0])
      if (n !== null) achados.push(n)
    }
    return achados
  }
  var ehReceita = function (texto) {
    return /\b(recebi|recebido|receita|entrou|caiu|sal[aá]rio|pagaram|depositaram|reembolso|estorno|vendi|venda|inss|aposentadoria|benef[ií]cio|aux[ií]lio|13[ºo°]|d[eé]cimo|pix recebido|transferência recebida|vale|rendimento|juros recebidos|juros de rendimento|dividendo|lucro|reembolsaram)\b/i.test(
      String(texto),
    )
  }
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
    t = t.replace(/\d+(?:[.,]\d+)*/g, ' ')
    t = t.replace(/\s+/g, ' ').trim()
    t = t.replace(/^\s*(registre|registra|registrar|lan[cç]e|lancar|anote|anotar|coloque)\s+/i, '')
    t = t.replace(/\b(no|na|do|da)\s+cart[aã]o\b.*$/i, '')
    t = t.replace(/\bno\s+(cr[eé]dito|d[eé]bito)\b/gi, '')
    t = t.replace(/\s+/g, ' ').trim()
    return (t === '' ? 'Lançamento via WhatsApp' : t).slice(0, 140)
  }
  var cartaoDe = function (uid, texto) {
    var alvo = String(texto).toLowerCase()
    if (alvo.indexOf('cart') < 0) return null
    try {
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
  // TRANSCRIÇÃO DE ÁUDIO: Whisper na VPS (modelo small, CPU), via ponte.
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
    if (!t && msg.orderMessage) {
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
  // FUSO: o app roda em UTC; João Pessoa é UTC-3 fixo (sem horário de verão
  // desde 2019). Sem isto o lançamento das 22:56 saía com data do dia seguinte.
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
    // Só o mapa explícito decide de quem é a mensagem: sem ele o webhook NÃO
    // grava (a versão anterior usava "primeiro usuário" e gravou na conta errada).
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
  // Singular grosseiro: só tira o S/EIS final (Restaurantes -> restaurante).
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
   * `estrito=true` -> só casa EXATO. Ordem quando não é estrito: nome exato >
   * contém o nome > singular/plural > alias. Devolve '' quando não acha nada.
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
    if (porNome[alvo] !== undefined) return porNome[alvo]
    if (estrito) return ''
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
    var alvoSing = singularDe(alvo)
    for (var k = 0; k < nomes.length; k++) {
      if (singularDe(nomes[k]) === alvoSing) return porNome[nomes[k]]
    }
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
   * Print de 13/12 14:52: ele respondeu *Caridade* (à pergunta da categoria) e
   * o bot ficou em SILÊNCIO; mandou *Crie a categoria caridade* e o bot ficou
   * em silêncio outra vez. A conversa morreu com o rascunho preso.
   *
   * Duas causas: (1) não existia caminho de criação pelo WhatsApp; (2) o portão
   * de silêncio de 12/12/2026 (feito para "quanto gastei?") calava também a
   * resposta legítima de quem está sendo perguntado.
   *
   * Nunca duplica: se já existe (exata ou singular/plural), usa a existente.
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
    /* TIPO declarado no próprio pedido: "categoria de receita aluguel". Sem
       isto o nome nascia "Receita aluguel" — provado em teste, 14/12/2026. */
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
    nome = nome.slice(0, 40)
    if (nome.split(/\s+/).length > 4) return null
    nome = nome.charAt(0).toUpperCase() + nome.slice(1)
    var tipoFinal = tipoDito || tipo

    var ja = categoriaDe(uid, nome, tipoFinal, true)
    if (ja) {
      var nomeJa = nome
      try {
        nomeJa = String($app.findRecordById('categorias_user', ja).getString('nome'))
      } catch (_) {}
      return { id: ja, nome: nomeJa, criada: false }
    }
    var porSingular = categoriaDe(uid, nome, tipoFinal)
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
      if (col.fields.getByName('nome')) r.set('nome', nome)
      else r.set('descricao', nome)
      r.set('tipo', tipoFinal)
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
  /**
   * "ESTÁ DIGITANDO" (pedido do dono, 14/12/2026).
   *
   * A transcrição de áudio leva segundos (Whisper em CPU) e o bot ficava MUDO
   * nesse tempo — no print de 13/12 ele mandou dois áudios e não viu nada
   * acontecendo. A Evolution expõe `POST /chat/sendPresence/{instancia}`:
   * `composing` mostra "digitando…"; `paused` encerra na hora (o WhatsApp
   * expiraria sozinho em ~10 s). NUNCA derruba o fluxo.
   */
  var presenca = function (inst, telefone, estado) {
    var url = env('EVOLUTION_API_URL').replace(/\/+$/, '')
    var key = env('EVOLUTION_API_KEY')
    if (!url || !key) return false
    try {
      var res = $http.send({
        url: url + '/chat/sendPresence/' + encodeURIComponent(inst),
        method: 'POST',
        headers: { 'Content-Type': 'application/json', apikey: key },
        body: JSON.stringify({
          number: String(telefone),
          presence: String(estado || 'composing'),
          delay: 1200,
        }),
        timeout: 10,
      })
      if (res.statusCode >= 400) {
        console.error('[whatsapp-fin] presenca HTTP ' + res.statusCode)
        return false
      }
      return true
    } catch (err) {
      console.error('[whatsapp-fin] presenca falhou: ' + String(err))
      return false
    }
  }
  // Nome curto no fluxo:   var dig = Digitando(instancia, tele); dig.on()/dig.off()
  var Digitando = function (inst, telefone) {
    var ligado = false
    return {
      on: function () {
        if (ligado) return
        ligado = true
        presenca(inst, telefone, 'composing')
      },
      off: function () {
        if (!ligado) return
        ligado = false
        presenca(inst, telefone, 'paused')
      },
    }
  }
