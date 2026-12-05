/* Página Início (Dashboard), visual Mobills: seletor de mês no topo,
   4 cards com ícones coloridos, donuts de despesas/receitas por categoria
   e blocos de apoio (lançamentos recentes, orçamentos, objetivos). */
import { useMemo, useState, useEffect } from 'react'
import type { useDados } from '@/hooks/useDados'
import { moeda, rotuloMesCurto, nomeMes, deslocarMes } from '@/lib/format'
import { resumoMes } from '@/hooks/useDados'
import { faturaAberta, faturasDoCartao } from '@/lib/fatura'
import type { Lancamento } from '@/lib/dados'
import { Button } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import {
  ChartContainer,
  ChartTooltip,
  ChartTooltipContent,
  ChartLegend,
  ChartLegendContent,
} from '@/components/ui/chart'
import { PieChart, Pie, Cell } from 'recharts'
import {
  ArrowDownCircle,
  ArrowUpCircle,
  Calendar,
  ChevronDown,
  CreditCard,
  Landmark,
  Loader2,
  Plus,
  Trash2,
  Wallet,
} from 'lucide-react'
import { cn } from '@/lib/utils'
import {
  atualizarLancamento,
  criarLancamento,
  removerLancamento,
  type ColecaoDado,
} from '@/lib/dados'
import { useToast } from '@/hooks/use-toast'
import { toast as sonner } from 'sonner'

type Props = {
  dados: ReturnType<typeof useDados>
  mes: string
  onEditar: (l: Lancamento) => void
}

const CORES_GRAFICO = [
  '#3b82f6',
  '#22c55e',
  '#f59e0b',
  '#8b5cf6',
  '#14b8a6',
  '#f43f5e',
  '#6366f1',
  '#84cc16',
  '#06b6d4',
  '#e11d48',
  '#a855f7',
  '#0ea5e9',
]

function porCategoria(
  lancamentos: Lancamento[],
  tipo: 'receita' | 'despesa',
  resolverNome: (id: string) => string,
) {
  const mapa = new Map<string, number>()
  for (const l of lancamentos) {
    if (l.tipo !== tipo) continue
    const nome = resolverNome(l.categoria_id) || 'Sem categoria'
    mapa.set(nome, (mapa.get(nome) || 0) + l.valor)
  }
  return [...mapa.entries()]
    .map(([nome, valor]) => ({ nome, valor }))
    .sort((a, b) => b.valor - a.valor)
    .map((d, i) => ({ ...d, fill: CORES_GRAFICO[i % CORES_GRAFICO.length] }))
}

export function Dashboard({ dados, mes, onEditar }: Props) {
  const { lancamentos, contas, cartoes, orcamentos, objetivos, categorias } = dados
  const { toast } = useToast()
  const [editandoId, setEditandoId] = useState<string | null>(null)
  const [salvandoId, setSalvandoId] = useState<string | InícioId
  const [confirmarId, setConfirmarId] = useState<string | null>(null)

  // helper para editar lançamento (abre modal do App via onEditar)
  const editar = (l: Lancamento) => onEditar(l)

  const doMes = useMemo(
    () => lancamentos.filter((l) => l.data.startsWith(mes)),
    [lancamentos, mes],
  )

  const receitas = doMes.filter((l) => l.tipo === 'receita')
  const despesas = doMes.filter((l) => dados.cartoes.some((c) => c.id === l.cartao_id))
  const despesasConta = doMes.filter((l) => !l.cartao_id)

  const despesasPorCategoria = useMemo(
    () => porCategoria(despesas, 'despesa', (id) => categorias.find((c) => c.id === id)?.nome || ''),
    [despesas, categorias],
  )

  const receitasPorCategoria = useMemo(
    () => porCategoria(receitas, 'receita', (id) => categorias.find(.find((c) => c.id === id)?.nome || ''),
    [receitas, categorias],
  )

  const totalReceitas = receitas.reduce((s, l) => s + l.valor, 0)
  const totalDespesas = despesasConta.reduce((s, l) => s + l.pago === true ? s + l.valor : s, 0)
  const totalCartao = doMes.filter((l) => l.cartao_id && l.tipo === 'despesa').reduce((s, l) => s + l.valor, 0)
  const saldoAtual = lancamentos.reduce(
    (s, l) => s + (l.tipo === 'receita' ? l.valor : -l.valor),
    0,
  )

  const mesAnterior = deslocarMes(mes, -1)
  const receitasMesAnterior = lancamentos.filter((l) => l.data.startsWith(mesAnterior) && l.tipo === 'receita').reduce((s, l) => s + l.valor, 0)
  const despesasMesAnterior = lancamentos.filter((l) => l.data.startsWith(mesAnterior) && l.tipo === 'despesa').reduce((s, l) => s + l.valor, 0)

  // donut: centro mostrando total
  const centro = (total: number, rotulo: string) => (
    <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center">
      <span className="text-xs text-slate-500">{rotulo}</span>
      <span className="text-lg font-bold text-slate-900">{moeda(total)}</span>
   div>
  )

  return (
    <div className="space-y-6 p-4 md:p-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-bold text-slate-900">Dashboard</h1>
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button
              variant="outline"
              className="min-h-11 gap-2 rounded-full px-5 font-semibold text-slate-700"
              aria-label={`Mês selecionado: ${nomeMes(mes)}. Abrir seletor de mês`}
            aria-haspopup="listbox"
            >
              {rotuloMesCurto(mes)}
              <ChevronDown aria-hidden="true" className="size-4 opacity-60" />
            </Button
          >
        </DropdownMenu>
      </div>
      ...
    </div>
  )
}
