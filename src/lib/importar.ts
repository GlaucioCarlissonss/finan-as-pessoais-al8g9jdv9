import pb from '@/lib/pocketbase/client'
import { CATEGORIAS_BASE, ROWS_BASE, TETOS_BASE, MES_BASE } from '@/lib/base2026'

/** Garante que as categorias existem e devolve nome -> id */
async function mapaCategorias(): Promise<Record<string, string>> {
  const existentes = await pb.collection('categorias').getFullList({ sort: 'ordem' })
  const mapa: Record<string, string> = {}
  for (const c of existentes) mapa[c.nome] = c.id

  const faltando = CATEGORIAS_BASE.filter((c) => !mapa[c.nome])
  if (faltando.length > 0) {
    const batch = pb.createBatch()
    for (const c of faltando) {
      batch.collection('categorias').create({
        nome: c.nome,
        grupo: c.grupo,
        tipo: c.tipo,
        cartao: c.cartao,
        ordem: CATEGORIAS_BASE.findIndex((x) => x.nome === c.nome) + 1,
      })
    }
    try {
      const res = await batch.send()
      res.forEach((r, i) => {
        if (r.status >= 200 && r.status < 300 && r.body?.id) {
          mapa[faltando[i].nome] = r.body.id
        }
      })
    } catch (_) {
      const depois = await pb.collection('categorias').getFullList({ sort: 'ordem' })
      for (const c of depois) mapa[c.nome] = c.id
    }
  }
  return mapa
}

/** Importa a base de 2026 uma única vez para o usuário logado. */
export async function importarBaseSePreciso(): Promise<{ importou: boolean; total: number }> {
  const user = pb.authStore.model
  if (!user) return { importou: false, total: 0 }

  const existentes = await pb.collection('config').getFullList({
    filter: `user_id = "${user.id}"`,
  })
  let config = existentes[0]

  if (config?.importado) return { importou: false, total: 0 }

  const mapa = await mapaCategorias()
  const linhas = ROWS_BASE.split('|').filter(Boolean)

  const categorias = await pb.collection('categorias').getFullList({ sort: 'ordem' })

  let criados = 0
  const CHUNK = 40
  for (let i = 0; i < linhas.length; i += CHUNK) {
    const lote = linhas.slice(i, i + CHUNK)
    const batch = pb.createBatch()
    for (const linha of lote) {
      const f = linha.split(';')
      if (f.length < 4) continue
      const [mmdd, idx, valor, fluxo] = f
      const comp = '2026-' + mmdd.slice(0, 2)
      const cat = categorias[parseInt(idx, 10)]
      batch.collection('lancamentos').create({
        user_id: user.id,
        data: '2026-' + mmdd + ' 12:00:00.000Z',
        competencia: comp,
        descricao: cat?.nome || 'Lançamento',
        valor: parseFloat(valor),
        tipo: fluxo === 'D' ? 'despesa' : 'receita',
        fluxo,
        categoria: cat?.id || '',
        cartao: cat?.cartao || '',
        pago: comp <= MES_BASE,
        origem: 'importacao-2026',
      })
      criados++
    }
    await batch.send()
  }

  // tetos
  const tetosExist = await pb.collection('tetos').getFullList({
    filter: `user_id = "${user.id}"`,
  })
  if (tetosExist.length === 0) {
    const batch = pb.createBatch()
    for (const t of TETOS_BASE) {
      batch.collection('tetos').create({
        user_id: user.id,
        cartao: t.cartao,
        valor: t.valor,
        ativo: true,
      })
    }
    await batch.send()
  }

  // config
  if (config) {
    await pb.collection('config').update(config.id, {
      importado: true,
      reserva_alvo: config.reserva_alvo || 51509,
      mes_base: MES_BASE,
    })
  } else {
    await pb.collection('config').create({
      user_id: user.id,
      importado: true,
      reserva_alvo: 51509,
      saldo_inicial: 0,
      mes_base: MES_BASE,
    })
  }

  return { importou: true, total: criados }
}
