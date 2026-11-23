import pb from '@/lib/pocketbase/client'
import { CATEGORIAS_BASE, ROWS_BASE, TETOS_BASE, MES_BASE } from '@/lib/base2026'

/** Garante que as categorias do dicionário existem e devolve a lista ordenada. */
async function carregarCategorias() {
  let existentes = await pb.collection('categorias').getFullList({ sort: 'ordem' })
  if (existentes.length === 0) {
    for (const c of CATEGORIAS_BASE) {
      try {
        await pb.collection('categorias').create({
          nome: c.nome,
          grupo: c.grupo,
          tipo: c.tipo,
          cartao: c.cartao,
          ordem: CATEGORIAS_BASE.findIndex((x) => x.nome === c.nome) + 1,
        })
      } catch (_) {
        /* categoria já existe ou não pode ser criada pelo app: segue */
      }
    }
    existentes = await pb.collection('categorias').getFullList({ sort: 'ordem' })
  }
  return existentes
}

/** Importa a base de 2026 uma única vez para o usuário logado. */
export async function importarBaseSePreciso(): Promise<{ importou: boolean; total: number }> {
  const user = pb.authStore.model
  if (!user) return { importou: false, total: 0 }

  const conf = await pb.collection('config').getFullList({ filter: `user_id = "${user.id}"` })
  let config: any = conf[0]

  const jaTem = await pb
    .collection('lancamentos')
    .getList(1, 1, { filter: `user_id = "${user.id}"` })
  if (jaTem.totalItems > 0) {
    if (config && !config.importado) {
      await pb.collection('config').update(config.id, { importado: true, mes_base: MES_BASE })
    }
    return { importou: false, total: 0 }
  }

  const categorias = await carregarCategorias()
  const linhas = ROWS_BASE.split('|').filter(Boolean)

  let criados = 0
  for (const linha of linhas) {
    const f = linha.split(';')
    if (f.length < 4) continue
    const [mmdd, idx, valor, fluxo] = f
    const comp = '2026-' + mmdd.slice(0, 2)
    const cat = categorias[parseInt(idx, 10)]
    await pb.collection('lancamentos').create({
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

  const tetosExist = await pb
    .collection('tetos')
    .getList(1, 1, { filter: `user_id = "${user.id}"` })
  if (tetosExist.totalItems === 0) {
    for (const t of TETOS_BASE) {
      try {
        await pb.collection('tetos').create({
          user_id: user.id,
          cartao: t.cartao,
          valor: t.valor,
          ativo: true,
        })
      } catch (_) {
        /* ignora duplicado */
      }
    }
  }

  if (config) {
    await pb.collection('config').update(config.id, { importado: true, mes_base: MES_BASE })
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
