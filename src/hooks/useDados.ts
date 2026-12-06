/* Carrega e mantém em memória os dados do usuário logado (contas, categorias,
   cartões, lançamentos, orçamentos, objetivos). Recarrega quando pede.
   Recebe o id do usuário para recarregar quando ele entra ou troca de conta.

   TEMPO REAL (05/12/2026): antes o hook carregava UMA vez e nunca mais. Quem
   lançava pelo WhatsApp via o app parado até apertar F5 — o dono concluiu que
   "não respondeu nada" mesmo com o lançamento gravado. Agora assina as coleções
   que as telas usam e recarrega sozinho (com debounce, para um lote de escritas
   não virar seis requisições) e também ao voltar o foco, porque celular em
   segundo plano perde o WebSocket. */
import { useCallback, useEffect, useRef, useState } from 'react'
import pb from '@/lib/pocketbase/client'
import { useRealtime } from '@/hooks/use-realtime'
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
  const temporizador = useRef<number | null>(null)

  /* silencioso = não acende o "Carregando seus dados…" na tela inteira. É o
     modo da recarga automática: piscar o spinner a cada lançamento recebido
     parece que o app travou. */
  const carregar = useCallback(async (silencioso = false) => {
    if (!pb.authStore.isValid) {
      setCarregando(false)
      return
    }
    if (!silencioso) setCarregando(true)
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
      if (!silencioso) setCarregando(false)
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

  /* Recarga em lote: um único fetch depois de 700 ms sem novidade. */
  const recargaAgendada = useCallback(
    (_evento?: unknown) => {
      if (temporizador.current) window.clearTimeout(temporizador.current)
      temporizador.current = window.setTimeout(() => {
        void carregar(true)
      }, 700)
    },
    [carregar],
  )

  const assinar = Boolean(usuarioId) && pb.authStore.isValid
  useRealtime('lancamentos_user', recargaAgendada, assinar)
  useRealtime('contas', recargaAgendada, assinar)
  useRealtime('cartoes_fatura', recargaAgendada, assinar)
  useRealtime('categorias_user', recargaAgendada, assinar)
  useRealtime('orcamentos', recargaAgendada, assinar)
  useRealtime('objetivos', recargaAgendada, assinar)

  /* Volta do segundo plano / troca de aba: o WebSocket pode ter perdido
     eventos, então recarrega em silêncio. */
  useEffect(() => {
    if (!assinar) return
    const aoVoltar = () => {
      if (document.visibilityState === 'visible') void carregar(true)
    }
    document.addEventListener('visibilitychange', aoVoltar)
    window.addEventListener('focus', aoVoltar)
    return () => {
      document.removeEventListener('visibilitychange', aoVoltar)
      window.removeEventListener('focus', aoVoltar)
    }
  }, [assinar, carregar])

  useEffect(() => {
    return () => {
      if (temporizador.current) window.clearTimeout(temporizador.current)
    }
  }, [])

  return {
    carregando,
    contas,
    categorias,
    cartoes,
    lancamentos,
    orcamentos,
    objetivos,
    // Sem argumento: as telas fazem `onSalvo={dados.recarregar}` e o React pode
    // chamar o callback com um evento, que seria lido como `silencioso`.
    recarregar: () => carregar(false),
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
