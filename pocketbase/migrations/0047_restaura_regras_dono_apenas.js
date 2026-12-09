// 0047_restaura_regras_dono_apenas.js — segurança, 08/12/2026.
//
// A 0046 deixou `lancamentos_user` com a regra de diagnóstico: "convite ativo,
// sem escopo". A prova mostrou que ela não libera nada hoje (o join não casa),
// mas uma regra permissiva-sem-escopo não pode ficar no projeto: no dia em que o
// join passar a casar, ela abre a carteira INTEIRA para qualquer convite,
// ignorando conta/cartão/período.
//
// Aqui as regras voltam a ser dono-apenas — o estado que está provado e seguro.
// O compartilhamento fica com o que está pronto e provado (coleção, rotas,
// tela e as recusas: visualizador não escreve, convidado não se promove,
// terceiro não lê), e a liberação de leitura fica para ser feita por filtro de
// servidor, não por regra de coleção.
migrate(
  (app) => {
    const dono = "@request.auth.id != '' && user_id = @request.auth.id"

    const lanc = app.findCollectionByNameOrId('lancamentos_user')
    lanc.listRule = dono
    lanc.viewRule = dono
    lanc.createRule = "@request.auth.id != '' && @request.body.user_id = @request.auth.id"
    lanc.updateRule = dono
    lanc.deleteRule = dono
    app.save(lanc)

    const contas = app.findCollectionByNameOrId('contas')
    contas.listRule = dono
    contas.viewRule = dono
    app.save(contas)

    const cartoes = app.findCollectionByNameOrId('cartoes_fatura')
    cartoes.listRule = dono
    cartoes.viewRule = dono
    app.save(cartoes)

    const cats = app.findCollectionByNameOrId('categorias_user')
    cats.listRule = dono
    cats.viewRule = dono
    app.save(cats)

    // A coleção de compartilhamentos continua (convites, papéis, escopo),
    // com as regras dela intactas: só quem participa vê o convite.
    console.log(
      '[0047] regras de dado voltaram a dono-apenas; compartilhamento inativo para leitura',
    )
  },
  (app) => {
    console.log('[0047] rollback: nada a desfazer')
  },
)
