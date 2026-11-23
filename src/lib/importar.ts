import pb from '@/lib/pocketbase/client'
import { CATEGORIAS_BASE, ROWS_BASE, TETOS_BASE, MES_BASE } from '@/lib/base2026'
import { CARTOES_BASE } from '@/lib/cartoes'

const espera = (ms: number) => new Promise((r) => setTimeout(r, ms))

async function comRetry<T>(fn: () => Promise<T>, tentativas = 4): Promise<T> {
  let ultimo: any
  for (let i = 0; i < tentativas; i++) {
    try {
      return await fn()
    } catch (e: any) {
      ultimo = e
      const msg = String(e?.message || '')
      const transitorio =
        e?.status === 429 || e?.status === 0 || /rate|too many|timeout|network/i.test(msg)
      if (!transitorio) throw e
      await espera(2500 * (i + 1))
    }
  }
  throw ultimo
}

async function carregarCategorias() {
  let lista = await comRetry(() => pb.collection('categorias').getFullList({ sort: 'ordem' }))
  if (lista.length === 0) {
    const batch = pb.createBatch()
    for (const c of CATEGORIAS_BASE) {
      batch.collection('categorias').create({
        nome: c.nome,
        grupo: c.grupo,
        tipo: c.tipo,
        cartao: c.cartao,
        ordem: CATEGORIAS_BASE.findIndex((x) => x.nome === c.nome) + 1,
      })
    }
    try {
      await comRetry(() => batch.send())
    } catch (_) {
      /* se o app não puder criar categorias, seguimos com o que existir */
    }
    lista = await comRetry(() => pb.collection('categorias').getFullList({ sort: 'ordem' }))
  }
  return lista
}

/** Carrega limite, juros e parcelas futuras de cada cartão (uma vez por usuário). */
async function garantirCartoes(userId: string) {
  const exist = await comRetry(() =>
    pb.collection('cartoes').getList(1, 1, { filter: `user_id = "${userId}"` }),
  )
  if (exist.totalItems > 0) return
  for (const c of CARTOES_BASE) {
    try {
      await pb.collection('cartoes').create({ ...c, user_id: userId })
    } catch (_) {
      /* cartão já existe para este usuário */
    }
  }
}

/** Importa a base de 2026 uma única vez para o usuário logado. */
export async function importarBaseSePreciso(): Promise<{ importou: boolean; total: number }> {
  const user = pb.authStore.model
  if (!user) return { importou: false, total: 0 }

  const conf = await comRetry(() =>
    pb.collection('config').getFullList({ filter: `user_id = "${user.id}"` }),
  )
  const config: any = conf[0]

  const jaTem = await comRetry(() =>
    pb.collection('lancamentos').getList(1, 1, { filter: `user_id = "${user.id}"` }),
  )
  if (jaTem.totalItems > 0) {
    if (config && !config.importado) {
      try {
        await pb.collection('config').update(config.id, { importado: true, mes_base: MES_BASE })
      } catch (_) {
        /* configuração já existe: seguir sem bloquear a leitura */
      }
    }
    // Mesmo com lançamentos já importados, garante cartões (dados de fatura).
    await garantirCartoes(user.id)
    return { importou: false, total: 0 }
  }

  const categorias = await carregarCategorias()
  if (categorias.length === 0) {
    throw new Error('Dicionário de categorias indisponível no banco.')
  }

  const linhas = ROWS_BASE.split('|').filter(Boolean)
  let criados = 0

  // Lotes de 50: uma requisição HTTP por lote, em vez de uma por lançamento.
  const TAM = 50
  for (let i = 0; i < linhas.length; i += TAM) {
    const bloco = linhas.slice(i, i + TAM)
    const batch = pb.createBatch()
    let noLote = 0
    for (const linha of bloco) {
      const f = linha.split(';')
      if (f.length < 4) continue
      const [mmdd, idx, valor, fluxo] = f
      const comp = '2026-' + mmdd.slice(0, 2)
      const cat = categorias[parseInt(idx, 10)]
      if (!cat) continue
      batch.collection('lancamentos').create({
        user_id: user.id,
        data: '2026-' + mmdd + ' 12:00:00.000Z',
        competencia: comp,
        descricao: cat.nome,
        valor: parseFloat(valor),
        tipo: fluxo === 'D' ? 'despesa' : 'receita',
        fluxo,
        categoria: cat.id,
        cartao: cat.cartao || '',
        pago: comp <= MES_BASE,
        origem: 'importacao-2026',
      })
      noLote++
    }
    if (noLote === 0) continue
    await comRetry(() => batch.send())
    criados += noLote
    await espera(600)
  }

  const tetosExist = await comRetry(() =>
    pb.collection('tetos').getList(1, 1, { filter: `user_id = "${user.id}"` }),
  )
  if (tetosExist.totalItems === 0) {
    const batch = pb.createBatch()
    for (const t of TETOS_BASE) {
      batch
        .collection('tetos')
        .create({ user_id: user.id, cartao: t.cartao, valor: t.valor, ativo: true })
    }
    try {
      await comRetry(() => batch.send())
    } catch (_) {
      /* tetos já existem: não bloqueia o uso do painel */
    }
  }

  await garantirCartoes(user.id)

  if (config) {
    await pb.collection('config').update(config.id, {
      importado: criados > 0,
      mes_base: MES_BASE,
      reserva_alvo: config.reserva_alvo || 51509,
    })
  } else {
    await pb.collection('config').create({
      user_id: user.id,
      importado: criados > 0,
      reserva_alvo: 51509,
      saldo_inicial: 0,
      mes_base: MES_BASE,
    })
  }

  return { importou: criados > 0, total: criados }
}
