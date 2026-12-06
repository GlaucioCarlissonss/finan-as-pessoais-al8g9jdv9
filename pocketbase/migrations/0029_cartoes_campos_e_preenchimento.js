// 0029_cartoes_campos_e_preenchimento.js — explica e corrige o "cartão em branco".
//
// DIAGNÓSTICO (06/12/2026, medido na base de 81359):
//   A tela lê `cartoes_fatura`, que nasceu na migração 0006 com apenas
//   nome, limite_total, dia_fechamento, dia_vencimento, cor e icone.
//   A migração 0011 criou os cartões por NOME e levou só o `limite_total`
//   (vindo de `tetos`), deixando dia_fechamento/dia_vencimento em 0 — a tela
//   imprimia literalmente "fecha dia 0 · vence dia 0".
//   Os dados reais do dono (titular, final, vencimento_dia) ficaram na coleção
//   LEGADA `cartoes`, que nenhuma tela lê: daí a impressão de "campos em branco".
//
// O que esta migração faz:
//   1) cria em `cartoes_fatura` os campos `titular` e `final` (não existiam);
//   2) copia do legado, casando por dono + nome, SÓ o que está vazio hoje:
//      titular, final e dia_vencimento (de vencimento_dia).
// Não inventa dado, não sobrescreve valor preenchido e NÃO mexe em limite_total
// (ver a ressalva no laudo: o valor ali veio de `tetos`, que é teto mensal de
// gasto, não limite do cartão — trocar isso é decisão do dono).
migrate(
  (app) => {
    const TAG = '[0029]'

    // ---- 1) campos que faltavam ----
    const col = app.findCollectionByNameOrId('cartoes_fatura')
    const nomes = []
    for (let i = 0; i < col.fields.length; i++) nomes.push(col.fields[i].name)
    if (nomes.indexOf('titular') < 0) col.fields.add(new TextField({ name: 'titular', max: 60 }))
    if (nomes.indexOf('final') < 0) col.fields.add(new TextField({ name: 'final', max: 20 }))
    app.save(col)
    console.log(TAG + ' campos titular/final garantidos em cartoes_fatura')

    // ---- 2) copiar do legado o que está vazio ----
    let cartoes = []
    try {
      cartoes = app.findRecordsByFilter('cartoes', '', 'nome', 500, 0)
    } catch (err) {
      console.log(TAG + ' coleção legada indisponível: ' + err)
      return
    }
    let preenchidos = 0
    let jaOk = 0
    let semPar = 0
    for (let i = 0; i < cartoes.length; i++) {
      const antigo = cartoes[i]
      const uid = antigo.getString('user_id')
      const nome = antigo.getString('nome')
      if (!uid || !nome) continue
      let novo = null
      try {
        novo = app.findFirstRecordByFilter(
          'cartoes_fatura',
          'user_id = "' + uid + '" && nome = "' + nome.replace(/"/g, '\\"') + '"',
        )
      } catch (_) {
        novo = null
      }
      if (!novo) {
        semPar += 1
        continue
      }
      let mudou = false
      const titular = antigo.getString('titular')
      if (!novo.getString('titular') && titular) {
        novo.set('titular', titular)
        mudou = true
      }
      const final = antigo.getString('final')
      if (!novo.getString('final') && final) {
        novo.set('final', final)
        mudou = true
      }
      const venc = antigo.getFloat('vencimento_dia')
      if (Number(novo.getFloat('dia_vencimento') || 0) <= 0 && venc > 0 && venc <= 28) {
        novo.set('dia_vencimento', venc)
        mudou = true
      }
      if (mudou) {
        try {
          app.save(novo)
          preenchidos += 1
        } catch (err) {
          console.log(TAG + ' falhou ' + nome + ': ' + err)
        }
      } else {
        jaOk += 1
      }
    }
    console.log(
      TAG + ' RESULTADO preenchidos=' + preenchidos + ' jaOk=' + jaOk + ' semParNoNovo=' + semPar,
    )
  },
  (app) => {
    console.log('[0029] rollback: os campos copiados permanecem (não apagamos dado do dono)')
  },
)
