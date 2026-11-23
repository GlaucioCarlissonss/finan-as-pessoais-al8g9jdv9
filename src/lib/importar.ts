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
      await espera(1500 * (i + 1))
    }
  }
  throw ultimo
}

/** Marcador que amarra cada lançamento à linha da base de origem. */
const MARCA = 'imp2026'

function todasAsLinhas(): string[] {
  return ROWS_BASE.split('|').filter(Boolean)
}

/** Devolve o índice da linha de origem, ou null se o registro não for da carga nova. */
function linhaDe(origem: string): string | null {
  const o = String(origem || '')
  if (o.indexOf(MARCA + ':') !== 0) return null
  const idx = o.split(':')[1]
  return idx || null
}

/**
 * Deixa exatamente um registro por linha da base.
 * Remove duplicatas da mesma linha e qualquer registro antigo sem marcador
 * (as cargas parciais anteriores inflavam os totais).
 */
async function deduplicar(userId: string): Promise<number> {
  const todos = await comRetry(() =>
    pb.collection('lancamentos').getFullList({
      filter: `user_id = "${userId}"`,
      fields: 'id,origem',
      sort: 'created',
    }),
  )
  const vistos = new Set<string>()
  const sobras: string[] = []
  for (const r of todos) {
    const origem = String(r.origem || '')
    // Só mexe no que é da importação da base. Lançamento manual do usuário
    // (origem "manual" ou "fatura:...") nunca é apagado por aqui.
    const daBase = origem.indexOf(MARCA + ':') === 0
    const legado = origem === 'importacao-2026'
    if (!daBase && !legado) continue

    if (legado) {
      sobras.push(r.id)
      continue
    }
    const idx = linhaDe(origem)
    if (idx === null) {
      sobras.push(r.id)
    } else if (vistos.has(idx)) {
      sobras.push(r.id)
    } else {
      vistos.add(idx)
    }
  }
  let removidos = 0
  for (const id of sobras) {
    try {
      await comRetry(() => pb.collection('lancamentos').delete(id))
      removidos++
    } catch (_) {
      /* registro já removido */
    }
    await espera(50)
  }
  return vistos.size
}

async function carregarCategorias() {
  const lista = await comRetry(() => pb.collection('categorias').getFullList({ sort: 'ordem' }))
  if (lista.length > 0) return lista
  // Dicionário vazio: cria uma vez, um por vez (o backend recusa batch).
  for (const c of CATEGORIAS_BASE) {
    try {
      await comRetry(() =>
        pb.collection('categorias').create({
          nome: c.nome,
          grupo: c.grupo,
          tipo: c.tipo,
          cartao: c.cartao,
          ordem: CATEGORIAS_BASE.findIndex((x) => x.nome === c.nome) + 1,
        }),
      )
    } catch (_) {
      /* categoria já existe */
    }
    await espera(60)
  }
  return comRetry(() => pb.collection('categorias').getFullList({ sort: 'ordem' }))
}

async function garantirCartoes(userId: string) {
  const exist = await comRetry(() =>
    pb.collection('cartoes').getList(1, 1, { filter: `user_id = "${userId}"` }),
  )
  if (exist.totalItems > 0) return
  for (const c of CARTOES_BASE) {
    try {
      await comRetry(() => pb.collection('cartoes').create({ ...c, user_id: userId }))
    } catch (_) {
      /* cartão já existe */
    }
    await espera(80)
  }
}

async function garantirTetos(userId: string) {
  const exist = await comRetry(() =>
    pb.collection('tetos').getList(1, 1, { filter: `user_id = "${userId}"` }),
  )
  if (exist.totalItems > 0) return
  for (const t of TETOS_BASE) {
    try {
      await comRetry(() =>
        pb.collection('tetos').create({
          user_id: userId,
          cartao: t.cartao,
          valor: t.valor,
          ativo: true,
        }),
      )
    } catch (_) {
      /* teto já existe */
    }
    await espera(80)
  }
}

/**
 * Sincroniza a base de 2026 do usuário. Retomável e idempotente:
 * roda de novo a cada entrada, completa o que faltar e remove sobras.
 */
export async function importarBaseSePreciso(): Promise<{ importou: boolean; total: number }> {
  const user = pb.authStore.model
  if (!user) return { importou: false, total: 0 }

  await garantirCartoes(user.id)
  await garantirTetos(user.id)

  const linhas = todasAsLinhas()
  // Primeiro limpa duplicatas/registros antigos — é o que inflava os totais.
  const jaGravados = await deduplicar(user.id)

  if (jaGravados >= linhas.length) {
    await marcarCompleto(user.id, true)
    return { importou: false, total: 0 }
  }

  const categorias = await carregarCategorias()
  if (categorias.length === 0) {
    throw new Error('Dicionário de categorias indisponível no banco.')
  }

  const vistos = new Set<string>()
  const atuais = await comRetry(() =>
    pb.collection('lancamentos').getFullList({
      filter: `user_id = "${user.id}"`,
      fields: 'origem',
    }),
  )
  for (const r of atuais) {
    const idx = linhaDe(String(r.origem || ''))
    if (idx) vistos.add(idx)
  }

  // Orçamento de tempo por carga: a próxima entrada continua de onde parou.
  const inicio = Date.now()
  const ORCAMENTO_MS = 40000
  let criados = 0

  for (let j = 0; j < linhas.length; j++) {
    if (Date.now() - inicio > ORCAMENTO_MS) break
    if (vistos.has(String(j))) continue
    const f = linhas[j].split(';')
    if (f.length < 4) continue
    const [mmdd, idx, valor, fluxo] = f
    const comp = '2026-' + mmdd.slice(0, 2)
    const cat = categorias[parseInt(idx, 10)]
    if (!cat) continue
    try {
      await comRetry(() =>
        pb.collection('lancamentos').create({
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
          origem: `${MARCA}:${j}`,
        }),
      )
      criados++
      vistos.add(String(j))
    } catch (_) {
      /* linha com problema: tenta na próxima carga */
    }
    await espera(40)
  }

  const completo = vistos.size >= linhas.length
  await marcarCompleto(user.id, completo)
  return { importou: criados > 0, total: criados }
}

async function marcarCompleto(userId: string, completo: boolean) {
  try {
    const conf = await comRetry(() =>
      pb.collection('config').getFullList({ filter: `user_id = "${userId}"` }),
    )
    if (conf[0]) {
      await pb.collection('config').update(conf[0].id, {
        importado: completo,
        mes_base: MES_BASE,
        reserva_alvo: conf[0].reserva_alvo || 51509,
      })
    } else {
      await pb.collection('config').create({
        user_id: userId,
        importado: completo,
        reserva_alvo: 51509,
        saldo_inicial: 0,
        mes_base: MES_BASE,
      })
    }
  } catch (_) {
    /* configuração é auxiliar: não bloqueia o painel */
  }
}

/** Quantas linhas da base já estão gravadas (para a tela acompanhar). */
export async function progressoImportacao(): Promise<{ feitos: number; total: number }> {
  const user = pb.authStore.model
  const total = todasAsLinhas().length
  if (!user) return { feitos: 0, total }
  const recs = await comRetry(() =>
    pb.collection('lancamentos').getFullList({
      filter: `user_id = "${user.id}"`,
      fields: 'origem',
    }),
  )
  const set = new Set<string>()
  for (const r of recs) {
    const idx = linhaDe(String(r.origem || ''))
    if (idx) set.add(idx)
  }
  return { feitos: set.size, total }
}
