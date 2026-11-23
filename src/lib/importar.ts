import pb from '@/lib/pocketbase/client'
import { CATEGORIAS_BASE, ROWS_BASE, TETOS_BASE, MES_BASE } from '@/lib/base2026'
import { CARTOES_BASE } from '@/lib/cartoes'

const espera = (ms: number) => new Promise((r) => setTimeout(r, ms))

async function comRetry<T>(fn: () => Promise<T>, tentativas = 5): Promise<T> {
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
      await espera(2000 * (i + 1))
    }
  }
  throw ultimo
}

/** Prefixo do marcador que identifica a linha de origem de cada lançamento importado. */
const MARCA = 'imp2026'

function todasAsLinhas(): string[] {
  return ROWS_BASE.split('|').filter(Boolean)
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

/** Remove registros antigos sem marcador de linha (importação parcial antiga). */
async function limparImportacaoAntiga(userId: string) {
  const antigos = await comRetry(() =>
    pb.collection('lancamentos').getFullList({
      filter: `user_id = "${userId}" && origem = "importacao-2026"`,
      fields: 'id',
    }),
  )
  if (antigos.length === 0) return
  const TAM = 50
  for (let i = 0; i < antigos.length; i += TAM) {
    const bloco = antigos.slice(i, i + TAM)
    const batch = pb.createBatch()
    for (const r of bloco) batch.collection('lancamentos').delete(r.id)
    try {
      await comRetry(() => batch.send())
    } catch (_) {
      /* segue: os novos registros serão marcados e os antigos não contam */
    }
    await espera(400)
  }
}

const feitos = async (userId: string): Promise<Set<string>> => {
  const recs = await comRetry(() =>
    pb.collection('lancamentos').getFullList({
      filter: `user_id = "${userId}" && origem ~ "${MARCA}"`,
      fields: 'origem',
    }),
  )
  const set = new Set<string>()
  for (const r of recs) {
    const o = String(r.origem || '')
    const idx = o.split(':')[1]
    if (idx) set.add(idx)
  }
  return set
}

/** Importa (ou completa) a base de 2026 para o usuário logado. Retomável. */
export async function importarBaseSePreciso(): Promise<{ importou: boolean; total: number }> {
  const user = pb.authStore.model
  if (!user) return { importou: false, total: 0 }

  const conf = await comRetry(() =>
    pb.collection('config').getFullList({ filter: `user_id = "${user.id}"` }),
  )
  const config: any = conf[0]

  await garantirCartoes(user.id)

  const linhas = todasAsLinhas()
  let jaFeitos = await feitos(user.id)

  // Importação parcial antiga (sem marcador por linha): limpa e refaz.
  if (jaFeitos.size === 0) {
    const total = await comRetry(() =>
      pb.collection('lancamentos').getList(1, 1, { filter: `user_id = "${user.id}"` }),
    )
    if (total.totalItems > 0) {
      await limparImportacaoAntiga(user.id)
      await comRetry(() =>
        pb.collection('lancamentos').getFullList({
          filter: `user_id = "${user.id}" && origem = ""`,
          fields: 'id',
        }),
      )
    }
  }

  if (jaFeitos.size >= linhas.length) {
    if (config && !config.importado) {
      try {
        await pb.collection('config').update(config.id, { importado: true, mes_base: MES_BASE })
      } catch (_) {
        /* configuração já consistente */
      }
    }
    return { importou: false, total: 0 }
  }

  const categorias = await carregarCategorias()
  if (categorias.length === 0) {
    throw new Error('Dicionário de categorias indisponível no banco.')
  }

  let criados = 0
  const TAM = 40
  for (let i = 0; i < linhas.length; i += TAM) {
    const bloco: { pos: number; linha: string }[] = []
    for (let j = i; j < Math.min(i + TAM, linhas.length); j++) {
      if (!jaFeitos.has(String(j))) bloco.push({ pos: j, linha: linhas[j] })
    }
    if (bloco.length === 0) continue

    const batch = pb.createBatch()
    let noLote = 0
    for (const { pos, linha } of bloco) {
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
        origem: `${MARCA}:${pos}`,
      })
      noLote++
    }
    if (noLote === 0) continue
    await comRetry(() => batch.send())
    criados += noLote
    await espera(500)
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

  const final = await feitos(user.id)
  const completo = final.size >= linhas.length

  if (config) {
    await pb.collection('config').update(config.id, {
      importado: completo,
      mes_base: MES_BASE,
      reserva_alvo: config.reserva_alvo || 51509,
    })
  } else {
    await pb.collection('config').create({
      user_id: user.id,
      importado: completo,
      reserva_alvo: 51509,
      saldo_inicial: 0,
      mes_base: MES_BASE,
    })
  }

  return { importou: criados > 0, total: criados }
}

/** Quantos lançamentos da base já estão gravados (para exibir no painel). */
export async function progressoImportacao(): Promise<{ feitos: number; total: number }> {
  const user = pb.authStore.model
  const total = todasAsLinhas().length
  if (!user) return { feitos: 0, total }
  const set = await feitos(user.id)
  return { feitos: set.size, total }
}
