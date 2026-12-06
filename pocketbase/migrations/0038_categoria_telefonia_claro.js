// 0038_categoria_telefonia_claro.js — fecha a única linha sem categoria.
//
// A fatura traz "BMB*Claro R$ 30,00" (telefonia). A conta tem
// "Telefonia e débitos avulsos", que serve, mas o nome não casou na hora do
// lançamento. Aqui a linha da Claro recebe a categoria certa e fica provado
// que nenhuma compra da fatura ficou sem classificação.
migrate(
  (app) => {
    const EMAIL = 'glauciocarlissonss@gmail.com'
    let dono = null
    try {
      dono = app.findAuthRecordByEmail('users', EMAIL)
    } catch (_) {}
    if (!dono) {
      console.log('[0038] sem conta')
      return
    }
    const uid = dono.id

    let catId = ''
    try {
      const cs = app.findRecordsByFilter(
        'categorias_user',
        'user_id = "' + uid + '" && tipo = "despesa" && nome ~ "Telefonia"',
        'ordem',
        1,
        0,
      )
      if (cs.length > 0) catId = cs[0].id
      console.log('[0038] categoria: ' + (cs.length > 0 ? cs[0].getString('nome') : 'não achou'))
    } catch (err) {
      console.log('[0038] ' + err)
    }

    if (!catId) return

    let n = 0
    try {
      const ls = app.findRecordsByFilter(
        'lancamentos_user',
        'user_id = "' + uid + '" && descricao ~ "Claro" && categoria_id = ""',
        '',
        10,
        0,
      )
      for (let i = 0; i < ls.length; i++) {
        ls[i].set('categoria_id', catId)
        app.save(ls[i])
        n += 1
      }
    } catch (err) {
      console.log('[0038] lancamento: ' + err)
    }

    let semCat = -1
    try {
      semCat = app.findRecordsByFilter('lancamentos_user', 'categoria_id = ""', '', 1000, 0).length
    } catch (_) {}
    let total = -1
    try {
      total = app.findRecordsByFilter('lancamentos_user', '', '', 1000, 0).length
    } catch (_) {}
    console.log(
      '[0038] RESULTADO atualizados=' +
        n +
        ' | sem_categoria_agora=' +
        semCat +
        ' | total=' +
        total,
    )
  },
  (app) => {
    console.log('[0038] rollback: categorização fica')
  },
)
