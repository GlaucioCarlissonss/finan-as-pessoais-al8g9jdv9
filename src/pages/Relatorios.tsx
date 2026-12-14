/* Relatórios: pizza de despesas/renda por categoria, evolução (renda vs
   despesas) e exportação CSV do período.

   CORREÇÃO DE DINHEIRO (08/12 e 09/12/2026): o relatório somava estorno/desconto
   de fatura como receita. Despesas e resultado aparecem LÍQUIDOS (o crédito
   abate a despesa) e a devolução deixou de ser um número na tela: ordem do dono,
   13/12/2026, "o que serve são os valores do que tem a pagar e do que tem a
   receber".

   PILHA DE PAINÉIS (ordem do dono, 09/12/2026, repetida): "todo gráfico, todo
   número, seja clicável e abra a tela flutuante com o detalhamento da
   informação". Nesta tela, TODO elemento com número abre a pilha:
     · os 4 cards de KPI (composição → lista → detalhe → edição);
     · cada fatia da pizza, pela própria fatia, pela legenda e pela linha da
       tabela "Resumo comparativo";
     · cada barra do gráfico de evolução (composição do dia/mês → lista).
   Fechar um nível volta para o anterior com o mês, o escopo (mês/ano) e a
   rolagem preservados — a tela de trás nunca é desmontada nem navegada.
   O motor é um só (`Camada` + `PilhaInfo` + `PilhaLancamentos`), não um por
   tela. */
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
import { PilhaInfo, type ItemInfo } from '@/components/PilhaInfo'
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

type Natureza = 'renda' | 'devolucao' | 'despesa'

/**
 * DESPESAS LÍQUIDAS POR CATEGORIA (ordem do dono, 14/12/2026: "Abata").
 *
 * O crédito de fatura (estorno/desconto) abate a despesa que ele devolveu. Até
 * aqui a pizza somava a despesa BRUTA e mostrava R$ 20.537,63 enquanto o card
 * logo acima dizia R$ 15.190,41 — dois números na mesma tela, sem explicação.
 *
 * A regra é a mesma do resto do app (`despesasLiquidas()`): despesas − créditos.
 * O crédito abate a fatia da SUA categoria; quando a categoria do crédito não
 * tem despesa no período, ele abate "Sem categoria" (é onde os 26 estornos de
 * dez/2026 estão, exatamente por não terem categoria).
 *
 * A soma das fatias continua sendo exatamente o total líquido, porque cada
 * crédito é subtraído uma vez só — o que muda é onde ele aparece, não o quanto.
 */
function abaterCreditos(fatias: Fatia[], creditos: import('@/lib/dados').Lancamento[]): Fatia[] {
  if (creditos.length === 0) return fatias
  const porChave = new Map(fatias.map((f) => [f.chave, f]))
  const semCategoria = porChave.get('sem')
  for (const c of creditos) {
    let alvo = porChave.get(c.categoria_id || 'sem')
    /* Sem categoria própria com despesa: o crédito cai em "Sem categoria". */
    if (!alvo) alvo = semCategoria
    if (!alvo) {
      alvo = {
        chave: 'sem',
        nome: 'Sem categoria',
        valor: 0,
        cor: '#94a3b8',
        agrupadas: 1,
        lista: [],
        abatido: 0,
        creditos: [],
      }
      porChave.set('sem', alvo)
      fatias.push(alvo)
    }
    alvo.valor -= c.valor
    alvo.abatido = (alvo.abatido || 0) + c.valor
    alvo.creditos = [...(alvo.creditos || []), c]
  }
  /* Reordena e reagrupa com os valores já líquidos. */
  return agruparEmDez(fatias)
}

/** As 10 maiores fatias; o resto vira "Outros" (a lista inteira vai junto). */
function agruparEmDez(fatias: Fatia[]): Fatia[] {
  const ordenadas = fatias.slice().sort((a, b) => b.valor - a.valor)
  if (ordenadas.length <= 10) return ordenadas
  const topo = ordenadas.slice(0, 9)
  const resto = ordenadas.slice(9)
  topo.push({
    chave: 'outros',
    nome: `Outros (${resto.length} categorias)`,
    valor: resto.reduce((s, f) => s + f.valor, 0),
    cor: '#94a3b8',
    agrupadas: resto.length,
    lista: resto.flatMap((f) => f.lista),
    abatido: resto.reduce((s, f) => s + (f.abatido || 0), 0),
    creditos: resto.flatMap((f) => f.creditos || []),
  })
  return topo
}

type Fatia = {
  chave: string
  nome: string
  valor: number
  cor: string
  /** Quantas categorias a fatia agrupa (a fatia "Outros" agrupa várias). */
  agrupadas: number
  lista: import('@/lib/dados').Lancamento[]
  /** Só em DESPESAS: quanto de crédito de fatura a categoria recebeu. */
  abatido?: number
  /** Só em DESPESAS: os créditos que abateram esta categoria. */
  creditos?: import('@/lib/dados').Lancamento[]
}

/** Qual número está aberto na pilha desta tela. */
type Alvo =
  | { tipo: 'kpi'; natureza: Natureza | 'resultado' }
  | { tipo: 'fatia'; natureza: Natureza; chave: string }
  | { tipo: 'ponto'; indice: number }
  | null

const ROTULO_NATUREZA: Partial<Record<Natureza, string>> = {
  renda: 'Renda',
  despesa: 'Despesas',
}

const TITULO_PONTO = (rotulo: string) => `Detalhamento de ${rotulo}`

export default function Relatorios({ dados, mes, onMes }: Props) {
  const { lancamentos, categorias, contas, cartoes } = dados
  const [escopo, setEscopo] = useState<'mes' | 'ano'>('mes')
  const [ano] = useState(() => Number(mes.slice(0, 4)))
  const { toast } = useToast()

  const inicio = escopo === 'mes' ? mes : `${ano}-01`
  const fim = escopo === 'mes' ? mes : `${ano}-12`
  const rotuloPeriodo = escopo === 'mes' ? rotuloMes(mes) : `Ano ${ano}`

  /* Lançamentos do período, uma vez só — tudo abaixo sai daqui. */
  const noPeriodo = useMemo(
    () => lancamentos.filter((l) => l.data.slice(0, 7) >= inicio && l.data.slice(0, 7) <= fim),
    [lancamentos, inicio, fim],
  )

  const totais = useMemo(() => totaisDoPeriodo(noPeriodo), [noPeriodo])

  /* Total de despesas LÍQUIDO do período (despesas − créditos de fatura). É o
     número que a pizza e o "% do total" usam desde 14/12/2026, para a tela ter
     UM total de despesas e não dois (bruto no gráfico, líquido no card). */
  const totalDespLiq = Math.round((totais.despesas - totais.devolucoes) * 100) / 100

  const porNatureza = useMemo(() => {
    const separar = (n: Natureza) =>
      noPeriodo.filter((l) =>
        n === 'despesa'
          ? l.tipo === 'despesa'
          : n === 'devolucao'
            ? ehCreditoDeFatura(l)
            : l.tipo === 'receita' && !ehCreditoDeFatura(l),
      )
    return {
      renda: separar('renda'),
      devolucao: separar('devolucao'),
      despesa: separar('despesa'),
    }
  }, [noPeriodo])

  /* Uma fatia por categoria, com a LISTA dentro dela (é o que abre no nível 2).
     Acima de 10 categorias o resto vira "Outros", e a fatia "Outros" carrega a
     lista inteira — nenhuma informação fica sem drill. */
  const fatias = useMemo(() => {
    const montar = (n: Natureza): Fatia[] => {
      const mapa = new Map<string, Fatia>()
      for (const l of porNatureza[n]) {
        const id = l.categoria_id || 'sem'
        const atual = mapa.get(id)
        if (atual) {
          atual.valor += l.valor
          atual.lista.push(l)
        } else {
          const cat = categorias.find((c) => c.id === id)
          mapa.set(id, {
            chave: id,
            nome: cat ? cat.nome : 'Sem categoria',
            valor: l.valor,
            cor: cat?.cor || '#94a3b8',
            agrupadas: 1,
            lista: [l],
          })
        }
      }
      return agruparEmDez([...mapa.values()])
    }
    const despesa = abaterCreditos(montar('despesa'), porNatureza.devolucao)
    return { renda: montar('renda'), devolucao: montar('devolucao'), despesa }
  }, [porNatureza, categorias])

  /* Evolução: um ponto por dia (escopo mês) ou por mês (escopo ano), cada um
     com as três listas que formam as barras. */
  const evolucao = useMemo(() => {
    const ponto = (rotulo: string, de: typeof lancamentos) => {
      const renda = de.filter((l) => l.tipo === 'receita' && !ehCreditoDeFatura(l))
      const devolucoes = de.filter((l) => ehCreditoDeFatura(l))
      const despesas = de.filter((l) => l.tipo === 'despesa')
      const somar = (ls: typeof lancamentos) => ls.reduce((s, l) => s + l.valor, 0)
      return {
        rotulo,
        renda: somar(renda),
        devolucoes: somar(devolucoes),
        despesas: somar(despesas),
        listaRenda: renda,
        listaDevolucoes: devolucoes,
        listaDespesas: despesas,
      }
    }
    if (escopo === 'mes') {
      const dias = new Date(Number(mes.slice(0, 4)), Number(mes.slice(5, 7)), 0).getDate()
      return Array.from({ length: dias }, (_, i) => {
        const dia = String(i + 1).padStart(2, '0')
        const data = `${mes}-${dia}`
        return ponto(
          dia,
          noPeriodo.filter((l) => l.data === data),
        )
      })
    }
    return Array.from({ length: 12 }, (_, i) => {
      const m = String(i + 1).padStart(2, '0')
      const chave = `${ano}-${m}`
      return ponto(
        rotuloMesCurto(chave),
        noPeriodo.filter((l) => l.data.slice(0, 7) === chave),
      )
    })
  }, [escopo, mes, ano, noPeriodo])

  const [alvo, setAlvo] = useState<Alvo>(null)

  /* Nível 1 do KPI: a composição do número (a mesma fórmula que o card usa). */
  const itensDoAlvo = useMemo<ItemInfo[]>(() => {
    if (!alvo) return []
    if (alvo.tipo === 'kpi') {
      const base: ItemInfo[] = [
        {
          rotulo: 'Despesas',
          valor: moeda(totais.despesas - totais.devolucoes),
          cor: 'despesa',
          total: -(totais.despesas - totais.devolucoes),
          lista: [...porNatureza.despesa],
          modo: 'cartao',
          nota: `${porNatureza.despesa.length} saída(s), já sem o abatimento da fatura`,
        },
        {
          rotulo: 'Resultado',
          valor: moeda(totais.resultado),
          cor: totais.resultado >= 0 ? 'receita' : 'despesa',
          nota: `${moeda(totais.renda)} − ${moeda(totais.despesas - totais.devolucoes)} = resultado`,
        },
      ]
      if (alvo.natureza === 'resultado') return base
      return base.filter((i) => i.rotulo === ROTULO_NATUREZA[alvo.natureza])
    }
    if (alvo.tipo === 'ponto') {
      const p = evolucao[alvo.indice]
      if (!p) return []
      return [
        {
          rotulo: 'Despesas',
          valor: moeda(p.despesas - p.devolucoes),
          cor: 'despesa',
          total: -(p.despesas - p.devolucoes),
          lista: [...p.listaDespesas],
          modo: 'cartao',
          nota: `${p.listaDespesas.length} saída(s), já sem o abatimento da fatura`,
        },
        {
          rotulo: 'Resultado',
          valor: moeda(p.renda - (p.despesas - p.devolucoes)),
          cor: p.renda - (p.despesas - p.devolucoes) >= 0 ? 'receita' : 'despesa',
          nota: 'renda − despesas = resultado',
        },
      ]
    }
    return []
  }, [alvo, totais, porNatureza, evolucao])

  /* Título e subtítulo do nível 1, conforme o que foi clicado. */
  const tituloAlvo = useMemo(() => {
    if (!alvo) return ''
    if (alvo.tipo === 'kpi')
      return alvo.natureza === 'resultado'
        ? `Resultado de ${rotuloPeriodo}`
        : `${ROTULO_NATUREZA[alvo.natureza]} de ${rotuloPeriodo}`
    if (alvo.tipo === 'ponto') {
      const p = evolucao[alvo.indice]
      if (!p) return ''
      return TITULO_PONTO(
        escopo === 'mes'
          ? `${p.rotulo}/${mes.slice(5, 7)}/${mes.slice(0, 4)}`
          : `${p.rotulo} de ${ano}`,
      )
    }
    return ''
  }, [alvo, evolucao, escopo, mes, ano, rotuloPeriodo])

  /* Nível 1 da FATIA: a composição dela por lançamento individual (é a lista
     que o dono pediu no "menor nível de detalhe"). */
  const fatiaAberta = useMemo(() => {
    if (!alvo || alvo.tipo !== 'fatia') return null
    const lista = fatias[alvo.natureza]
    return lista.find((f) => f.chave === alvo.chave) || null
  }, [alvo, fatias])

  /* Se a fatia tem crédito de fatura abatido, o detalhamento mostra as duas
     linhas que formam o número: a despesa lançada (bruta) e o abatimento. Sem
     isso a pessoa abriria "Sem categoria", somaria as linhas e não chegaria no
     número da fatia — que agora é LÍQUIDO (ordem de 14/12/2026). */
  const itensFatia = useMemo<ItemInfo[]>(() => {
    if (!fatiaAberta) return []
    const itens: ItemInfo[] = fatiaAberta.lista
      .slice()
      .sort((a, b) => b.valor - a.valor)
      .map((l) => ({
        rotulo: l.descricao || 'Sem descrição',
        valor: moeda(l.valor),
        cor: l.tipo === 'receita' ? ('receita' as const) : ('despesa' as const),
        nota: `${l.data.slice(8, 10)}/${l.data.slice(5, 7)}/${l.data.slice(0, 4)}${l.pago ? '' : ' · previsto'}`,
        lista: [l],
        total: l.valor,
        modo: 'sem' as const,
        rotuloAbrir: `Ver os detalhes de ${l.descricao || 'lançamento'}`,
      }))
    for (const c of fatiaAberta.creditos || []) {
      itens.push({
        rotulo: `− ${c.descricao || 'Crédito de fatura'}`,
        valor: `− ${moeda(c.valor)}`,
        cor: 'receita' as const,
        nota: `${c.data.slice(8, 10)}/${c.data.slice(5, 7)}/${c.data.slice(0, 4)} · abatimento da fatura`,
        lista: [c],
        total: c.valor,
        modo: 'sem' as const,
        rotuloAbrir: `Ver os detalhes de ${c.descricao || 'crédito'}`,
      })
    }
    return itens
  }, [fatiaAberta])

  function exportarCsv() {
    const linhas = noPeriodo.slice().sort((a, b) => a.data.localeCompare(b.data))
    const cabecalho = 'data;natureza;descricao;categoria;valor;pago;conta;cartao;tags'
    const corpo = linhas.map((l) => {
      const cat = categorias.find((c) => c.id === l.categoria_id)
      const conta = contas.find((c) => c.id === l.conta_id)
      const cartao = cartoes.find((c) => c.id === l.cartao_id)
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

  /* Cards de KPI: cada número é um botão. */
  const kpis: Array<{
    chave: Natureza | 'resultado'
    titulo: string
    valor: string
    classe: string
    nota: string
  }> = [
    {
      chave: 'despesa',
      titulo: 'Despesas',
      valor: moeda(totais.despesas - totais.devolucoes),
      classe: 'text-rose-600',
      nota: `${porNatureza.despesa.length} lançamento(s) · já com o abatimento da fatura`,
    },
    {
      chave: 'resultado',
      titulo: 'Resultado',
      valor: moeda(totais.resultado),
      classe: totais.resultado >= 0 ? 'text-slate-900' : 'text-rose-600',
      nota: 'renda − despesas = resultado',
    },
  ]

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

      <p className="rounded-lg border border-sky-100 bg-sky-50 px-3 py-2 text-xs text-sky-900">
        Toque em qualquer número, fatia ou barra para abrir o detalhamento por cima desta tela. Ao
        fechar, você volta para cá com o período escolhido.
      </p>

      <div className="grid grid-cols-2 gap-2 lg:grid-cols-4">
        {kpis.map((k) => (
          <Card key={k.chave} className="p-0">
            <button
              type="button"
              onClick={() => setAlvo({ tipo: 'kpi', natureza: k.chave })}
              aria-label={`Ver o detalhamento de ${k.titulo} em ${rotuloPeriodo}`}
              aria-haspopup="dialog"
              className="w-full rounded-xl p-3 text-left hover:bg-slate-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              <p className="text-xs text-slate-500">{k.titulo}</p>
              <p className={`text-base font-bold tabular-nums ${k.classe}`}>{k.valor}</p>
              <p className="mt-0.5 text-[11px] leading-tight text-slate-500">{k.nota}</p>
            </button>
          </Card>
        ))}
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <GraficoPizza
          titulo="Despesas por categoria"
          natureza="despesa"
          total={totalDespLiq}
          dados={fatias.despesa}
          onAbrir={(chave) => setAlvo({ tipo: 'fatia', natureza: 'despesa', chave })}
        />
        <GraficoPizza
          titulo="Renda por categoria"
          natureza="renda"
          total={totais.renda}
          dados={fatias.renda}
          onAbrir={(chave) => setAlvo({ tipo: 'fatia', natureza: 'renda', chave })}
        />
      </div>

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
              {/* Cada barra abre a composição do dia/mês. `cursor="pointer"` e
                  role/aria dão a dica de que o gráfico é clicável. */}
              <Bar
                dataKey="despesas"
                name="Despesas"
                fill="#ef4444"
                radius={[4, 4, 0, 0]}
                cursor="pointer"
                onClick={(_d: unknown, indice: number) => setAlvo({ tipo: 'ponto', indice })}
              />
            </BarChart>
          </ResponsiveContainer>
        </CardContent>
      </Card>

      {fatias.despesa.length > 0 && (
        <Card>
          <CardHeader className="pb-0">
            <CardTitle className="text-base">Resumo comparativo</CardTitle>
          </CardHeader>
          <CardContent className="pt-2">
            <table className="w-full table-fixed text-sm">
              <colgroup>
                <col />
                <col style={{ width: '30%' }} />
                <col style={{ width: '20%' }} />
              </colgroup>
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
                {fatias.despesa.map((d) => (
                  <tr key={d.chave} className="border-t border-slate-100">
                    <td className="p-0">
                      <button
                        type="button"
                        onClick={() =>
                          setAlvo({ tipo: 'fatia', natureza: 'despesa', chave: d.chave })
                        }
                        aria-label={`Ver os lançamentos de ${d.nome}`}
                        aria-haspopup="dialog"
                        className="flex w-full items-center gap-2 py-1.5 text-left hover:bg-slate-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                      >
                        <span
                          aria-hidden="true"
                          className="size-2.5 shrink-0 rounded-full"
                          style={{ backgroundColor: d.cor }}
                        />
                        <span className="min-w-0 flex-1 truncate">{d.nome}</span>
                        <span className="shrink-0 text-xs text-slate-400">
                          {d.lista.length} lanç.
                        </span>
                      </button>
                    </td>
                    <td className="py-1.5 text-right tabular-nums">{moeda(d.valor)}</td>
                    <td className="py-1.5 text-right tabular-nums text-slate-500">
                      {totais.despesas > 0 ? Math.round((d.valor / totais.despesas) * 100) : 0}%
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </CardContent>
        </Card>
      )}

      {/* Nível 1 dos KPIs e das barras: composição do número. */}
      <PilhaInfo
        aberta={alvo !== null && (alvo.tipo === 'kpi' || alvo.tipo === 'ponto')}
        titulo={tituloAlvo}
        subtitulo={rotuloPeriodo}
        itens={itensDoAlvo}
        rodape={
          alvo?.tipo === 'kpi' && alvo.natureza === 'resultado'
            ? 'Resultado = renda − despesas. As despesas já vêm com o abatimento da fatura do cartão.'
            : 'Cada linha abre a lista dos lançamentos que a formam; na lista, toque num lançamento para ver tudo dele e, de lá, editar.'
        }
        categorias={categorias}
        contas={contas}
        cartoes={cartoes}
        lancamentos={lancamentos}
        onSalvo={dados.recarregar}
        onFechar={() => setAlvo(null)}
      />

      {/* Nível 1 de uma FATIA: cada lançamento da categoria, valor por valor. */}
      <PilhaInfo
        aberta={alvo !== null && alvo.tipo === 'fatia'}
        titulo={fatiaAberta ? `${fatiaAberta.nome} · ${rotuloPeriodo}` : 'Categoria'}
        subtitulo={
          fatiaAberta
            ? `${fatiaAberta.lista.length} lançamento(s) · ${moeda(fatiaAberta.valor)}`
            : undefined
        }
        itens={itensFatia}
        rodape="Toque num lançamento para abrir todos os campos dele (e a edição por cima)."
        categorias={categorias}
        contas={contas}
        cartoes={cartoes}
        lancamentos={lancamentos}
        onSalvo={dados.recarregar}
        onFechar={() => setAlvo(null)}
      />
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
  natureza,
  total,
  dados,
  onAbrir,
}: {
  titulo: string
  natureza: Natureza
  total: number
  dados: Fatia[]
  onAbrir: (chave: string) => void
}) {
  return (
    <Card>
      <CardHeader className="pb-0">
        <CardTitle className="text-base">{titulo}</CardTitle>
      </CardHeader>
      <CardContent className="pt-2">
        {dados.length === 0 ? (
          <p className="flex h-40 items-center justify-center text-sm text-slate-500">
            Sem dados no período.
          </p>
        ) : (
          <>
            <button
              type="button"
              onClick={() => onAbrir(dados[0].chave)}
              aria-label={`Ver o detalhamento de ${titulo}`}
              aria-haspopup="dialog"
              className="w-full rounded-md text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              <p className="text-lg font-bold tabular-nums text-slate-900">{moeda(total)}</p>
              <p className="text-xs text-slate-500">
                {dados.length} categoria(s) · toque para abrir
              </p>
            </button>
            <div className="mx-auto h-56 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie
                    data={dados}
                    dataKey="valor"
                    nameKey="nome"
                    innerRadius="45%"
                    outerRadius="75%"
                    paddingAngle={2}
                    cursor="pointer"
                    onClick={(_d: unknown, indice: number) => {
                      const f = dados[indice]
                      if (f) onAbrir(f.chave)
                    }}
                  >
                    {dados.map((d, i) => (
                      <Cell key={d.chave} fill={d.cor || CORES_GRAFICO[i % CORES_GRAFICO.length]} />
                    ))}
                  </Pie>
                  <Tooltip
                    formatter={(v) => moeda(Number(v))}
                    contentStyle={{ borderRadius: 12, fontSize: 13 }}
                  />
                </PieChart>
              </ResponsiveContainer>
            </div>
            {/* Legenda clicável: o caminho garantido (o toque na fatia depende
                do alvo do SVG, a legenda é um botão de verdade). */}
            <ul role="list" className="mt-1 space-y-0.5">
              {dados.map((d) => (
                <li key={d.chave}>
                  <button
                    type="button"
                    onClick={() => onAbrir(d.chave)}
                    aria-label={`Ver os lançamentos de ${d.nome} (${natureza === 'renda' ? 'renda' : 'despesa'})`}
                    aria-haspopup="dialog"
                    className="flex w-full items-center gap-2 rounded px-1 py-1 text-left text-sm hover:bg-slate-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  >
                    <span
                      aria-hidden="true"
                      className="size-2.5 shrink-0 rounded-full"
                      style={{ backgroundColor: d.cor }}
                    />
                    <span className="min-w-0 flex-1 truncate text-slate-600">{d.nome}</span>
                    <span className="shrink-0 tabular-nums text-slate-500">{moeda(d.valor)}</span>
                    <ChevronRight aria-hidden="true" className="size-3.5 shrink-0 text-slate-300" />
                  </button>
                </li>
              ))}
            </ul>
          </>
        )}
      </CardContent>
    </Card>
  )
}
