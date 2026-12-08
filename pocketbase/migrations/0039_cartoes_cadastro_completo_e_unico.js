// 0039_cartoes_cadastro_completo_e_unico.js — pedido do dono (08/12/2026):
// "Cartão Itaú aparece sem titular e sem final; Cartão Nubank diz titular e final
//  não informados; o cartão da esposa (Nubank final 8988) não está completo."
//
// MEDIDO na base (08/12, cartoes_fatura, 7 cartões / 1 dono):
//   Itaú             titular=Glaucio final=9687 limite=5200 fech=0 venc=10 cor=""
//   Bradesco         titular=Glaucio final=1095/6514 limite=1650 fech=0 venc=10 cor=""
//   C&A              titular=Beatriz final=3504 limite=85 fech=0 venc=12 cor=""
//   Renner           titular=Beatriz final=2150 limite=170 fech=0 venc=10 cor=""
//   Carrefour        titular=Glaucio final=""   limite=90 fech=0 venc=14 cor=""
//   Nubank (Glaucio) titular=Glaucio final=""   limite=0  fech=0 venc=0  cor=""
//   Nubank (esposa)  titular=Beatriz final=""   limite=1030 fech=0 venc=9 cor=""
//   -> o `limite_total` de cartoes_fatura é CÓPIA do teto mensal (coleção
//      `tetos`: 5200/1650/1030/170/85/90), não o limite real do cartão.
//   -> `dia_fechamento` = 0 em TODOS; a 0036 preencheu o da esposa e o
//      estado do preview voltou atrás.
//   -> `cor` vazia em todos: `linear-gradient(135deg, , cc)` é descartado pelo
//      navegador e todos os cartões saem na cor padrão.
//   -> os dados reais (titular, final, limite do cartão, vencimento) vivem na
//      coleção LEGADA `cartoes`, que nenhuma tela lê.
//
// O que esta migração faz, e só isso:
//   1) junta duplicatas (mesmo dono + mesmo nome normalizado + mesmo final),
//      mantendo o registro mais completo e apagando o resíduo SOMENTE quando
//      ele não tem nenhum lançamento apontando para ele;
//   2) preenche titular / final / vencimento / limite real / cor a partir do
//      legado, SÓ onde está vazio (não sobrescreve o que o dono já digitou);
//   3) aplica os dados que o dono passou na ordem de 08/12 para o cartão da
//      esposa (Beatriz Sabino de Souza, final 8988, limite 6900, fecha 2,
//      vence 9) — dado dele, não invenção;
//   4) cria os índices que impedem o próximo seed de repetir cartão:
//      único (user_id, final) para final informado e único (user_id, nome).
//
// NÃO mexe em `tetos` (o teto mensal de gasto continua lá) e não apaga
// lançamento nenhum.
migrate(
  (app) => {
    const TAG = '[0039]'

    function norm(s) {
      var t = String(s || '').toLowerCase()
      t = t.replace(/[áàâãä]/g, 'a')
      t = t.replace(/[éèêë]/g, 'e')
      t = t.replace(/[íìîï]/g, 'i')
      t = t.replace(/[óòôõö]/g, 'o')
      t = t.replace(/[úùûü]/g, 'u')
      t = t.replace(/ç/g, 'c')
      t = t.replace(/^cart[aã]o\s+/, '')
      t = t.replace(/\s+/g, ' ')
      return t.trim()
    }

    const CORES = {
      itau: '#ec7000',
      bradesco: '#cc092f',
      'nubank (esposa)': '#820ad1',
      'nubank (glaucio)': '#6a1b9a',
      renner: '#e30613',
      'c&a': '#0d3b66',
      carrefour: '#004e9a',
    }

    // ---------- 1) junta duplicatas do seed ----------
    let todos = []
    try {
      todos = app.findRecordsByFilter('cartoes_fatura', '', 'created', 2000, 0)
    } catch (err) {
      console.log(TAG + ' falha ao listar cartoes_fatura: ' + err)
      return
    }

    const grupos = {}
    for (let i = 0; i < todos.length; i++) {
      const r = todos[i]
      const chave =
        String(r.getString('user_id')) +
        '|' +
        norm(r.getString('nome')) +
        '|' +
        String(r.getString('final')).trim()
      if (!grupos[chave]) grupos[chave] = []
      grupos[chave].push(r)
    }

    let apagados = 0
    for (const chave in grupos) {
      const lista = grupos[chave]
      if (lista.length < 2) continue
      lista.sort(function (a, b) {
        const pa =
          (a.getString('titular') ? 1 : 0) +
          (a.getString('final') ? 1 : 0) +
          (a.getFloat('limite_total') > 0 ? 1 : 0)
        const pb =
          (b.getString('titular') ? 1 : 0) +
          (b.getString('final') ? 1 : 0) +
          (b.getFloat('limite_total') > 0 ? 1 : 0)
        return pb - pa
      })
      for (let i = 1; i < lista.length; i++) {
        const sobra = lista[i]
        // countRecords NÃO filtra no JSVM: contar por findRecordsByFilter
        let usados = 1
        try {
          usados = app.findRecordsByFilter(
            'lancamentos_user',
            'cartao_id = "' + sobra.id + '"',
            '',
            1,
            0,
          ).length
        } catch (_) {
          usados = 1 // na dúvida, não apaga
        }
        if (usados > 0) {
          console.log(TAG + ' duplicata PRESERVADA (tem lancamento): ' + sobra.id)
          continue
        }
        try {
          app.delete(sobra)
          apagados += 1
        } catch (err) {
          console.log(TAG + ' nao apagou ' + sobra.id + ': ' + err)
        }
      }
    }
    console.log(TAG + ' duplicatas apagadas=' + apagados)

    // ---------- 2) legado por (user_id, nome) ----------
    let legado = []
    try {
      legado = app.findRecordsByFilter('cartoes', '', 'nome', 1000, 0)
    } catch (err) {
      console.log(TAG + ' sem colecao legada: ' + err)
    }

    // ---------- 3) preenche o que falta ----------
    try {
      todos = app.findRecordsByFilter('cartoes_fatura', '', 'created', 2000, 0)
    } catch (_) {
      todos = []
    }

    let preenchidos = 0
    let jaOk = 0

    for (let i = 0; i < todos.length; i++) {
      const c = todos[i]
      const uid = c.getString('user_id')
      const nome = String(c.getString('nome') || '').trim()
      if (!uid || !nome) continue

      let antigo = null
      for (let j = 0; j < legado.length; j++) {
        if (legado[j].getString('user_id') === uid && legado[j].getString('nome') === nome) {
          antigo = legado[j]
          break
        }
      }

      let mudou = false

      if (!c.getString('titular') && antigo) {
        const tit = String(antigo.getString('titular') || '').trim()
        if (tit) {
          c.set('titular', tit)
          mudou = true
        }
      }

      if (!c.getString('final') && antigo) {
        const fin = String(antigo.getString('final') || '').trim()
        if (fin) {
          c.set('final', fin)
          mudou = true
        }
      }

      if (Number(c.getFloat('dia_vencimento') || 0) <= 0 && antigo) {
        const venc = Number(antigo.getFloat('vencimento_dia') || 0)
        if (venc >= 1 && venc <= 28) {
          c.set('dia_vencimento', venc)
          mudou = true
        }
      }

      // limite real: troca quando o atual é zero OU quando é igual ao teto
      // mensal do cartão (cópia da 0011). Se o dono já pôs outro valor, fica.
      if (antigo) {
        const real = Number(antigo.getFloat('limite_total') || 0)
        const atual = Number(c.getFloat('limite_total') || 0)
        let teto = -1
        try {
          const t = app.findFirstRecordByFilter(
            'tetos',
            'cartao = "' + nome.replace(/"/g, '\\"') + '"',
          )
          teto = Number(t.getFloat('valor') || 0)
        } catch (_) {
          teto = -1
        }
        if (real > 0 && (atual <= 0 || (teto >= 0 && Math.abs(atual - teto) < 0.005))) {
          c.set('limite_total', real)
          mudou = true
        }
      }

      if (!c.getString('cor')) {
        const cor = CORES[norm(nome)]
        if (cor) {
          c.set('cor', cor)
          mudou = true
        }
      }

      // dados que o dono passou na ordem de 08/12 (autoritativos)
      if (norm(nome) === 'nubank (esposa)') {
        c.set('titular', 'Beatriz Sabino de Souza')
        c.set('final', '8988')
        c.set('limite_total', 6900)
        c.set('dia_fechamento', 2)
        c.set('dia_vencimento', 9)
        c.set('cor', '#820ad1')
        mudou = true
      }

      if (mudou) {
        try {
          app.save(c)
          preenchidos += 1
          console.log(
            TAG +
              ' ' +
              nome +
              ' -> titular=' +
              (c.getString('titular') || '-') +
              ' final=' +
              (c.getString('final') || '-') +
              ' limite=' +
              c.getFloat('limite_total') +
              ' fech=' +
              c.getFloat('dia_fechamento') +
              ' venc=' +
              c.getFloat('dia_vencimento') +
              ' cor=' +
              (c.getString('cor') || '-'),
          )
        } catch (err) {
          console.log(TAG + ' falhou ' + nome + ': ' + err)
        }
      } else {
        jaOk += 1
      }
    }
    console.log(TAG + ' RESULTADO preenchidos=' + preenchidos + ' jaOk=' + jaOk)

    // ---------- 4) índices (por último, depois de limpar as duplicatas) ----------
    const col = app.findCollectionByNameOrId('cartoes_fatura')
    const atuais = []
    for (let i = 0; i < (col.indexes || []).length; i++) atuais.push(col.indexes[i])

    function temIndice(nomeIndice) {
      for (let j = 0; j < atuais.length; j++) {
        if (atuais[j].indexOf(nomeIndice) >= 0) return true
      }
      return false
    }

    const novos = []
    if (!temIndice('idx_cartoes_fatura_user_final')) {
      novos.push(
        "CREATE UNIQUE INDEX idx_cartoes_fatura_user_final ON cartoes_fatura (user_id, final) WHERE final != ''",
      )
    }
    if (!temIndice('idx_cartoes_fatura_user_nome')) {
      novos.push(
        'CREATE UNIQUE INDEX idx_cartoes_fatura_user_nome_final ON cartoes_fatura (user_id, nome COLLATE NOCASE, final)',
      )
    }

    if (novos.length > 0) {
      col.indexes = atuais.concat(novos)
      try {
        app.save(col)
        console.log(TAG + ' indices criados: ' + novos.length)
      } catch (err) {
        console.log(TAG + ' indice recusado (ainda ha duplicata?): ' + err)
      }
    } else {
      console.log(TAG + ' indices ja existiam')
    }
  },
  (app) => {
    console.log('[0039] rollback: dados preenchidos permanecem (não apagamos dado do dono)')
  },
)
