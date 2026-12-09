// 0044_compartilhamento_permissoes.js — pedido do dono (08/12/2026):
//
//   "construir uma opção de cadastro de usuário para que as informações possam
//    ser compartilhadas com níveis de permissões"
//
// Modelo (uma linha por convite):
//   dono_id      -> quem é o dono do dado (dono da carteira)
//   convidado_id -> quem recebe o acesso
//   papel        -> visualizador (só lê) | editor (lança e edita) | administrador (tudo)
//   status       -> ativo | revogado
//   contas / cartoes -> escopo por conta e por cartão (vazio + todas_* = tudo)
//   periodo_de / periodo_ate -> escopo por período (texto 'YYYY-MM-DD…', comparação
//                    lexicográfica com a data do lançamento, sem fuso no meio)
//
// A REGRA VIVE NO BACKEND (regra de coleção), não na tela. Quem não tem
// convite ativo com escopo que cubra o registro recebe 404 do servidor, mesmo
// chamando a API direto com curl.
//
// Cuidado que custou caro em outros projetos: várias condições
// `@collection.compartilhamentos.*` na MESMA regra caem no MESMO join (o alias
// é um só por construção da expressão), então as condições valem para a MESMA
// linha de convite — não dá para "casar" convidado de um convite com dono de
// outro. É isso que impede o vazamento entre carteiras.
//
// CORREÇÃO DE SINTAXE (08/12/2026, esta rodada): a gramática de filtro do
// PocketBase não é JavaScript. `''` (aspa simples vazia) e `email:lower`
// derrubavam a validação da migração ("invalid formatted group", "unknown
// function"), e `findCollectionByNameOrId` LANÇA quando a coleção não existe,
// então o guard `if (!find…)` estourava "sql: no rows in result set". Tudo
// abaixo usa `""` para texto vazio, comparação de e-mail direta e um
// try/catch no guard. Nada mais foi mudado no desenho.
migrate(
  (app) => {
    const users = '_pb_users_auth_'
    const contasId = app.findCollectionByNameOrId('contas').id
    const cartoesId = app.findCollectionByNameOrId('cartoes_fatura').id

    // ---------- 1. coleção de compartilhamentos ----------
    // findCollectionByNameOrId LANÇA quando não existe: por isso o try/catch.
    let existe = true
    try {
      app.findCollectionByNameOrId('compartilhamentos')
    } catch (_) {
      existe = false
    }
    if (!existe) {
      const col = new Collection({
        name: 'compartilhamentos',
        type: 'base',
        listRule:
          '@request.auth.id != "" && (dono_id = @request.auth.id || convidado_id = @request.auth.id || (status = "pendente" && email = @request.auth.email))',
        viewRule:
          '@request.auth.id != "" && (dono_id = @request.auth.id || convidado_id = @request.auth.id || (status = "pendente" && email = @request.auth.email))',
        // Só o dono cria convite em nome do próprio dado, e nunca para si mesmo.
        createRule:
          '@request.auth.id != "" && dono_id = @request.auth.id && email != @request.auth.email && convidado_id = ""',
        // Só o dono muda papel e escopo. O convidado (aceitar/recusar) vai por
        // rota própria, nunca editando o registro.
        updateRule: '@request.auth.id != "" && dono_id = @request.auth.id',
        deleteRule: '@request.auth.id != "" && dono_id = @request.auth.id',
        fields: [
          {
            name: 'dono_id',
            type: 'relation',
            required: true,
            collectionId: users,
            cascadeDelete: true,
            maxSelect: 1,
          },
          // Opcional: o convite nasce 'pendente' só com o e-mail (a pessoa pode
          // ainda não ter conta) e vira 'ativo' quando alguém entra com aquele
          // e-mail — quem preenche é o hook de cadastro, não a tela.
          {
            name: 'convidado_id',
            type: 'relation',
            required: false,
            collectionId: users,
            cascadeDelete: true,
            maxSelect: 1,
          },
          { name: 'email', type: 'text', max: 200, required: false },
          { name: 'nome', type: 'text', max: 120, required: false },
          {
            name: 'papel',
            type: 'select',
            maxSelect: 1,
            required: true,
            values: ['visualizador', 'editor', 'administrador'],
          },
          {
            name: 'status',
            type: 'select',
            maxSelect: 1,
            required: true,
            values: ['pendente', 'ativo', 'revogado'],
          },
          {
            name: 'contas',
            type: 'relation',
            collectionId: contasId,
            cascadeDelete: false,
            maxSelect: 50,
            required: false,
          },
          {
            name: 'cartoes',
            type: 'relation',
            collectionId: cartoesId,
            cascadeDelete: false,
            maxSelect: 50,
            required: false,
          },
          { name: 'todas_contas', type: 'bool', required: false },
          { name: 'todos_cartoes', type: 'bool', required: false },
          { name: 'periodo_de', type: 'text', max: 30, required: false },
          { name: 'periodo_ate', type: 'text', max: 30, required: false },
          { name: 'created', type: 'autodate', onCreate: true, onUpdate: false },
          { name: 'updated', type: 'autodate', onCreate: true, onUpdate: true },
        ],
      })
      app.save(col)
    }

    const comp = app.findCollectionByNameOrId('compartilhamentos')
    const atuais = comp.indexes || []
    let temIndice = false
    for (let i = 0; i < atuais.length; i++) {
      if (String(atuais[i]).indexOf('idx_comp_par') >= 0) temIndice = true
    }
    if (!temIndice) {
      comp.indexes = atuais.concat([
        "CREATE UNIQUE INDEX idx_comp_par ON compartilhamentos (dono_id, convidado_id) WHERE status = 'ativo'",
        'CREATE INDEX idx_comp_convidado ON compartilhamentos (convidado_id, status)',
        "CREATE UNIQUE INDEX idx_comp_pendente ON compartilhamentos (dono_id, email) WHERE status = 'pendente'",
      ])
      app.save(comp)
    }

    // ---------- 2. regras das coleções de dado ----------
    // Trecho comum: "esta linha é de um convite ativo meu com este dono".
    const comum =
      '@collection.compartilhamentos.convidado_id = @request.auth.id' +
      ' && @collection.compartilhamentos.dono_id = user_id' +
      ' && @collection.compartilhamentos.status = "ativo"'

    const periodo =
      '(@collection.compartilhamentos.periodo_de = "" || data >= @collection.compartilhamentos.periodo_de)' +
      ' && (@collection.compartilhamentos.periodo_ate = "" || data <= @collection.compartilhamentos.periodo_ate)'

    const leituraLanc =
      '@request.auth.id != "" && (user_id = @request.auth.id || (' +
      comum +
      ' && (@collection.compartilhamentos.todas_contas = true' +
      ' || (conta_id != "" && @collection.compartilhamentos.contas ?= conta_id))' +
      ' && (@collection.compartilhamentos.todos_cartoes = true' +
      ' || (cartao_id != "" && @collection.compartilhamentos.cartoes ?= cartao_id))' +
      ' && ' +
      periodo +
      '))'

    const podeEscrever =
      '(@collection.compartilhamentos.papel = "editor" || @collection.compartilhamentos.papel = "administrador")'

    const escritaComum =
      '@request.auth.id != "" && (user_id = @request.auth.id || (' +
      comum +
      ' && ' +
      podeEscrever +
      ' && (@collection.compartilhamentos.todas_contas = true' +
      ' || (conta_id != "" && @collection.compartilhamentos.contas ?= conta_id))' +
      ' && (@collection.compartilhamentos.todos_cartoes = true' +
      ' || (cartao_id != "" && @collection.compartilhamentos.cartoes ?= cartao_id))' +
      ' && ' +
      periodo +
      '))'

    const lanc = app.findCollectionByNameOrId('lancamentos_user')
    lanc.listRule = leituraLanc
    lanc.viewRule = leituraLanc
    // Criar em nome da carteira: o convite é da carteira do DONO da linha que
    // está sendo criada (`user_id` do corpo), não da carteira de quem cria.
    lanc.createRule =
      '@request.auth.id != "" && (' +
      '(@request.body.user_id = @request.auth.id) || (' +
      '@collection.compartilhamentos.convidado_id = @request.auth.id' +
      ' && @collection.compartilhamentos.dono_id = @request.body.user_id' +
      ' && @collection.compartilhamentos.status = "ativo" && ' +
      podeEscrever +
      ' && (@collection.compartilhamentos.todas_contas = true' +
      ' || (@request.body.conta_id != "" && @collection.compartilhamentos.contas ?= @request.body.conta_id))' +
      ' && (@collection.compartilhamentos.todos_cartoes = true' +
      ' || (@request.body.cartao_id != "" && @collection.compartilhamentos.cartoes ?= @request.body.cartao_id))' +
      ' && (@collection.compartilhamentos.periodo_de = "" || @request.body.data >= @collection.compartilhamentos.periodo_de)' +
      ' && (@collection.compartilhamentos.periodo_ate = "" || @request.body.data <= @collection.compartilhamentos.periodo_ate)' +
      '))'
    lanc.updateRule = escritaComum
    lanc.deleteRule = escritaComum
    app.save(lanc)

    // Contas e cartões: leitura pelo escopo do convite; escrita só dono
    // (mudar limite/cadastro de cartão de outra pessoa é decisão do dono).
    const contas = app.findCollectionByNameOrId('contas')
    contas.listRule =
      '@request.auth.id != "" && (user_id = @request.auth.id || (' +
      comum +
      ' && (@collection.compartilhamentos.todas_contas = true' +
      ' || @collection.compartilhamentos.contas ?= id)))'
    contas.viewRule = contas.listRule
    app.save(contas)

    const cartoes = app.findCollectionByNameOrId('cartoes_fatura')
    cartoes.listRule =
      '@request.auth.id != "" && (user_id = @request.auth.id || (' +
      comum +
      ' && (@collection.compartilhamentos.todos_cartoes = true' +
      ' || @collection.compartilhamentos.cartoes ?= id)))'
    cartoes.viewRule = cartoes.listRule
    app.save(cartoes)

    // Categorias: o convidado precisa ver o nome/cor para a tela não mostrar
    // "sem categoria" em tudo. Leitura acompanha o convite ativo.
    const cats = app.findCollectionByNameOrId('categorias_user')
    cats.listRule = '@request.auth.id != "" && (user_id = @request.auth.id || (' + comum + '))'
    cats.viewRule = cats.listRule
    app.save(cats)

    console.log('[0044] compartilhamentos + regras de leitura/escrita aplicadas')
  },
  (app) => {
    // Volta as regras ao estado anterior (só o dono) e remove a coleção.
    const dono = '@request.auth.id != "" && user_id = @request.auth.id'
    const nomes = ['lancamentos_user', 'contas', 'cartoes_fatura', 'categorias_user']
    for (let i = 0; i < nomes.length; i++) {
      try {
        const c = app.findCollectionByNameOrId(nomes[i])
        c.listRule = dono
        c.viewRule = dono
        if (nomes[i] === 'lancamentos_user') {
          c.createRule = '@request.auth.id != "" && @request.body.user_id = @request.auth.id'
          c.updateRule = dono
          c.deleteRule = dono
        }
        app.save(c)
      } catch (err) {
        console.log('[0044] rollback ' + nomes[i] + ': ' + err)
      }
    }
    try {
      app.delete(app.findCollectionByNameOrId('compartilhamentos'))
    } catch (err) {
      console.log('[0044] rollback compartilhamentos: ' + err)
    }
  },
)
