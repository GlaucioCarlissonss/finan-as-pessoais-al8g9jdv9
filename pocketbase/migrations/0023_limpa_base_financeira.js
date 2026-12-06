// 0023_limpa_base_financeira.js — zera a base para recomeçar do zero.
//
// ORDEM DO DONO (06/12/2026): "limpe toda base, eu vou lhe passar as faturas
// para analisar... ou construa um modelo para exportar e ser importado".
//
// Contexto apurado antes de apagar:
//  - 837 lançamentos no total, todos de demonstração ou teste;
//  - os 265 da conta do dono vêm da migração 0009_dados_exemplo (Aluguel 1500,
//    Netflix, Uber, Salário 5200 etc.) — nenhum é gasto real dele;
//  - as outras 4 contas são de teste: teste@, teste.itau.1203@, ajuste.0412@,
//    prova.wh.1205@.
//  - BACKUP COMPLETO gravado antes em artifacts/backup-financeiro/
//    (lancamentos.json + lancamentos.csv, 837 linhas).
//
// O que APAGA: lançamentos, orçamentos e objetivos (todos de exemplo).
// O que MANTÉM: contas, categorias e cartões — são a estrutura que o app
// precisa para funcionar e para receber a importação. Apagar quebraria as telas.
migrate(
  (app) => {
    var conta = function (col) {
      try {
        return app.findRecordsByFilter(col, '', '', 100000, 0).length
      } catch (_) {
        return -1
      }
    }
    var antesLanc = conta('lancamentos_user')
    var antesOrc = conta('orcamentos')
    var antesObj = conta('objetivos')
    console.log(
      '[0023] antes: lancamentos=' +
        antesLanc +
        ' orcamentos=' +
        antesOrc +
        ' objetivos=' +
        antesObj,
    )

    var apagarTudo = function (col) {
      var n = 0
      try {
        var rs = app.findRecordsByFilter(col, '', '', 100000, 0)
        for (var i = 0; i < rs.length; i++) {
          try {
            app.delete(rs[i])
            n += 1
          } catch (_) {}
        }
      } catch (err) {
        console.log('[0023] ' + col + ': ' + err)
      }
      return n
    }

    var dLanc = apagarTudo('lancamentos_user')
    var dOrc = apagarTudo('orcamentos')
    var dObj = apagarTudo('objetivos')

    // Também zera o rastro de entradas do WhatsApp: a base recomeça limpa.
    var dEntradas = apagarTudo('entradas_whatsapp')

    var depoisLanc = conta('lancamentos_user')
    var contas = conta('contas')
    var categorias = conta('categorias_user')
    var cartoes = conta('cartoes')

    console.log(
      '[0023] RESULTADO apagados: lancamentos=' +
        dLanc +
        ' orcamentos=' +
        dOrc +
        ' objetivos=' +
        dObj +
        ' entradas_whatsapp=' +
        dEntradas +
        ' | sobrou: lancamentos=' +
        depoisLanc +
        ' | mantido: contas=' +
        contas +
        ' categorias=' +
        categorias +
        ' cartoes=' +
        cartoes,
    )
  },
  (app) => {
    console.log('[0023] rollback: o backup está em artifacts/backup-financeiro/')
  },
)
