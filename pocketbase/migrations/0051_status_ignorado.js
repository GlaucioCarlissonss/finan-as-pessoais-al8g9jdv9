/// 0051 — WhatsApp: o bot só responde ao catálogo e a comando de registro.
///
/// Pedido do dono (12/12/2026): "ajuste a integração do WhatsApp para que
/// responda apenas a mensagem do catálogo para registrar, ele tem respondido a
/// qualquer pergunta". O hook passou a responder SÓ ao pedido do catálogo e ao
/// comando explícito de registro; todo o resto fica em SILÊNCIO e só vai para
/// a trilha.
///
/// Para a trilha ficar honesta, precisa de um status que diga "passou sem
/// resposta". `nao_entendido` continua existindo (é o caso em que ele tentou
/// registrar e não deu — ali a resposta é legítima), mas o que chega fora do
/// fluxo é `ignorado`.
migrate(
  (app) => {
    const col = app.findCollectionByNameOrId('entradas_whatsapp')
    const campo = col.fields.getByName('status')
    if (campo && campo.values.indexOf('ignorado') < 0) {
      campo.values = campo.values.concat(['ignorado'])
      app.save(col)
    }
  },
  (app) => {
    // Volta: remove o valor novo. Se houver linha com ele, o PocketBase recusa —
    // nesse caso a reversão não acontece e isso é o certo (não perder trilha).
    const col = app.findCollectionByNameOrId('entradas_whatsapp')
    const campo = col.fields.getByName('status')
    if (campo && campo.values.indexOf('ignorado') >= 0) {
      campo.values = campo.values.filter((v) => v !== 'ignorado')
      app.save(col)
    }
  },
)
