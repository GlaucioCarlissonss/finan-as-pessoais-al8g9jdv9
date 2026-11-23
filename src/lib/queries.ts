import pb from '@/lib/pocketbase/client'
import type { Categoria, Lancamento, Teto } from '@/lib/financas'

export async function carregarLancamentos(): Promise<Lancamento[]> {
  const recs = await pb.collection('lancamentos').getFullList({
    sort: 'data',
    expand: 'categoria',
  })
  return recs as unknown as Lancamento[]
}

export async function carregarCategorias(): Promise<Categoria[]> {
  const recs = await pb.collection('categorias').getFullList({ sort: 'nome' })
  return recs as unknown as Categoria[]
}

export async function carregarTetos(): Promise<Teto[]> {
  const recs = await pb.collection('tetos').getFullList({ sort: 'cartao' })
  return recs as unknown as Teto[]
}

export async function criarLancamento(dados: {
  data: string
  competencia: string
  descricao: string
  valor: number
  tipo: 'receita' | 'despesa'
  fluxo: 'R' | 'E' | 'D'
  categoria?: string
  cartao?: string
}) {
  const user = pb.authStore.model
  if (!user) throw new Error('Usuário não autenticado')
  return pb.collection('lancamentos').create({ ...dados, user_id: user.id, pago: true })
}

export async function excluirLancamento(id: string) {
  return pb.collection('lancamentos').delete(id)
}

export async function atualizarTeto(id: string, valor: number) {
  return pb.collection('tetos').update(id, { valor })
}
