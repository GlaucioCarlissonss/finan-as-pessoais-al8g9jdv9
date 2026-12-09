// 0046_diagnostico_join.js — teste de diagnóstico (08/12/2026).
// Regra MÍNIMA: só o convite ativo, sem escopo nenhum. Se o convidado passar a
// ver os lançamentos com esta regra, o problema está nas condições de escopo.
// Se continuar 0, o join `@collection.compartilhamentos` não está casando e o
// caminho tem de ser hook de lista, não regra de coleção.
migrate(
  (app) => {
    const lanc = app.findCollectionByNameOrId('lancamentos_user')
    const r =
      "@request.auth.id != '' && (user_id = @request.auth.id || (" +
      '@collection.compartilhamentos.convidado_id = @request.auth.id' +
      ' && @collection.compartilhamentos.dono_id = user_id' +
      ' && @collection.compartilhamentos.status = "ativo"))'
    lanc.listRule = r
    lanc.viewRule = r
    app.save(lanc)

    // O hook de convite passou a precisar espelhar o escopo em texto.
    const comp = app.findCollectionByNameOrId('compartilhamentos')
    let rs = []
    try {
      rs = app.findRecordsByFilter('compartilhamentos', '', 'created', 500, 0)
    } catch (err) {
      console.log('[0046] ' + err)
    }
    for (let i = 0; i < rs.length; i++) {
      rs[i].set('contas_txt', rs[i].getStringSlice('contas').join(','))
      rs[i].set('cartoes_txt', rs[i].getStringSlice('cartoes').join(','))
      try {
        app.save(rs[i])
      } catch (err) {
        console.log('[0046] save ' + err)
      }
    }
    console.log('[0046] regra mínima de leitura aplicada (diagnóstico)')
  },
  (app) => {
    console.log('[0046] rollback: nada a desfazer')
  },
)
