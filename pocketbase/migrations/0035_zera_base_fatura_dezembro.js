// 0035_zera_base_fatura_dezembro.js — limpa TUDO para receber a fatura.
//
// Ordem do dono (06/12 15:58): "limpe a base toda do sistema financeiro, zere
// tudo" e depois lance a fatura do cartão da esposa (Nubank dezembro/2026).
//
// Apaga: lançamentos, rascunhos, orçamentos, objetivos.
// Mantém: contas, categorias e cartões (estrutura) — mas o cartão da Beatriz
// será atualizado em 0036 com os dados reais da fatura.
migrate(
  (app) => {
    var apaga = function (col) {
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
        console.log('[0035] ' + col + ': ' + err)
      }
      return n
    }
    var l = apaga('lancamentos_user')
    var e = apaga('entradas_whatsapp')
    var o = apaga('orcamentos')
    var b = apaga('objetivos')
    var r = apaga('recorrentes')
    var conta = function (c) {
      try {
        return app.findRecordsByFilter(c, '', '', 100000, 0).length
      } catch (_) {
        return -1
      }
    }
    console.log(
      '[0035] apagados: lancamentos=' +
        l +
        ' entradas=' +
        e +
        ' orcamentos=' +
        o +
        ' objetivos=' +
        b +
        ' recorrentes=' +
        r +
        ' | agora: lancamentos=' +
        conta('lancamentos_user') +
        ' contas=' +
        conta('contas') +
        ' categorias=' +
        conta('categorias_user') +
        ' cartoes=' +
        conta('cartoes_fatura'),
    )
  },
  (app) => {
    console.log('[0035] rollback: backup em artifacts/backup-financeiro/')
  },
)
