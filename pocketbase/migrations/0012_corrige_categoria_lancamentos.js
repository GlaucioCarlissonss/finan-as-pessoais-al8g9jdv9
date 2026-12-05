// 0012_corrige_categoria_lancamentos.js
// A 0011 criou as categorias por usuário, mas gravou em categoria_id um id
// gerado no laço de criação e não o id do registro salvo — todos os lançamentos
// migrados ficaram com categoria inexistente ("Sem categoria" na tela).
// Aqui religamos cada lançamento à categoria certa pelo NOME, que é o que a
// 0011 preservou. Idempotente: só corrige o que não resolve.
migrate(
  (app) => {
    const TAG = '[mig0012]'

    const lancamentos = app.findRecordsByFilter('lancamentos_user', '', 'created', 0, 0)
    console.log(TAG + ' lançamentos: ' + lancamentos.length)

    // mapa por usuário: nome -> id
    const porUsuario = {}
    function mapaDo(uid) {
      if (porUsuario[uid]) return porUsuario[uid]
      const cats = app.findRecordsByFilter('categorias_user', 'user_id = {:u}', 'nome', 0, 0, {
        u: uid,
      })
      const m = {}
      for (const c of cats) m[c.getString('nome')] = c.id
      porUsuario[uid] = m
      return m
    }

    let corrigidos = 0
    let jaOk = 0
    let semCategoria = 0

    for (const l of lancamentos) {
      const uid = l.getString('user_id')
      if (!uid) continue

      const catId = l.getString('categoria_id')
      // já aponta para uma categoria que existe? não mexe.
      if (catId) {
        let existe = false
        try {
          const c = app.findRecordById('categorias_user', catId)
          existe = c.getString('user_id') === uid
        } catch (_) {
          existe = false
        }
        if (existe) {
          jaOk += 1
          continue
        }
      }

      // a descrição do lançamento é o nome da categoria de origem na 0011
      const mapa = mapaDo(uid)
      const nome = l.getString('descricao')
      const novo = mapa[nome]
      if (!novo) {
        semCategoria += 1
        continue
      }
      l.set('categoria_id', novo)
      try {
        app.save(l)
        corrigidos += 1
      } catch (err) {
        console.log(TAG + ' falhou ' + l.id + ': ' + err)
      }
    }

    console.log(
      TAG + ' corrigidos=' + corrigidos + ' jaOk=' + jaOk + ' semCategoria=' + semCategoria,
    )
  },
  (app) => {
    console.log('[mig0012] sem rollback automático')
  },
)
