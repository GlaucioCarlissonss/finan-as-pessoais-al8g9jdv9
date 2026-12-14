/// 0053 — WhatsApp: status para categoria criada / registrada pelo bot.
///
/// Pedido do dono (14/12/2026), a partir do print de 13/12 14:52: ele respondeu
/// *Caridade* à pergunta da categoria, o bot ficou em silêncio; mandou
/// *Crie a categoria caridade* e o bot ficou em silêncio de novo. A conversa
/// morreu com o rascunho preso e nada foi registrado.
///
/// O hook passou a criar a categoria pelo WhatsApp (`criarCategoria`). Para a
/// trilha de `entradas_whatsapp` contar a verdade, ela precisa de dois status
/// que a coleção não tinha. Sem eles, `r.set('status', ...)` com valor fora da
/// lista é recusado pelo PocketBase e a linha não entra — ou seja, a criação
/// aconteceria e o registro da conversa se perderia.
migrate(
  (app) => {
    const col = app.findCollectionByNameOrId('entradas_whatsapp')
    const campo = col.fields.getByName('status')
    if (!campo) return
    const novos = ['categoria_criada', 'registrado']
    const faltando = novos.filter((v) => campo.values.indexOf(v) < 0)
    if (faltando.length) {
      campo.values = campo.values.concat(faltando)
      app.save(col)
    }
  },
  (app) => {
    // Volta: remove os valores novos. Se houver linha com eles, o PocketBase
    // recusa e a reversão não acontece — e isso é o certo (não perder trilha).
    const col = app.findCollectionByNameOrId('entradas_whatsapp')
    const campo = col.fields.getByName('status')
    if (!campo) return
    campo.values = campo.values.filter((v) => v !== 'categoria_criada' && v !== 'registrado')
    app.save(col)
  },
)
