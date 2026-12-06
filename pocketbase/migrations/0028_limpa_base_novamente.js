// 0028_limpa_base_novamente.js — segunda limpeza para o teste do Sistemas.
//
// Ordem do dono (06/12 00:44): "pode limpar a base toda e solicitar para o BOT
// sistemas testar tudo, pois eu estou vendo que a parte de cartões ele está
// com vários em branco".
//
// Apaga: lançamentos (inclusive os meus de teste), rascunhos em aberto,
// orçamentos e objetivos. Mantém: contas, categorias, cartões — são estrutura.
migrate(
  (app) => {
    var apagar = function (col, filtro) {
      var n = 0
      try {
        var rs = app.findRecordsByFilter(col, filtro || '', '', 100000, 0)
        for (var i = 0; i < rs.length; i++) {
          try {
            app.delete(rs[i])
            n += 1
          } catch (_) {}
        }
      } catch (err) {
        console.log('[0028] ' + col + ': ' + err)
      }
      return n
    }

    var l = apagar('lancamentos_user')
    var o = apagar('orcamentos')
    var b = apagar('objetivos')
    var e = apagar('entradas_whatsapp')

    var contar = function (col) {
      try {
        return app.findRecordsByFilter(col, '', '', 100000, 0).length
      } catch (_) {
        return -1
      }
    }

    console.log(
      '[0028] RESULTADO apagados: lancamentos=' +
        l +
        ' orcamentos=' +
        o +
        ' objetivos=' +
        b +
        ' entradas=' +
        e +
        ' | agora: lancamentos=' +
        contar('lancamentos_user') +
        ' contas=' +
        contar('contas') +
        ' categorias=' +
        contar('categorias_user') +
        ' cartoes=' +
        contar('cartoes'),
    )
  },
  (app) => {
    console.log('[0028] rollback: backup em artifacts/backup-financeiro/')
  },
)
