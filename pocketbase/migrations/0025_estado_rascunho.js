// 0025_estado_rascunho.js — permite guardar o rascunho entre mensagens.
//
// A conversa de lançamento passou a ter etapas (dono, 06/12/2026):
//   1. chega "padaria 32,50"  -> rascunho montado
//   2. devolve o rascunho com ícones
//   3. falta campo? pergunta
//   4. completo? pede autorização
//   5. só grava com OK
//
// O estado mora em `entradas_whatsapp.status`, que hoje só aceita
// 'recebido' e 'nao_entendido'. Acrescento 'rascunho' e 'aguardando_ok'.
// O conteúdo do rascunho vai no campo `texto`, com prefixo 'RASCUNHO:'.
migrate(
  (app) => {
    var c = app.findCollectionByNameOrId('entradas_whatsapp')
    if (!c) {
      console.log('[0025] colecao não encontrada')
      return
    }
    var campo = null
    for (var i = 0; i < c.fields.length; i++) {
      if (c.fields[i].name === 'status') campo = c.fields[i]
    }
    if (!campo) {
      console.log('[0025] campo status não encontrado')
      return
    }
    var valores = campo.values || []
    var novos = ['recebido', 'nao_entendido', 'rascunho', 'aguardando_ok']
    var jaTem = true
    for (var n = 0; n < novos.length; n++) {
      if (valores.indexOf(novos[n]) < 0) jaTem = false
    }
    if (jaTem) {
      console.log('[0025] status ja aceita os 4 valores')
      return
    }
    campo.values = novos
    app.save(c)
    console.log('[0025] status agora aceita: ' + novos.join(', '))
  },
  (app) => {
    try {
      var c = app.findCollectionByNameOrId('entradas_whatsapp')
      for (var i = 0; i < c.fields.length; i++) {
        if (c.fields[i].name === 'status') c.fields[i].values = ['recebido', 'nao_entendido']
      }
      app.save(c)
    } catch (_) {}
  },
)
