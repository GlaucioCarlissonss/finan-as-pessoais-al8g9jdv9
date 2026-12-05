/* Carrega e mantém em memória os dados do usuário logado (contas, categorias,
   cartões, lançamentos, orçamentos, objetivos). Recarrega quando pede.
   Recebe o id do usuário para recarregar quando ele entra ou troca de conta. */
import { useCallback, useEffect, useState } from 'react'
import pb from '@/lib/pocketbase/client'
import {
  type Cartao,
  type Categoria,
  type Conta,
  type Lancamento,
  type Objetivo,
  type Orcamento,
  garantirCategoriasPadrao,
  listar,
  listarLancamentos,
} from '@/lib/dados'

export type DadosApp = {
  carregando: boolean
  contas: Conta[]
  categorias: Categoria[]
  cartoes: Cartao[]
  lancamentos: Lancamento[]
  orcamentos: Orcamento[]
  objetivos: Objetivo[]
  recarregar: () => Promise<void>
}

export function useDados(usuarioId?: string): DadosApp {
  const [carregando, setCarregando] = useState(true)
  const [contas, setContas] = useState<Conta[]>([])
  const [categorias, setCategorias] = useState<Categoria[]>([])
  const [cartoes, setCartoes] = useState<Cartao[]>([])
  const [lancamentos, setLancamentos] = useState<Lancamento[]>([])
  const [orcamentos, setOrcamentos] = useState<Orcamento[]>([])
  const [objetivos, setObjetivos] = useState<Objetivo[]>([])

  const carregar = useCallback(async () => {
    if (!pb.authStore.isValid) {
      setCarregando(false)
      return
    }
    setCarregando(true)
    try {
      const [c, cats, k, l, o, g] = await Promise.all([
        listar<Conta>('contas', { sort: 'nome' }),
        listar<Categoria>('categorias_user', { sort: 'ordem,nome' }),
        listar<Cartao>('cartoes_fatura', { sort: 'nome' }),
        listarLancamentos(),
        listar<Orcamento>('orcamentos', { sort: '-created', expand: 'categoria_id' }),
        listar<Objetivo>('objetivos', { sort: '-created' }),
      ])
      setContas(c)
      setCategorias(cats)
      setCartoes(k)
      setLancamentos(l)
      setOrcamentos(o)
      setObjetivos(g)
    } finally {
      setCarregando(false)
    }
  }, [])

  // A dependência em usuarioId é o que dispara a carga quando o login acontece:
  // antes disso o effect rodava com o authStore vazio e nunca recarregava.
  useEffect(() => {
    if (!usuarioId || !pb.authStore.isValid) {
      setCarregando(false)
      return
    }
    let ativo = true
    ;(async () => {
      try {
        await garantirCategoriasPadrao()
      } catch (_) {
        /* sem categorias o app ainda funciona */
      }
      if (ativo) await carregar()
    })()
    return () => {
      ativo = false
    }
  }, [carregar, usuarioId])

  return {
    carregando,
    contas,
    categorias,
    cartoes,
    lancamentos,
    orcamentos,
    objetivos,
    recarregar: carregar,
  }
}

/** Resumo de um período (reexportado para as telas que importam daqui). */
export { resumoMes } from '@/lib/format'

/** Saldo atual de uma conta: inicial + receitas pagas − despesas pagas nela. */
export function saldoConta(conta: Conta, lancamentos: Lancamento[]): number {
  let saldo = conta.saldo_inicial || 0
  for (const l of lancamentos) {
    if (l.conta_id !== conta.id || !l.pago) continue
    saldo += l.tipo === 'receita' ? l.valor : -l.valor
  }
  return saldo
}

/** Saldo total (contas, sem cartões). */
export function saldoTotal(contas: Conta[], lancamentos: Lancamento[]): number {
  return contas.reduce((s, c) => s + saldoConta(c, lancamentos), 0)
}
