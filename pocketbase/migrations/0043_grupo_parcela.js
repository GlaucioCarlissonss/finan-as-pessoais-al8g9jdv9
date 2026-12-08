// 0043_grupo_parcela.js — pedido do dono (08/12/2026):
//
//   \"editar lançamento PARCELADO escolhendo o ALCANCE: só esta parcela, esta e
//    as seguintes, ou todas. Preciso de um identificador de grupo. Sugiro campo
//    `grupo_parcela` (text), preenchido na importação e no manual; eu preencho
//    nos meus. chave_externa e descricao não bastam (duas compras iguais em
//    dias diferentes).\"
//
// Por que texto e não a soma de descrição+valor: duas compras idênticas em dias
// diferentes têm o mesmo texto, o mesmo valor e o mesmo número de parcelas.
// Juntar as duas faria a edição de uma mexer na outra — o erro que ele pediu
// para evitar. Um id opaco por compra resolve; quem importa ou lança escreve nele.
//
// Preenchimento retroativo (só o que dá para saber sem adivinhar): as linhas que
// vieram de uma MESMA leitura de fatura têm a mesma mensagem de origem
// (chave_externa 'wa:<mensagem>#<n>'). Dentro dessa importação, descrição +
// parcela_total separam uma compra da outra. A chave fica
// 'fat:<mensagem>:<parcela_total>:<início da descrição>'. Nada é apagado; linha
// sem parcela fica sem grupo, e o dono pode preencher pelo modal.
migrate(
  (app) => {
    const col = app.findCollectionByNameOrId('lancamentos_user')

    if (!col.fields.getByName('grupo_parcela')) {
      col.fields.add(new TextField({ name: 'grupo_parcela', max: 60, required: false }))
    }

    const atuais = col.indexes || []
    let temIndice = false
    for (let i = 0; i < atuais.length; i++) {
      if (String(atuais[i]).indexOf('idx_lanc_user_grupo') >= 0) temIndice = true
    }
    if (!temIndice) {
      col.indexes = atuais.concat([
        'CREATE INDEX idx_lanc_user_grupo ON lancamentos_user (user_id, grupo_parcela)',
      ])
    }
    app.save(col)

    // Retroativo: a importação da fatura grava 'wa:<mensagem>#<n>' por item.
    // A mensagem identifica a leitura; descrição + parcela_total separam a compra.
    // Apóstrofo dentro da string SQL vai em aspa simples, e a query em aspa dupla
    // de JavaScript — o contrário quebra o parser do migration runner.
    app
      .db()
      .newQuery(
        'UPDATE lancamentos_user ' +
          "SET grupo_parcela = 'fat:' || " +
          "  substr(chave_externa, 6, instr(chave_externa, '#') - 6) || ':' || " +
          "  parcela_total || ':' || substr(lower(descricao), 1, 24) " +
          "WHERE (grupo_parcela IS NULL OR grupo_parcela = '') " +
          '  AND parcela_total IS NOT NULL AND parcela_total > 1 ' +
          "  AND chave_externa LIKE 'wa:%#%' ",
      )
      .execute()

    let grupos = 0
    let comGrupo = 0
    try {
      const r = app.findRecordsByFilter('lancamentos_user', "grupo_parcela != ''", '', 5000, 0)
      const vistos = {}
      for (let i = 0; i < r.length; i++) {
        comGrupo += 1
        const g = r[i].getString('grupo_parcela')
        if (g && !vistos[g]) {
          vistos[g] = true
          grupos += 1
        }
      }
    } catch (err) {
      console.log('[0043] contagem falhou: ' + err)
    }
    console.log(
      '[0043] grupo_parcela criado; ' + comGrupo + ' parcela(s) em ' + grupos + ' grupo(s)',
    )
  },
  (app) => {
    // O campo guarda dado do dono: o rollback não o apaga.
    console.log('[0043] rollback: grupo_parcela permanece')
  },
)
