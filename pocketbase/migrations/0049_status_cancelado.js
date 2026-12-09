// 0049 — "cancelado" como status de entradas_whatsapp.
// O cancelamento pelo WhatsApp passa a deixar rastro (antes o rascunho era
// apagado sem registro, e o defeito de 09/12/2026 — "Cancele" lido como nome de
// categoria — não tinha como ser auditado depois). Acrescentar valor a um select
// é permitido; trocar o tipo do campo, não.
migrate(
  (app) => {
    const col = app.findCollectionByNameOrId('entradas_whatsapp')
    const campo = col.fields.getByName('status')
    const valores = campo.values.slice()
    for (const v of ['cancelado']) {
      if (valores.indexOf(v) < 0) valores.push(v)
    }
    campo.values = valores
    app.save(col)
  },
  (app) => {
    const col = app.findCollectionByNameOrId('entradas_whatsapp')
    const campo = col.fields.getByName('status')
    campo.values = campo.values.filter((v) => v !== 'cancelado')
    app.save(col)
  },
)
