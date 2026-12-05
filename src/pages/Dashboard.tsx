/* Início: resumo do mês, últimos lançamentos, pizza por categoria, orçamentos. */
import { useMemo } from 'react'
import {
  Cell,
  Legend,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
  Bar,
  BarChart,
} from 'recharts'
import { type DadosApp, saldoTotal, saldoConta } from '@/hooks/useDados'
import type { Cartao, Lancamento } from '@/lib/dados'
import { faturaAberta } from '@/lib/fatura'
import { mesAtual, moeda, rotuloMes, semaforo } from '@/lib/format'
import { Kpi, LinhaLancamento } from '@/components/pecas'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Progress } from '@/components/ui/progress'
import { cn } from '@/lib/utils'

type Props = { dados: DadosApp; mes: string; onNovo: () => void; onEditar: (l: Lancamento) => void }

export default function Dashboard({ dados, mes, onNovo, onEditar }: Props) {
  const { lancamentos, categorias, contas, cartoes, orcamentos } = dados

  const doMes = useMemo(
    () => lancamentos.filter((l) => l.data.slice(0, 7) === mes && l.pago),
    [lancamentos, mes],
  )
  const receitas = doMes.filter((l) => l.tipo === 'receita').reduce((s, l) => s + l.valor, 0)
  const despesas = doMes.filter((l) => l.tipo === 'despesa').reduce((s, l) => s + l.valor, 0)
  const saldo = receitas - despesas

  const orcamentosAtivos = orcamentos.filter((o) => !o.mes || o.mes === mes)
  const gastoPorCategoria = new Map<string, number>()
  for (const l of doMes) {
    if (l.tipo !== 'despesa' || !l.categoria_id) continue
    gastoPorCategoria.set(l.categoria_id, (gastoPorCategoria.get(l.categoria_id) || 0) + l.valor)
  }
  const linhasOrc = orcamentosAtivos
    .map((o) => {
      const realizado = gastoPorCategoria.get(o.categoria_id) || 0
      return { o, realizado, limite: o.valor_limite }
    })
    .sort((a, b) => b.realizado / (b.limite || 1) - a.realizado / (a.limite || 1))
  const totalPlanejado = linhasOrc.reduce((s, x) => s + x.limite, 0)
  const totalGastoOrc = linhasOrc.reduce((s, x) => s + Math.min(x.realizado, x.limite), 0)
  const aindaPossoGastar = totalPlanejado - totalGastoOrc

  const pizza = Array.from(gastoPorCategoria.entries())
    .map(([id, valor]) => {
      const c = categorias.find((x) => x.id === id)
      return { nome: c?.nome || 'Sem categoria', valor, cor: c?.cor || '#94a3b8' }
    })
    .sort((a, b) => b.valor - a.valor)

  const ultimos = [...lancamentos].sort((a, b) => b.data.localeCompare(a.data)).slice(0, 8)

  const evolucao = useMemo(() => {
    const meses: string[] = []
    const [ano, m] = mes.split('-').map(Number)
    for (let i = 5; i >= 0; i--) {
      const d = new Date(ano, m - 1 - i, 1)
      meses.push(`${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`)
    }
    return meses.map((mm) => {
      const ls = lancamentos.filter((l) => l.data.slice(0, 7) === mm && l.pago)
      return {
        mes: rotuloMes(mm),
        receitas: ls.filter((l) => l.tipo === 'receita').reduce((s, l) => s + l.valor, 0),
        despesas: ls.filter((l) => l.tipo === 'despesa').reduce((s, l) => s + l.valor, 0),
      }
    })
  }, [lancamentos, mes])

  const faturas = cartoes.reduce((s, c) => s + faturaAberta(c, lancamentos), 0)

  return (
    <div className="space-y-4 p-4">
      <h1 className="text-xl font-bold text-slate-900">Resumo do mês</h1>

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Kpi
          titulo="Saldo do mês"
          valor={moeda(saldo)}
          destaque={saldo >= 0 ? 'verde' : 'vermelho'}
        />
        <Kpi titulo="Receitas" valor={moeda(receitas)} destaque="verde" />
        <Kpi titulo="Despesas" valor={moeda(despesas)} destaque="vermelho" />
        <Kpi
          titulo="Ainda posso gastar"
          valor={moeda(Math.max(aindaPossoGastar, 0))}
          destaque={aindaPossoGastar <= 0 ? 'vermelho' : 'neutro'}
          sub={totalPlanejado > 0 ? 'segundo os orçamentos' : 'sem orçamentos no mês'}
        />
      </div>

      <div className="grid gap-3 lg:grid-cols-2">
        <Card>
          <CardHeader className="pb-2">
            <CardTitle>
              <h2 className="text-sm font-semibold text-slate-700">Despesas por categoria</h2>
            </CardTitle>
          </CardHeader>
          <CardContent>
            {pizza.length === 0 ? (
              <p className="py-8 text-center text-sm text-slate-500">
                Nenhuma despesa efetivada neste mês.
              </p>
            ) : (
              <div
                className="h-64"
                role="img"
                aria-label={
                  'Gráfico de pizza: ' + pizza.map((p) => `${p.nome} ${moeda(p.valor)}`).join(', ')
                }
              >
                <ResponsiveContainer width="100%" height="100%">
                  <PieChart>
                    <Pie
                      data={pizza}
                      dataKey="valor"
                      nameKey="nome"
                      innerRadius={50}
                      outerRadius={85}
                      paddingAngle={2}
                    >
                      {pizza.map((p) => (
                        <Cell key={p.nome} fill={p.cor} />
                      ))}
                    </Pie>
                    <Tooltip formatter={(v: number) => moeda(v)} />
                    <Legend iconType="circle" wrapperStyle={{ fontSize: 12 }} />
                  </PieChart>
                </ResponsiveContainer>
              </div>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-2">
            <CardTitle>
              <h2 className="text-sm font-semibold text-slate-700">Últimos 6 meses</h2>
            </CardTitle>
          </CardHeader>
          <CardContent>
            <div
              className="h-64"
              role="img"
              aria-label="Gráfico de barras: receitas e despesas dos últimos 6 meses"
            >
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={evolucao}>
                  <XAxis dataKey="mes" tickLine={false} axisLine={false} fontSize={12} />
                  <YAxis
                    tickLine={false}
                    axisLine={false}
                    fontSize={12}
                    width={48}
                    tickFormatter={(v: number) =>
                      'R$' + (v >= 1000 ? Math.round(v / 1000) + 'k' : v)
                    }
                  />
                  <Tooltip formatter={(v: number) => moeda(v)} />
                  <Bar dataKey="receitas" name="Receitas" fill="#22c55e" radius={[4, 4, 0, 0]} />
                  <Bar dataKey="despesas" name="Despesas" fill="#f43f5e" radius={[4, 4, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </CardContent>
        </Card>
      </div>

      <div className="grid gap-3 lg:grid-cols-2">
        <Card>
          <CardHeader className="pb-1">
            <CardTitle>
              <h2 className="text-sm font-semibold text-slate-700">Orçamentos do mês</h2>
            </CardTitle>
          </CardHeader>
          <CardContent>
            {linhasOrc.length === 0 ? (
              <p className="py-4 text-center text-sm text-slate-500">
                Nenhum orçamento definido. Crie em “Orçamentos”.
              </p>
            ) : (
              <ul role="list" className="space-y-3">
                {linhasOrc.slice(0, 5).map(({ o, realizado, limite }) => {
                  const cat = categorias.find((c) => c.id === o.categoria_id)
                  const estouro = Math.max(realizado - limite, 0)
                  const cor = semaforo(realizado, limite)
                  return (
                    <li key={o.id}>
                      <div className="mb-1 flex items-center justify-between gap-2 text-sm">
                        <span className="truncate font-medium text-slate-700">
                          {cat?.icone} {cat?.nome || 'Categoria'}
                        </span>
                        <span className="shrink-0 tabular-nums">
                          <span
                            className={
                              estouro > 0 ? 'font-semibold text-rose-600' : 'text-slate-600'
                            }
                          >
                            {moeda(realizado)}
                          </span>
                          <span className="text-slate-400"> / {moeda(limite)}</span>
                        </span>
                      </div>
                      <Progress
                        value={Math.min((realizado / limite) * 100, 100)}
                        className={cn(
                          'h-2',
                          cor === 'vermelho' && '[&>div]:bg-rose-500',
                          cor === 'amarelo' && '[&>div]:bg-amber-400',
                        )}
                      />
                      {estouro > 0 && (
                        <p className="mt-1 text-xs font-medium text-rose-600">
                          Excedeu {moeda(estouro)} do limite
                        </p>
                      )}
                    </li>
                  )
                })}
              </ul>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex-row items-center justify-between pb-1">
            <CardTitle>
              <h2 className="text-sm font-semibold text-slate-700">Últimos lançamentos</h2>
            </CardTitle>
            <button
              type="button"
              onClick={onNovo}
              className="text-sm font-semibold text-emerald-600 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              + Novo
            </button>
          </CardHeader>
          <CardContent>
            {ultimos.length === 0 ? (
              <p className="py-4 text-center text-sm text-slate-500">
                Nada lançado ainda. Comece registrando uma despesa.
              </p>
            ) : (
              <ul role="list" className="divide-y divide-slate-100">
                {ultimos.map((l) => (
                  <LinhaLancamento
                    key={l.id}
                    l={l}
                    categorias={categorias}
                    contas={contas}
                    cartoes={cartoes}
                    onEditar={onEditar}
                  />
                ))}
              </ul>
            )}
          </CardContent>
        </Card>
      </div>

      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
        <Kpi
          titulo="Saldo em contas"
          valor={moeda(saldoTotal(contas, lancamentos))}
          sub="somatório das contas"
        />
        <Kpi
          titulo="Fatura aberta dos cartões"
          valor={moeda(faturas)}
          destaque={faturas > 0 ? 'vermelho' : 'neutro'}
          sub={`${cartoes.length} cartão(ões)`}
        />
        <Kpi titulo="Contas cadastradas" valor={String(contas.length)} sub="carteiras manuais" />
      </div>
    </div>
  )
}
