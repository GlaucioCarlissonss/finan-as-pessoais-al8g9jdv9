/* Relatórios: pizza de despesas/renda por categoria, evolução mensal
   (renda vs despesas) e exportação CSV do período.

   CORREÇÃO DE DINHEIRO (08/12/2026): o relatório somava estorno/desconto de
   fatura como receita. Agora há três naturezas — Renda, Devoluções e Despesas —
   e o resultado é renda − despesas + devoluções. */
import { useMemo, useState } from 'react'
import { useToast } from '@/hooks/use-toast'
import { type DadosApp } from '@/hooks/useDados'
import { moeda, rotuloMes, rotuloMesCurto } from '@/lib/format'
import { ehCreditoDeFatura, totaisDoPeriodo } from '@/lib/ajustes'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { ChevronLeft, ChevronRight, Download } from 'lucide-react'
import { PilhaLancamentos } from '@/components/PilhaLancamentos'
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts'

type Props = { dados: DadosApp; mes: string; onMes: (m: string) => void }

const CORES_GRAFICO = [
  '#10b981',
  '#ef4444',
  '#f59e0b',
  '#3b82f6',
  '#8b5cf6',
  '#ec4899',
  '#14b8a6',
  '#f97316',
  '#06b6d4',
  '#84cc16',
  '#6366f1',
  '#64748b',
]

export default function Relatorios({ dados, mes, onMes }: Props) {
  const { lancamentos, categorias } = dados
  const [escopo, setEscopo] = useState<'mes' | 'ano'>('mes')
  const [ano] = useState(() => new Date().getFullYear())
  const { toast } = useToast()

  const inicio = escopo === 'mes' ? mes : `${ano}-01`
  const fim = escopo === 'mes' ? mes : `${ano}-12`

  const { renda, devolucoes, despesas, resultado } = useMemo(
    () => totaisDoPeriodo(lancamentos, inicio, fim),
    [lancamentos, inicio, fim],
  )

  const porCategoria = useMemo(() => {
    const noPeriodo = lancamentos.filter(
      (l) => l.data.slice(0, 7) >= inicio && l.data.slice(0, 7) <= fim,
    )
    function agrupar(natureza: 'renda' | 'devolucao' | 'despesa') {
      const mapa = new Map<string, number>()
      for (const l of noPeriodo) {
        const ehRenda = l.tipo === 'receita' && !ehCreditoDeFatura(l)
        const ehDevolucao = ehCreditoDeFatura(l)
        const pertence =
          (natureza === 'renda' && ehRenda) ||
          (natureza === 'devolucao' && ehDevolucao) ||
          (natureza === 'despesa' && l.tipo === 'despesa')
        if (!pertence) continue
        const id = l.categoria_id || 'sem'
        mapa.set(id, (mapa.get(id) || 0) + l.valor)
      }
      return Array.from(mapa.entries())
        .map(([id, valor]) => {
          const cat = categorias.find((c) => c.id === id)
          return {
            nome: cat ? `${cat.icone} ${cat.nome}` : 'Sem categoria',
            valor,
            cor: cat?.cor || '#94a3b8',
          }
        })
        .sort((a, b) => b.valor - a.valor)
    }
    return { renda: agrupar('renda'), devolucao: agrupar('devolucao'), despesa: agrupar('despesa') }
  }, [lancamentos, categorias, inicio, fim])

  const evolucao = useMemo(() => {
    const somar = (ls: typeof lancamentos) => ({
      renda: ls
        .filter((l) => l.tipo === 'receita' && !ehCreditoDeFatura(l))
        .reduce((s, l) => s + l.valor, 0),
      devolucoes: ls.filter((l) => ehCreditoDeFatura(l)).reduce((s, l) => s + l.valor, 0),
      despesas: ls.filter((l) => l.tipo === 'despesa').reduce((s, l) => s + l.valor, 0),
    })
    if (escopo === 'mes') {
      const dias = new Date(Number(mes.slice(0, 4)), Number(mes.slice(5, 7)), 0).getDate()
      return Array.from({ length: dias }, (_, i) => {
        const dia = String(i + 1).padStart(2, '0')
        const data = `${mes}-${dia}`
        return { rotulo: dia, ...somar(lancamentos.filter((l) => l.data === data)) }
      })
    }
    return Array.from({ length: 12 }, (_, i) => {
      const m = String(i + 1).padStart(2, '0')
      return {
        rotulo: rotuloMesCurto(`${ano}-${m}`),
        ...somar(lancamentos.filter((l) => l.data.slice(0, 7) === `${ano}-${m}`)),
      }
    })
  }, [lancamentos, escopo, mes, ano])

  function exportarCsv() {
    const linhas = lancamentos
      .filter((l) => l.data.slice(0, 7) >= inicio && l.data.slice(0, 7) <= fim)
      .sort((a, b) => a.data.localeCompare(b.data))
    const cabecalho = 'data;natureza;descricao;categoria;valor;pago;conta;cartao;tags'
    const corpo = linhas.map((l) => {
      const cat = categorias.find((c) => c.id === l.categoria_id)
      const conta = dados.contas.find((c) => c.id === l.conta_id)
      const cartao = dados.cartoes.find((c) => c.id === l.cartao_id)
      const natureza = ehCreditoDeFatura(l) ? 'devolucao' : l.tipo
      return [
        l.data,
        natureza,
        `"${l.descricao.replace(/"/g, '""')}"`,
        cat ? cat.nome : '',
        l.valor.toFixed(2).replace('.', ','),
        l.pago ? 'sim' : 'não',
        conta ? conta.nome : '',
        cartao ? cartao.nome : '',
        `"${l.tags || ''}"`,
      ].join(';')
    })
    const csv = '\uFEFF' + [cabecalho, ...corpo].join('\n')
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = `relatorio-${inicio}${fim !== inicio ? `-a-${fim}` : ''}.csv`
    document.body.appendChild(a)
    a.click()
    a.remove()
    URL.revokeObjectURL(url)
    toast({ title: 'CSV exportado', description: `${linhas.length} lançamento(s) do período.` })
  }

  return (
    <div className="space-y-4 p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h1 className="text-xl font-bold text-slate-900">Relatórios</h1>
        <div className="flex items-center gap-2">
          <Select value={escopo} onValueChange={(v) => setEscopo(v as 'mes' | 'ano')}>
            <SelectTrigger aria-label="Período do relatório" className="w-32">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="mes">Por mês</SelectItem>
              <SelectItem value="ano">Por ano</SelectItem>
            </SelectContent>
          </Select>
          <Button variant="outline" size="sm" onClick={exportarCsv}>
            <Download aria-hidden="true" className="size-4" /> CSV
          </Button>
        </div>
      </div>

      <div className="flex items-center justify-center gap-1">
        {escopo === 'mes' ? (
          <>
            <Button
              variant="ghost"
              size="icon"
              aria-label="Mês anterior"
              onClick={() => onMes(deslocado(mes, -1))}
            >
              <ChevronLeft aria-hidden="true" />
            </Button>
            <span className="min-w-36 text-center text-sm font-semibold text-slate-700">
              {rotuloMes(mes)}
            </span>
            <Button
              variant="ghost"
              size="icon"
              aria-label="Próximo mês"
              onClick={() => onMes(deslocado(mes, 1))}
            >
              <ChevronRight aria-hidden="true" />
            </Button>
          </>
        ) : (
          <span className="text-sm font-semibold text-slate-700">Ano {ano}</span>
        )}
      </div>

      <div className="grid grid-cols-2 gap-2 lg:grid-cols-4">
        <Card>
          <CardContent className="p-3">
            <p className="text-xs text-slate-500">Renda</p>
            <p className="text-base font-bold tabular-nums text-emerald-600">{moeda(renda)}</p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-3">
            <p className="text-xs text-slate-500">Devoluções e estornos</p>
            <p className="text-base font-bold tabular-nums text-teal-700">{moeda(devolucoes)}</p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-3">
            <p className="text-xs text-slate-500">Despesas</p>
            <p className="text-base font-bold tabular-nums text-rose-600">{moeda(despesas)}</p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-3">
            <p className="text-xs text-slate-500">Resultado</p>
            <p
              className={`text-base font-bold tabular-nums ${resultado >= 0 ? 'text-slate-900' : 'text-rose-600'}`}
            >
              {moeda(resultado)}
            </p>
            <p className="text-[11px] text-slate-500">renda − despesas + devoluções</p>
          </CardContent>
        </Card>
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <GraficoPizza titulo="Despesas por categoria" dados={porCategoria.despesa} />
        <GraficoPizza titulo="Renda por categoria" dados={porCategoria.renda} />
      </div>

      {porCategoria.devolucao.length > 0 && (
        <GraficoPizza titulo="Devoluções e estornos por categoria" dados={porCategoria.devolucao} />
      )}

      <Card>
        <CardHeader className="pb-0">
          <CardTitle className="text-base">
            {escopo === 'mes' ? 'Evolução diária' : 'Evolução mensal'} — renda vs despesas
          </CardTitle>
        </CardHeader>
        <CardContent className="h-72 pt-4">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={evolucao} margin={{ top: 4, right: 4, left: 0, bottom: 0 }}>
              <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#e2e8f0" />
              <XAxis dataKey="rotulo" tick={{ fontSize: 11 }} interval="preserveStartEnd" />
              <YAxis
                tick={{ fontSize: 11 }}
                tickFormatter={(v: number) => (v >= 1000 ? `${Math.round(v / 1000)}k` : String(v))}
              />
              <Tooltip
                formatter={(v) => moeda(Number(v))}
                contentStyle={{ borderRadius: 12, fontSize: 13 }}
              />
              <Legend wrapperStyle={{ fontSize: 13 }} />
              <Bar dataKey="renda" name="Renda" fill="#10b981" radius={[4, 4, 0, 0]} />
              <Bar dataKey="devolucoes" name="Devoluções" fill="#14b8a6" radius={[4, 4, 0, 0]} />
              <Bar dataKey="despesas" name="Despesas" fill="#ef4444" radius={[4, 4, 0, 0]} />
            </BarChart>
          </ResponsiveContainer>
        </CardContent>
      </Card>

      {porCategoria.despesa.length > 0 && (
        <Card>
          <CardHeader className="pb-0">
            <CardTitle className="text-base">Resumo comparativo</CardTitle>
          </CardHeader>
          <CardContent className="pt-2">
            <table className="w-full text-sm">
              <thead>
                <tr className="text-left text-xs text-slate-500">
                  <th scope="col" className="py-1 font-medium">
                    Categoria
                  </th>
                  <th scope="col" className="py-1 text-right font-medium">
                    Despesas
                  </th>
                  <th scope="col" className="py-1 text-right font-medium">
                    % do total
                  </th>
                </tr>
              </thead>
              <tbody>
                {porCategoria.despesa.map((d) => (
                  <tr key={d.nome} className="border-t border-slate-100">
                    <td className="py-1.5">{d.nome}</td>
                    <td className="py-1.5 text-right tabular-nums">{moeda(d.valor)}</td>
                    <td className="py-1.5 text-right tabular-nums text-slate-500">
                      {despesas > 0 ? Math.round((d.valor / despesas) * 100) : 0}%
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </CardContent>
        </Card>
      )}
    </div>
  )
}

function deslocado(mes: string, delta: number): string {
  const [a, m] = mes.split('-').map(Number)
  const d = new Date(a, m - 1 + delta, 1)
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`
}

function GraficoPizza({
  titulo,
  dados,
}: {
  titulo: string
  dados: Array<{ nome: string; valor: number; cor: string }>
}) {
  return (
    <Card>
      <CardHeader className="pb-0">
        <CardTitle className="text-base">{titulo}</CardTitle>
      </CardHeader>
      <CardContent className="h-64 pt-2">
        {dados.length === 0 ? (
          <p className="flex h-full items-center justify-center text-sm text-slate-500">
            Sem dados no período.
          </p>
        ) : (
          <ResponsiveContainer width="100%" height="100%">
            <PieChart>
              <Pie
                data={dados}
                dataKey="valor"
                nameKey="nome"
                innerRadius="45%"
                outerRadius="75%"
                paddingAngle={2}
              >
                {dados.map((d, i) => (
                  <Cell key={d.nome} fill={d.cor || CORES_GRAFICO[i % CORES_GRAFICO.length]} />
                ))}
              </Pie>
              <Tooltip
                formatter={(v) => moeda(Number(v))}
                contentStyle={{ borderRadius: 12, fontSize: 13 }}
              />
              <Legend wrapperStyle={{ fontSize: 12 }} />
            </PieChart>
          </ResponsiveContainer>
        )}
      </CardContent>
    </Card>
  )
}
