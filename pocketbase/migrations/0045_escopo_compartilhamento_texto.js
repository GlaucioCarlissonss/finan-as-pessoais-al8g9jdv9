// 0045_escopo_compartilhamento_texto.js — correção medida em 08/12/2026.
//
// A prova por HTTP (scripts/prova_compart_81359.py) mostrou o convite criado e
// ainda assim 0 lançamentos visíveis para o convidado. O casamento de escopo
// estava sendo feito com `@collection.compartilhamentos.contas ?= conta_id`
// (multi-relação contra relação) e, nessa forma, a condição não casava.
//
// Correção: o escopo por conta/cartão passa a ser casado por TEXTO
// (`contas_txt` / `cartoes_txt`, ids separados por vírgula), que é comparação
// simples de string e não depende da semântica de multi-relação dentro do join
// de `@collection`. A fonte continua sendo as relações `contas`/`cartoes`
// (usadas pela tela); esta migração só mantém a cópia em texto em dia.
migrate(
  (app) => {
    const comp = app.findCollectionByNameOrId('compartilhamentos')
    if (!comp.fields.getByName('contas_txt')) {
      comp.fields.add(new TextField({ name: 'contas_txt', max: 2000 }))
    }
    if (!comp.fields.getByName('cartoes_txt')) {
      comp.fields.add(new TextField({ name: 'cartoes_txt', max: 2000 }))
    }
    app.save(comp)

    // Backfill a partir das relações existentes.
    let todos = []
    try {
      todos = app.findRecordsByFilter('compartilhamentos', '', 'created', 500, 0)
    } catch (err) {
      console.log('[0045] leitura: ' + err)
    }
    for (let i = 0; i < todos.length; i++) {
      const r = todos[i]
      if (r.getString('contas_txt') === '') {
        r.set('contas_txt', r.getStringSlice('contas').join(','))
      }
      if (r.getString('cartoes_txt') === '') {
        r.set('cartoes_txt', r.getStringSlice('cartoes').join(','))
      }
      try {
        app.save(r)
      } catch (err) {
        console.log('[0045] save: ' + err)
      }
    }

    const comum =
      '@collection.compartilhamentos.convidado_id = @request.auth.id' +
      ' && @collection.compartilhamentos.dono_id = user_id' +
      ' && @collection.compartilhamentos.status = "ativo"'

    const escopoLanc =
      '(@collection.compartilhamentos.contas_txt = "" || conta_id != "" && @collection.compartilhamentos.contas_txt ~ conta_id)' +
      ' && (@collection.compartilhamentos.cartoes_txt = "" || cartao_id != "" && @collection.compartilhamentos.cartoes_txt ~ cartao_id)' +
      ' && (@collection.compartilhamentos.periodo_de = "" || data >= @collection.compartilhamentos.periodo_de)' +
      ' && (@collection.compartilhamentos.periodo_ate = "" || data <= @collection.compartilhamentos.periodo_ate)'

    const podeEscrever =
      '(@collection.compartilhamentos.papel = "editor" || @collection.compartilhamentos.papel = "administrador")'

    const leituraLanc =
      "@request.auth.id != '' && (user_id = @request.auth.id || (" +
      comum +
      ' && ' +
      escopoLanc +
      '))'
    const escritaLanc =
      "@request.auth.id != '' && (user_id = @request.auth.id || (" +
      comum +
      ' && ' +
      podeEscrever +
      ' && ' +
      escopoLanc +
      '))'

    const lanc = app.findCollectionByNameOrId('lancamentos_user')
    lanc.listRule = leituraLanc
    lanc.viewRule = leituraLanc
    lanc.createRule =
      "@request.auth.id != '' && (" +
      '(@request.body.user_id = @request.auth.id) || (' +
      '@collection.compartilhamentos.convidado_id = @request.auth.id' +
      ' && @collection.compartilhamentos.dono_id = @request.body.user_id' +
      ' && @collection.compartilhamentos.status = "ativo" && ' +
      podeEscrever +
      ' && (@collection.compartilhamentos.contas_txt = "" || (@request.body.conta_id != "" && @collection.compartilhamentos.contas_txt ~ @request.body.conta_id))' +
      ' && (@collection.compartilhamentos.cartoes_txt = "" || (@request.body.cartao_id != "" && @collection.compartilhamentos.cartoes_txt ~ @request.body.cartao_id))' +
      ' && (@collection.compartilhamentos.periodo_de = "" || @request.body.data >= @collection.compartilhamentos.periodo_de)' +
      ' && (@collection.compartilhamentos.periodo_ate = "" || @request.body.data <= @collection.compartilhamentos.periodo_ate)' +
      '))'
    lanc.updateRule = escritaLanc
    lanc.deleteRule = escritaLanc
    app.save(lanc)

    const contas = app.findCollectionByNameOrId('contas')
    contas.listRule =
      "@request.auth.id != '' && (user_id = @request.auth.id || (" +
      comum +
      ' && (@collection.compartilhamentos.contas_txt = "" || @collection.compartilhamentos.contas_txt ~ id)))'
    contas.viewRule = contas.listRule
    app.save(contas)

    const cartoes = app.findCollectionByNameOrId('cartoes_fatura')
    cartoes.listRule =
      "@request.auth.id != '' && (user_id = @request.auth.id || (" +
      comum +
      ' && (@collection.compartilhamentos.cartoes_txt = "" || @collection.compartilhamentos.cartoes_txt ~ id)))'
    cartoes.viewRule = cartoes.listRule
    app.save(cartoes)

    const cats = app.findCollectionByNameOrId('categorias_user')
    cats.listRule = "@request.auth.id != '' && (user_id = @request.auth.id || (" + comum + '))'
    cats.viewRule = cats.listRule
    app.save(cats)

    console.log('[0045] escopo por texto aplicado em lancamentos/contas/cartoes/categorias')
  },
  (app) => {
    console.log('[0045] rollback: campos contas_txt/cartoes_txt permanecem')
  },
)
