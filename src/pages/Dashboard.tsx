/* Página Início (Dashboard), visual Mobills: seletor de mês no topo,
   cards com ícones coloridos, donuts de despesas/renda por categoria
   e blocos de apoio (lançamentos recentes, orçamentos, "ainda posso gastar").

   REGRA DE DINHEIRO (dono, 12/12/2026, mantida): a conta é LÍQUIDA —
   estorno/desconto de fatura não é receita, mas abate a despesa.
   O que mudou em 13/12/2026 foi só a VITRINE: a devolução deixou de ser um
   número na tela e entra DENTRO de "Despesas" (`despesasLiquidas()`), para a
   conta que o dono lê ser verdadeira: renda − despesas = resultado.
   Em dez/2026: 27.852,00 − 15.190,41 = R$ 12.661,59 (despesa bruta 20.537,63
   menos 5.347,22 de créditos de fatura).
   Quem soma é resumoPeriodo(), em `@/lib/ajustes` — a mesma função de
   Lançamentos, Dashboard Financeiro e Relatórios.

   CRITÉRIO: esta tela conta o MÊS INTEIRO (pagos + previstos) e diz isso;
   Lançamentos conta só os pagos e diz o que ficou de fora.

   PAINEL FLUTUANTE: cada card abre a lista que forma o número, em camada
   empilhada (PilhaLancamentos): lista → detalhe → edição, fechando um nível
   por vez. Antes era o PainelFlutuante, que somava estorno como receita no
   rodapé e podia discordar do card.
*/
import { useMemo, useState } from 'react'
import { useDados, saldoTotal } from '@/hooks/useDados'
import { deslocarMes, moeda, nomeMes, rotuloMesCurto, semaforo } from '@/lib/format'
import { faturaDoMes, lancamentosDaFatura } from '@/lib/fatura'
import { diaDoConsumo } from '@/lib/competencia'
import {
  resumoPeriodo,
  rotuloCriterio,
  separarPorNatureza,
  ehCreditoDeFatura,
  despesasLiquidas,
} from '@/lib/ajustes'
import type { Lancamento } from '@/lib/dados'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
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
  type ChartConfig,
} from '@/components/ui/chart'
import { Pie, PieChart, Cell } from 'recharts'
import {
  ArrowDownCircle,
  ArrowUpCircle,
  ChevronDown,
  ChevronRight,
  CreditCard,
  Scale,
  Wallet,
} from 'lucide-react'
import { cn } from '@/lib/utils'
import { LinhaLancamento } from '@/components/pecas'
import { PilhaLancamentos, type ModoSoma } from '@/components/PilhaLancamentos'

/** Qual número do Início foi clicado (cada um abre a lista que o forma). */
type Painel =
  | 'saldo'
  | 'renda'
  | 'despesas'
  | 'cartao'
  | 'resultadoPago'
  | 'aindaPosso'
  | { tipo: 'categoria'; natureza: 'despesa' | 'renda'; categoriaId: string }

/** O que a pilha flutuante mostra para o painel clicado. */
type PainelDados = {
  lista: Lancamento[]
  total: number
  modo: ModoSoma
  ajuste: number
  titulo: string
  legenda?: string
}

type Props = {
  dados: ReturnType<typeof useDados>
  mes: string
  onMes: (m: string) => void
  onEditar: (l: Lancamento) => void
}

/* Mergulho no passado: 12 meses para trás, do mês atual até o mais antigo. */
function mesesAnteriores(mes: string): string[] {
  const lista: string[] = []
  for (let i = 0; i < 12; i++) lista.push(deslocarMes(mes, -i))
  return lista
}

export default function Dashboard({ dados, mes, onMes, onEditar }: Props) {
  const { lancamentos, contas, cartoes, orcamentos, categorias } = dados
  const [painel, setPainel] = useState<Painel | null>(null)

  const doMes = useMemo(() => lancamentos.filter((l) => l.data.startsWith(mes)), [lancamentos, mes])

  /* Três naturezas: renda, crédito de fatura (que abate a despesa) e despesas. */
  const naturezas = useMemo(() => separarPorNatureza(doMes), [doMes])
  const renda = naturezas.renda
  const despesas = naturezas.despesas
  const devolucoes = naturezas.devolucoes

  const resumo = useMemo(() => resumoPeriodo(lancamentos, mes, mes), [lancamentos, mes])
  const totalRenda = resumo.todos.renda
  /* Despesas LÍQUIDAS (13/12/2026): o crédito de fatura abate a despesa e o
     card mostra o valor final. É o que faz `renda − despesas = resultado`
     fechar sem exibir o abatimento como número à parte. */
  const totalDespesas = despesasLiquidas(resumo.todos)
  const resultadoMes = resumo.todos.resultado
  const resultadoPago = resumo.pagos.resultado
  const criterioMes = rotuloCriterio('todos', resumo)
  const saldoAtual = saldoTotal(contas, lancamentos)

  /* Cartão do MÊS SELECIONADO (defeito medido 10/12/2026).
     Antes: `faturaAberta(c, lancamentos)` sem mês, que por dentro é
     `mesDaFaturaAtual()` = mês CORRENTE. O card ficava congelado no total do
     mês corrente (R$ 11.640,41 de dez/2026) em qualquer mês escolhido — jan/2027
     mostrava o número de dezembro e abr/2028 também.
     Agora a conta é a mesma regra de sempre (compras − créditos de cartão), só
     que no mês de competência EXIBIDO: `faturaDoMes(c, lancamentos, mes)`.
     Mês sem lançamento de cartão dá R$ 0,00, como qualquer soma vazia. */
  const faturasDoMes = useMemo(
    () => cartoes.map((c) => faturaDoMes(c, lancamentos, mes)),
    [cartoes, lancamentos, mes],
  )
  const faturaAbertaTotal = faturasDoMes.reduce((s, f) => s + f.liquido, 0)
  const limiteTotalCartoes = cartoes.reduce((s, c) => s + (c.limite_total || 0), 0)
  /* Limite: o mesmo recorte de mês. "Livres" = limite cadastrado − o que o mês
     consumiu. Acompanha o seletor em vez de repetir o número da fatura atual. */
  const limiteDisponivelTotal = limiteTotalCartoes - faturaAbertaTotal
  const faturasAbertas = useMemo(
    () => faturasDoMes.filter((f) => f.quantidade > 0).map((f) => f.mes),
    [faturasDoMes],
  )

  /* Donut LÍQUIDO: cada categoria desconta o crédito de fatura que caiu nela
     (hoje os créditos vêm sem categoria, então abatem a fatia "Sem categoria").
     Assim a soma das fatias fecha com o card de Despesas. */
  const despesasPorCategoria = useMemo(
    () =>
      porCategoria(
        despesas,
        devolucoes,
        (id) => categorias.find((c) => c.id === id)?.nome || 'Sem categoria',
      ),
    [despesas, devolucoes, categorias],
  )

  const rendaPorCategoria = useMemo(
    () =>
      porCategoria(renda, [], (id) => categorias.find((c) => c.id === id)?.nome || 'Sem categoria'),
    [renda, categorias],
  )

  const configDespesas = useMemo(() => mapearConfig(despesasPorCategoria), [despesasPorCategoria])
  const configRenda = useMemo(() => mapearConfig(rendaPorCategoria), [rendaPorCategoria])

  /* Orçamentos do mês (recorrentes ou do próprio mês), com realizado. */
  const orcamentosAtivos = useMemo(
    () =>
      orcamentos
        .filter((o) => !o.mes || o.mes === mes)
        .map((o) => {
          const cat = categorias.find((c) => c.id === o.categoria_id)
          const realizado = despesas
            .filter((l) => l.categoria_id === o.categoria_id)
            .reduce((s, l) => s + l.valor, 0)
          return {
            id: o.id,
            nome: cat?.nome || 'Sem categoria',
            cor: cat?.cor || '#94a3b8',
            realizado,
            limite: o.valor_limite,
          }
        }),
    [orcamentos, categorias, despesas, mes],
  )
  const limiteTotal = orcamentosAtivos.reduce((s, o) => s + o.limite, 0)
  const realizadoTotal = orcamentosAtivos.reduce((s, o) => s + o.realizado, 0)
  const aindaPossoGastar = limiteTotal - realizadoTotal

  /* Últimos lançamentos: 5 mais recentes (de qualquer mês). */
  const ultimos = useMemo(() => lancamentos.slice(0, 5), [lancamentos])

  /* O que o painel flutuante mostra ao clicar num card: a lista que FORMA
     aquele número, com o total do próprio número (para fechar no rodapé). */
  const painelDados = useMemo<PainelDados>(() => {
    const vazio = {
      lista: [] as Lancamento[],
      total: 0,
      modo: 'sem' as const,
      ajuste: 0,
      titulo: '',
    }
    if (!painel) return vazio
    if (painel === 'renda')
      return {
        lista: renda,
        total: totalRenda,
        modo: 'sem' as const,
        ajuste: 0,
        titulo: 'Renda do mês',
      }
    if (painel === 'despesas')
      return {
        lista: [...despesas, ...devolucoes],
        total: totalDespesas,
        modo: 'cartao' as const,
        ajuste: 0,
        titulo: 'Despesas do mês',
        legenda: `${despesas.length} saída(s) · ${moeda(totalDespesas)} já sem o abatimento da fatura`,
      }
    if (painel === 'resultadoPago') {
      /* Resultado do mês só com os pagos: renda − despesas (o crédito da fatura
         entra abatendo a despesa). A lista traz os três lados e o rodapé soma
         com sinal, fechando com o número. */
      const pagos = doMes.filter((l) => l.pago)
      const daRenda = pagos.filter((l) => l.tipo === 'receita' && !ehCreditoDeFatura(l))
      const daDespesa = pagos.filter((l) => l.tipo === 'despesa')
      const daDevolucao = pagos.filter((l) => ehCreditoDeFatura(l))
      return {
        lista: [...daRenda, ...daDespesa, ...daDevolucao],
        total: resultadoPago,
        modo: 'com' as const,
        ajuste: 0,
        titulo: 'Resultado pago do mês',
        legenda: `${daRenda.length} receita(s) paga(s) − ${daDespesa.length} despesa(s) paga(s)`,
      }
    }
    if (painel === 'aindaPosso') {
      return {
        lista: despesas,
        total: realizadoTotal,
        modo: 'sem' as const,
        ajuste: 0,
        titulo: 'Ainda posso gastar',
        legenda: `${moeda(realizadoTotal)} de ${moeda(limiteTotal)} · ainda posso gastar ${moeda(aindaPossoGastar)}`,
      }
    }
    if (painel === 'cartao') {
      /* A fatura é LÍQUIDA e a lista traz compras e créditos do MÊS EXIBIDO —
         o mesmo recorte do card. O rodapé soma o crédito com sinal negativo
         (modo 'com') e fecha com o número. */
      const lista = cartoes
        .flatMap((c) => lancamentosDaFatura(c, lancamentos, mes))
        .sort((a, b) => diaDoConsumo(b).localeCompare(diaDoConsumo(a)))
      return {
        lista,
        total: faturaAbertaTotal,
        modo: 'cartao' as const,
        ajuste: 0,
        titulo: 'Cartão de crédito',
        legenda:
          'cartão de ' +
          nomeMes(mes) +
          ' · ' +
          lista.length +
          (lista.length === 1 ? ' lançamento' : ' lançamentos'),
      }
    }
    if (typeof painel !== 'string' && painel.tipo === 'categoria') {
      const lista = (painel.natureza === 'renda' ? renda : despesas).filter(
        (l) => (l.categoria_id || 'sem') === painel.categoriaId,
      )
      const total = lista.reduce((s, l) => s + l.valor, 0)
      const cat = categorias.find((c) => c.id === painel.categoriaId)
      return {
        lista,
        total,
        modo: 'sem' as const,
        ajuste: 0,
        titulo: cat ? cat.nome : 'Sem categoria',
        legenda:
          (painel.natureza === 'renda' ? 'renda' : 'despesas') +
          ' de ' +
          nomeMes(mes) +
          ' · ' +
          lista.length +
          (lista.length === 1 ? ' lançamento' : ' lançamentos'),
      }
    }
    const emConta = lancamentos
      .filter((l) => l.conta_id && l.pago)
      .sort((a, b) => diaDoConsumo(a).localeCompare(diaDoConsumo(b)))
    return {
      lista: emConta,
      total: saldoAtual,
      modo: 'com' as const,
      ajuste: contas.reduce((s, c) => s + (c.saldo_inicial || 0), 0),
      titulo: 'Saldo atual',
      legenda:
        emConta.length +
        (emConta.length === 1 ? ' lançamento pago em conta' : ' lançamentos pagos em conta'),
    }
  }, [
    painel,
    renda,
    despesas,
    cartoes,
    lancamentos,
    contas,
    categorias,
    totalRenda,
    totalDespesas,
    saldoAtual,
    mes,
    faturaAbertaTotal,
    realizadoTotal,
    limiteTotal,
    aindaPossoGastar,
    resultadoPago,
  ])

  return (
    <div className="space-y-6 p-4 md:p-6">
      {/* Cabeçalho com seletor de mês centralizado */}
      <div className="flex flex-col items-center gap-1">
        <h1 className="text-2xl font-bold text-slate-900">Dashboard</h1>
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button
              variant="outline"
              className="min-h-11 gap-2 rounded-full px-5 font-semibold text-slate-700"
              aria-label={`Mês selecionado: ${nomeMes(mes)}. Abrir seletor de mês`}
              aria-haspopup="listbox"
            >
              {nomeMes(mes)}
              <ChevronDown aria-hidden="true" className="size-4 opacity-60" />
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="center" className="max-h-72 overflow-y-auto">
            {mesesAnteriores(mes).map((m) => (
              <DropdownMenuItem
                key={m}
                onSelect={() => onMes(m)}
                className={cn(m === mes && 'bg-slate-100 font-semibold')}
              >
                {nomeMes(m)}
                {m === mes && <span className="sr-only"> (mês selecionado)</span>}
              </DropdownMenuItem>
            ))}
          </DropdownMenuContent>
        </DropdownMenu>
      </div>

      {/* Cards de resumo — cada um abre a lista que forma o número.
          O critério do número aparece embaixo dele: esta tela conta o MÊS
          INTEIRO, pagos e previstos. */}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-5">
        <Card className="p-0">
          <button
            type="button"
            onClick={() => setPainel('saldo')}
            className="w-full rounded-xl p-4 text-left hover:bg-slate-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            aria-label="Ver os lançamentos que formam o saldo"
          >
            <div className="flex items-center gap-2">
              <span className="flex size-9 items-center justify-center rounded-full bg-emerald-100">
                <Wallet aria-hidden="true" className="size-5 text-emerald-600" />
              </span>
              <p className="text-xs font-medium text-slate-500">Caixa (saldo em conta)</p>
            </div>
            <p className="mt-2 text-xl font-bold tabular-nums text-slate-900">
              {moeda(saldoAtual)}
            </p>
            <p className="mt-0.5 text-xs leading-tight text-slate-500">
              saldos iniciais + receitas pagas − despesas pagas
            </p>
            <p className="mt-0.5 text-xs leading-tight text-slate-400">
              é caixa, não fatura: o cartão não entra aqui
            </p>
          </button>
        </Card>

        <Card className="p-0">
          <button
            type="button"
            onClick={() => setPainel('renda')}
            className="w-full rounded-xl p-4 text-left hover:bg-slate-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            aria-label="Ver a lista da renda do mês"
          >
            <div className="flex items-center gap-2">
              <span className="flex size-9 items-center justify-center rounded-full bg-sky-100">
                <ArrowUpCircle aria-hidden="true" className="size-5 text-sky-600" />
              </span>
              <p className="text-xs font-medium text-slate-500">Receitas (renda)</p>
            </div>
            <p className="mt-2 text-xl font-bold tabular-nums text-emerald-600">
              {moeda(totalRenda)}
            </p>
            <p className="mt-0.5 text-xs leading-tight text-slate-500">{nomeMes(mes)}</p>
          </button>
        </Card>

        <Card className="p-0">
          <button
            type="button"
            onClick={() => setPainel('despesas')}
            className="w-full rounded-xl p-4 text-left hover:bg-slate-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            aria-label="Ver a lista das despesas do mês"
          >
            <div className="flex items-center gap-2">
              <span className="flex size-9 items-center justify-center rounded-full bg-rose-100">
                <ArrowDownCircle aria-hidden="true" className="size-5 text-rose-600" />
              </span>
              <p className="text-xs font-medium text-slate-500">Despesas</p>
            </div>
            <p className="mt-2 text-xl font-bold tabular-nums text-rose-600">
              {moeda(totalDespesas)}
            </p>
            <p className="mt-0.5 text-xs leading-tight text-slate-500">{criterioMes}</p>
          </button>
        </Card>

        <Card className="p-0">
          <button
            type="button"
            onClick={() => setPainel('cartao')}
            className="w-full rounded-xl p-4 text-left hover:bg-slate-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            aria-label="Ver os lançamentos do cartão neste mês"
          >
            <div className="flex items-center gap-2">
              <span className="flex size-9 items-center justify-center rounded-full bg-violet-100">
                <CreditCard aria-hidden="true" className="size-5 text-violet-600" />
              </span>
              <p className="text-xs font-medium text-slate-500">Cartão de crédito</p>
            </div>
            <p className="mt-2 text-xl font-bold tabular-nums text-violet-600">
              {moeda(faturaAbertaTotal)}
            </p>
            <p className="mt-0.5 text-xs text-slate-500">
              {limiteTotalCartoes > 0
                ? `${moeda(limiteDisponivelTotal)} livres de ${moeda(limiteTotalCartoes)} · cartão de ${rotuloMesCurto(mes)}`
                : faturasAbertas.length > 0
                  ? `${faturasAbertas.length === 1 ? 'fatura' : 'faturas'} ${faturasAbertas
                      .map(rotuloMesCurto)
                      .join(', ')} em aberto`
                  : 'nenhuma fatura em aberto'}
            </p>
          </button>
        </Card>

        <Card className="p-0">
          <button
            type="button"
            onClick={() => setPainel('despesas')}
            className="w-full rounded-xl p-4 text-left hover:bg-slate-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            aria-label="Ver as despesas e a renda que formam o resultado"
          >
            <div className="flex items-center gap-2">
              <span className="flex size-9 items-center justify-center rounded-full bg-slate-200">
                <Scale aria-hidden="true" className="size-5 text-slate-700" />
              </span>
              <p className="text-xs font-medium text-slate-500">Resultado</p>
            </div>
            <p
              className={cn(
                'mt-2 text-xl font-bold tabular-nums',
                resultadoMes >= 0 ? 'text-emerald-600' : 'text-rose-600',
              )}
            >
              {moeda(resultadoMes)}
            </p>
            <p className="mt-0.5 text-xs leading-tight text-slate-500">
              renda − despesas = resultado
            </p>
          </button>
        </Card>
      </div>

      {/* Resultado do mês: renda − despesas = resultado.
          O crédito de fatura (estorno/desconto) NÃO aparece como número — ordem
          do dono, 13/12/2026: "o que serve são os valores do que tem a pagar e
          do que tem a receber". Ele já vem abatido dentro de Despesas, então a
          conta escrita na tela é verdadeira. */}
      <Card>
        <CardContent className="space-y-3 p-4">
          <div className="flex items-start justify-between gap-3">
            <div className="flex items-center gap-2">
              <span className="flex size-9 shrink-0 items-center justify-center rounded-full bg-slate-200">
                <Scale aria-hidden="true" className="size-5 text-slate-700" />
              </span>
              <div>
                <p className="text-sm font-semibold text-slate-900">Resultado do mês</p>
                <p className="text-xs text-slate-500">
                  Renda menos despesas. As despesas já vêm com o abatimento da fatura do cartão.
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setPainel('despesas')}
              aria-label="Ver as despesas do mês"
              aria-haspopup="dialog"
              className="shrink-0 rounded-lg px-2 py-1 text-sm font-bold tabular-nums text-slate-700 hover:bg-slate-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              {moeda(totalDespesas)}
            </button>
          </div>
          <dl className="grid grid-cols-2 gap-x-3 gap-y-2 border-t border-slate-100 pt-3 text-sm sm:grid-cols-3">
            <div>
              <dt className="text-xs text-slate-500">Renda</dt>
              <dd className="font-semibold tabular-nums text-emerald-700">{moeda(totalRenda)}</dd>
            </div>
            <div>
              <dt className="text-xs text-slate-500">Despesas</dt>
              <dd className="font-semibold tabular-nums text-rose-600">− {moeda(totalDespesas)}</dd>
            </div>
            <div>
              <dt className="text-xs text-slate-500">Resultado do mês</dt>
              <dd
                className={cn(
                  'font-bold tabular-nums',
                  resultadoMes >= 0 ? 'text-emerald-700' : 'text-rose-600',
                )}
              >
                {moeda(resultadoMes)}
              </dd>
              <dd className="text-[11px] leading-tight text-slate-500">{criterioMes}</dd>
            </div>
          </dl>
          <div className="space-y-1 border-t border-slate-100 pt-3 text-xs text-slate-500">
            <p>renda − despesas = resultado</p>
            <p>
              <strong className="font-semibold text-slate-600">Só lançamentos pagos:</strong>{' '}
              <button
                type="button"
                onClick={() => setPainel('resultadoPago')}
                aria-label="Ver os lançamentos pagos que formam o resultado do mês"
                aria-haspopup="dialog"
                className="rounded font-bold tabular-nums underline decoration-dotted underline-offset-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                {moeda(resultadoPago)}
              </button>{' '}
              · {rotuloCriterio('pagos', resumo)}
            </p>
          </div>
        </CardContent>
      </Card>

      {/* Donuts */}
      <div className="grid gap-4 lg:grid-cols-2">
        <Donut
          titulo="Despesas por categoria"
          total={totalDespesas}
          dados={despesasPorCategoria}
          config={configDespesas}
          vazio="Nenhuma despesa neste mês."
          onAbrir={(categoriaId) =>
            setPainel({ tipo: 'categoria', natureza: 'despesa', categoriaId })
          }
        />
        <Donut
          titulo="Renda por categoria"
          total={totalRenda}
          dados={rendaPorCategoria}
          config={configRenda}
          vazio="Nenhuma renda neste mês."
          onAbrir={(categoriaId) =>
            setPainel({ tipo: 'categoria', natureza: 'renda', categoriaId })
          }
        />
      </div>

      {/* Ainda posso gastar */}
      {orcamentosAtivos.length > 0 && (
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-base">Ainda posso gastar</CardTitle>
          </CardHeader>
          <CardContent className="space-y-3">
            <button
              type="button"
              onClick={() => setPainel('aindaPosso')}
              aria-label="Ver os lançamentos que formam o gasto dos orçamentos deste mês"
              aria-haspopup="dialog"
              className={cn(
                'rounded text-2xl font-bold tabular-nums focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                aindaPossoGastar >= 0 ? 'text-emerald-600' : 'text-rose-600',
              )}
            >
              {moeda(aindaPossoGastar)}
            </button>{' '}
            <p className="text-xs text-slate-500">
              {moeda(realizadoTotal)} de {moeda(limiteTotal)} dos orçamentos do mês
            </p>
            <ul role="list" className="space-y-2">
              {orcamentosAtivos.map((o) => {
                const cor = semaforo(o.realizado, o.limite)
                const pct = o.limite > 0 ? Math.min(100, (o.realizado / o.limite) * 100) : 100
                return (
                  <li key={o.id}>
                    <div className="flex items-baseline justify-between gap-2 text-sm">
                      <span className="truncate text-slate-700">{o.nome}</span>
                      <span className="shrink-0 text-xs tabular-nums text-slate-500">
                        {moeda(o.realizado)} / {moeda(o.limite)}
                      </span>
                    </div>
                    <div className="mt-1 h-1.5 w-full overflow-hidden rounded-full bg-slate-100">
                      <div
                        className={cn(
                          'h-full rounded-full',
                          cor === 'verde' && 'bg-emerald-500',
                          cor === 'amarelo' && 'bg-amber-500',
                          cor === 'vermelho' && 'bg-rose-500',
                        )}
                        style={{ width: `${pct}%` }}
                      />
                    </div>
                  </li>
                )
              })}
            </ul>
          </CardContent>
        </Card>
      )}

      {/* Últimos lançamentos */}
      <Card>
        <CardHeader className="flex-row items-center justify-between pb-2">
          <CardTitle className="text-base">Últimos lançamentos</CardTitle>
          <span className="text-xs text-slate-500">mais recentes</span>
        </CardHeader>
        <CardContent>
          {ultimos.length === 0 ? (
            <p className="py-6 text-center text-sm text-slate-500">
              Nenhum lançamento ainda. Lance o primeiro pelo botão “Novo”.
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
                />
              ))}
            </ul>
          )}
        </CardContent>
      </Card>

      {/* Pilha flutuante: lista → detalhe → edição, fechando um nível por vez. */}
      <PilhaLancamentos
        aberta={painel !== null}
        titulo={painelDados.titulo}
        subtitulo={painelDados.legenda ?? nomeMes(mes)}
        lista={painelDados.lista}
        total={painelDados.total}
        modo={painelDados.modo}
        ajuste={painelDados.ajuste}
        categorias={categorias}
        contas={contas}
        cartoes={cartoes}
        lancamentos={lancamentos}
        origem="inicio"
        onSalvo={dados.recarregar}
        onFechar={() => setPainel(null)}
      />
    </div>
  )
}

/* ---- Donut de uma natureza por categoria ---- */

type Fatia = { id: string; nome: string; valor: number; cor: string }

function porCategoria(
  lista: Lancamento[],
  creditos: Lancamento[],
  nomeDe: (id: string) => string,
): Fatia[] {
  const mapa = new Map<string, Fatia>()
  const somar = (l: Lancamento, sinal: number) => {
    const chave = l.categoria_id || 'sem'
    const atual = mapa.get(chave)
    if (atual) atual.valor += sinal * l.valor
    else {
      mapa.set(chave, {
        id: chave,
        nome: nomeDe(l.categoria_id),
        valor: sinal * l.valor,
        cor: corDaCategoria(chave),
      })
    }
  }
  for (const l of lista) somar(l, 1)
  /* O crédito de fatura abate a categoria em que caiu; hoje ele vem sem
     categoria, então abate a fatia "Sem categoria". */
  for (const l of creditos) somar(l, -1)
  return [...mapa.values()].sort((a, b) => b.valor - a.valor)
}

const PALETA = [
  '#ef4444',
  '#f97316',
  '#f59e0b',
  '#eab308',
  '#84cc16',
  '#22c55e',
  '#10b981',
  '#14b8a6',
  '#06b6d4',
  '#0ea5e9',
  '#3b82f6',
  '#6366f1',
  '#8b5cf6',
  '#a855f7',
  '#d946ef',
  '#ec4899',
  '#f43f5e',
  '#64748b',
]

function corDaCategoria(id: string): string {
  let h = 0
  for (let i = 0; i < id.length; i++) h = (h * 31 + id.charCodeAt(i)) % 997
  return PALETA[h % PALETA.length]
}

function mapearConfig(fatias: Fatia[]): ChartConfig {
  const cfg: ChartConfig = {}
  for (const f of fatias) cfg[f.nome] = { label: f.nome, color: f.cor }
  return cfg
}

function Donut({
  titulo,
  total,
  dados,
  config,
  vazio,
  onAbrir,
}: {
  titulo: string
  total: number
  dados: Fatia[]
  config: ChartConfig
  vazio: string
  /** Abre a lista da categoria (chave `id`, 'sem' = sem categoria). */
  onAbrir?: (categoriaId: string) => void
}) {
  return (
    <Card>
      <CardHeader className="pb-1">
        <CardTitle className="text-base">{titulo}</CardTitle>
      </CardHeader>
      <CardContent>
        {dados.length === 0 ? (
          <p className="py-8 text-center text-sm text-slate-500">{vazio}</p>
        ) : (
          <>
            <button
              type="button"
              onClick={() => onAbrir?.(dados[0].id)}
              aria-label={`Ver o detalhamento de ${titulo}`}
              aria-haspopup="dialog"
              className="rounded-md text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              <p className="text-xl font-bold tabular-nums text-slate-900">{moeda(total)}</p>
              <p className="text-[11px] text-slate-500">
                {dados.length} categoria(s) · toque para abrir
              </p>
            </button>
            <div className="mt-2 grid gap-2 sm:grid-cols-[minmax(0,1fr)_minmax(0,1fr)] sm:items-center">
              <div className="relative mx-auto aspect-square w-full max-w-[190px]">
                <ChartContainer config={config} className="mx-auto aspect-square h-[190px]">
                  <PieChart>
                    <ChartTooltip content={<ChartTooltipContent nameKey="nome" hideLabel />} />
                    <Pie
                      data={dados}
                      dataKey="valor"
                      nameKey="nome"
                      innerRadius="58%"
                      outerRadius="92%"
                      strokeWidth={2}
                      paddingAngle={dados.length > 1 ? 1.5 : 0}
                      cursor="pointer"
                      onClick={(_d: unknown, indice: number) => {
                        const f = dados[indice]
                        if (f) onAbrir?.(f.id)
                      }}
                    >
                      {dados.map((f) => (
                        <Cell key={f.nome} fill={f.cor} />
                      ))}
                    </Pie>
                  </PieChart>
                </ChartContainer>
              </div>
              <ul role="list" className="space-y-1 text-sm">
                {dados.slice(0, 6).map((f) => (
                  <li key={f.nome}>
                    <button
                      type="button"
                      onClick={() => onAbrir?.(f.id)}
                      aria-label={`Ver os lançamentos de ${f.nome} (${moeda(f.valor)})`}
                      aria-haspopup="dialog"
                      className="flex w-full items-center gap-2 rounded px-1 py-0.5 text-left hover:bg-slate-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                    >
                      <span
                        aria-hidden="true"
                        className="size-2.5 shrink-0 rounded-full"
                        style={{ backgroundColor: f.cor }}
                      />
                      <span className="min-w-0 flex-1 truncate text-slate-600">{f.nome}</span>
                      <span className="shrink-0 tabular-nums text-slate-500">{moeda(f.valor)}</span>
                      <ChevronRight
                        aria-hidden="true"
                        className="size-3.5 shrink-0 text-slate-300"
                      />
                    </button>
                  </li>
                ))}
                {dados.length > 6 && (
                  <li className="pl-4 text-xs text-slate-400">+{dados.length - 6} categoria(s)</li>
                )}
              </ul>
            </div>
          </>
        )}
      </CardContent>
    </Card>
  )
}
