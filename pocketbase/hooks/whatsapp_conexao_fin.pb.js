// Conexão do WhatsApp no Meu Bolso — pedido do dono (07/12/2026):
// "a ferramenta meu bolso não tem um local de conectar e desconectar whatsapp".
//
// Cobre os três buracos medidos:
//   1. não existia tela nem rota de conexão;
//   2. o webhook do financeiro (whatsapp_financeiro.pb.js) descarta `send.message`
//      e só trata `messages.upsert`, então o que o dono digita no próprio celular
//      (fromMe) depende de o evento chegar como messages.upsert;
//   3. o WhatsApp do número termina em 3990 e pertence ao app de finanças, então
//      a instância tem de continuar sendo `grupo-bhc`.
//
// Rotas (nomes com posição distinta das de 81073, para não colidir):
//   GET  /backend/v1/whatsapp/conexao            -> estado + instância + dono
//   POST /backend/v1/whatsapp/conexao/conectar   -> cria/conecta e devolve QR
//   POST /backend/v1/whatsapp/conexao/desconectar-> encerra a sessão
routerAdd('GET', '/backend/v1/whatsapp/conexao', (e) => {
  const urlBase = ($os.getenv('EVOLUTION_API_URL') || '').replace(/\/$/, '')
  const chave = $os.getenv('EVOLUTION_API_KEY') || ''
  const instancia = $os.getenv('WHATSAPP_FIN_INSTANCIA') || 'grupo-bhc'

  if (!urlBase || !chave) {
    return e.json(200, {
      ok: false,
      configurado: false,
      estado: 'disconnected',
      instancia: instancia,
      mensagem: 'Evolution API não configurada (faltam EVOLUTION_API_URL / EVOLUTION_API_KEY).',
    })
  }
  let inst = {}
  let dono = ''
  try {
    const r = $http.send({
      url: urlBase + '/instance/connectionState/' + encodeURIComponent(instancia),
      method: 'GET',
      headers: { apikey: chave },
      timeout: 15,
    })
    inst = (r.json && r.json.instance) || {}
  } catch (err) {
    return e.json(200, {
      ok: false,
      configurado: true,
      estado: 'disconnected',
      instancia: instancia,
      mensagem: 'Sem comunicação com a Evolution: ' + String(err),
    })
  }
  // o número dono não vem em connectionState: só fetchInstances traz ownerJid
  try {
    const f = $http.send({
      url: urlBase + '/instance/fetchInstances',
      method: 'GET',
      headers: { apikey: chave },
      timeout: 15,
    })
    const arr = Array.isArray(f.json) ? f.json : []
    for (const i of arr) {
      if ((i.name || '') === instancia) {
        dono = (i.ownerJid || '').toString().split('@')[0]
        break
      }
    }
  } catch (errDono) {
    dono = ''
  }
  const bruto = (inst.state || 'close').toString()
  return e.json(200, {
    ok: true,
    configurado: true,
    instancia: instancia,
    numero: dono,
    estado: bruto === 'open' ? 'connected' : bruto === 'connecting' ? 'connecting' : 'disconnected',
  })
})

routerAdd('POST', '/backend/v1/whatsapp/conexao/conectar', (e) => {
  const urlBase = ($os.getenv('EVOLUTION_API_URL') || '').replace(/\/$/, '')
  const chave = $os.getenv('EVOLUTION_API_KEY') || ''
  const instancia = $os.getenv('WHATSAPP_FIN_INSTANCIA') || 'grupo-bhc'
  if (!urlBase || !chave) return e.json(400, { ok: false, erro: 'Evolution API não configurada.' })

  try {
    const r = $http.send({
      url: urlBase + '/instance/connect/' + encodeURIComponent(instancia),
      method: 'GET',
      headers: { apikey: chave },
      timeout: 25,
    })
    const d = r.json || {}
    const base64 = (d.base64 || (d.qrcode && d.qrcode.base64) || '').toString()
    const par = (d.pairingCode || (d.qrcode && d.qrcode.pairingCode) || '').toString()
    if (!base64 && !par) {
      return e.json(200, {
        ok: false,
        mensagem: 'A Evolution não devolveu QR — a instância pode já estar conectada.',
      })
    }
    return e.json(200, { ok: true, instancia: instancia, qrBase64: base64, pairingCode: par })
  } catch (err) {
    return e.json(200, { ok: false, mensagem: 'Falha ao gerar o QR: ' + String(err) })
  }
})

routerAdd('POST', '/backend/v1/whatsapp/conexao/desconectar', (e) => {
  let autorizado = false
  try {
    autorizado = !!e.auth
  } catch (errAuth) {
    autorizado = false
  }
  if (!autorizado) return e.json(401, { ok: false, erro: 'Sessão necessária para desconectar.' })

  const urlBase = ($os.getenv('EVOLUTION_API_URL') || '').replace(/\/$/, '')
  const chave = $os.getenv('EVOLUTION_API_KEY') || ''
  const instancia = $os.getenv('WHATSAPP_FIN_INSTANCIA') || 'grupo-bhc'
  if (!urlBase || !chave) return e.json(400, { ok: false, erro: 'Evolution API não configurada.' })

  try {
    const r = $http.send({
      url: urlBase + '/instance/logout/' + encodeURIComponent(instancia),
      method: 'DELETE',
      headers: { apikey: chave },
      timeout: 20,
    })
    return e.json(200, {
      ok: r.statusCode < 300,
      instancia: instancia,
      detalhe:
        r.statusCode < 300
          ? 'Desconectado. Nenhuma mensagem será lançada até você conectar de novo.'
          : 'A Evolution recusou: ' + JSON.stringify(r.json || {}),
    })
  } catch (err) {
    return e.json(200, { ok: false, erro: 'Falha ao desconectar: ' + String(err) })
  }
})
