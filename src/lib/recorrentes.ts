/* Dados e CRUD dos modelos de lançamentos recorrentes (coleção recorrentes).
   A GERAÇÃO dos lançamentos é feita pelo cron do backend — o frontend só
   gerencia os modelos. */
import { useCallback, useEffect, useState } from 'react'
import pb from '@/lib/pocketbase/client'
import { criar, atualizar, remover, listar, type ColecaoDado } from '@/lib/dados'
import { dePocketDate, paraPocketDate } from '@/lib/format'
import { useRealtime } from '@/hooks/use-realtime'

export type Recorrente = {
  id: string
  descricao: string
  valor: number
  tipo: 'receita' | 'despesa'
  frequencia: 'semanal' | 'mensal' | 'anual'
  data_inicial: string // 'YYYY-MM-DD'
  proxima_geracao: string // 'YYYY-MM-DD' ('' quando nula)
  ativo: boolean
  categoria_id: string
  conta_id: string
  cartao_id: string
  expand?: {
    categoria_id?: { nome: string; icone: string }
    conta_id?: { nome: string }
  }
}

export type DadosRecorrente = {
  descricao: string
  valor: number
  tipo: 'receita' | 'despesa'
  frequencia: 'semanal' | 'mensal' | 'anual'
  data_inicial: string
  ativo: boolean
  conta_id?: string
  categoria_id?: string
}

/** 'YYYY-MM-DD' de um valor de data do PocketBase (string ISO ou Date). */
function soData(v: unknown): string {
  return dePocketDate(v)
}

/** Lista os modelos do usuário logado, ordenados pela próxima geração. */
export async function listarRecorrentes(): Promise<Recorrente[]> {
  const colecao = 'recorrentes' as ColecaoDado
  const lista = await listar<Recorrente>(colecao, {
    sort: 'proxima_geracao,created',
    expand: 'categoria_id,conta_id',
  })
  for (const r of lista) {
    r.data_inicial = soData(r.data_inicial)
    r.proxima_geracao = soData(r.proxima_geracao)
  }
  return lista
}

export function criarRecorrente(d: DadosRecorrente) {
  return criar<Recorrente>('recorrentes' as ColecaoDado, {
    ...d,
    data_inicial: paraPocketDate(d.data_inicial),
    categoria_id: d.categoria_id || '',
    conta_id: d.conta_id || '',
    cartao_id: '',
  })
}

export function atualizarRecorrente(id: string, d: Partial<DadosRecorrente>) {
  const corpo: Record<string, unknown> = { ...d }
  if (d.data_inicial) corpo.data_inicial = paraPocketDate(d.data_inicial)
  if (d.categoria_id !== undefined) corpo.categoria_id = d.categoria_id || ''
  if (d.conta_id !== undefined) corpo.conta_id = d.conta_id || ''
  return atualizar<Recorrente>('recorrentes' as ColecaoDado, id, corpo)
}

export function removerRecorrente(id: string) {
  return remover('recorrentes' as ColecaoDado, id)
}

/** Estados da carga inicial da lista. */
export type EstadoRecorrentes = 'carregando' | 'pronto' | 'erro'

/**
 * Mantém a lista de modelos recorrentes do usuário: carga inicial,
 * atualização em tempo real e reordenação por próxima geração.
 */
export function useRecorrentes() {
  const [recorrentes, setRecorrentes] = useState<Recorrente[]>([])
  const [estado, setEstado] = useState<EstadoRecorrentes>('carregando')

  const recarregar = useCallback(async () => {
    setEstado('carregando')
    try {
      const lista = await listarRecorrentes()
      setRecorrentes(lista)
      setEstado('pronto')
    } catch {
      setEstado('erro')
    }
  }, [])

  useEffect(() => {
    if (!pb.authStore.isValid) return
    void recarregar()
  }, [recarregar])

  useRealtime('recorrentes', () => {
    void recarregar()
  })

  return { recorrentes, estado, recarregar }
}
