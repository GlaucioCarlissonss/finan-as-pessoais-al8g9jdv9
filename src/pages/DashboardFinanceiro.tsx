/* Dashboard Financeiro: visão Mensal (cards + sanfonas por fonte) e visão Anual
   (matriz tipo planilha, uma coluna por mês), com realtime, filtros e os quatro
   estados.

   REGRA DE DINHEIRO (dono, 12/12/2026, mantida): a conta é LÍQUIDA — o crédito
   de fatura abate a despesa. Desde 13/12/2026 ele não aparece como número: entra
   dentro de "Despesas" (`despesasLiquidas()`), e a conta escrita na tela passa a
   ser renda − despesas = resultado. Em dez/2026: 27.852,00 − 15.190,41 =
   R$ 12.661,59 (bruta 20.537,63 menos 5.347,22 de créditos).
   Quem soma é resumoPeriodo(), em `@/lib/ajustes`; esta tela só exibe.

   TOTAL GERAL DO PERÍODO (pedido do dono, 14/12/2026): "na tela de Dashboard não
   mostra o total geral das despesas separadas e receitas. E no final gostaria de
   ter a receita total − a despesa total". A faixa `totaisDoMes` escreve a conta
   na ordem em que ela é lida.

   SANFONA DE DESPESAS POR FONTE: no CARTÃO o total é líquido (despesas −
   créditos do mesmo cartão no mês) e a lista traz os créditos abatendo; na
   CONTA é bruto. A soma das fontes fecha com o card de Despesas.

   RÓTULO DO CRITÉRIO: aqui é o mês INTEIRO (pagos + previstos) e a tela diz
   isso, mostrando também o resultado "só pagos" para ninguém achar que um dos
   dois números está errado.

   PILHA DE PAINÉIS (pedido do dono, 09/12/2026): "todo gráfico, todo número,
   seja clicável e abra a tela flutuante com o detalhamento da informação" e
   "ao fechar volte para a tela anterior, e não a inicial". Nesta tela abrem a
   pilha:
     · os 4 cards de KPI (mensal e anual);
     · o número "só pagos" da faixa de critério;
     · o total de CADA fonte nas sanfonas e cada lançamento dentro delas;
     · CADA célula da matriz anual (mês e coluna Total), de fonte e de total.
   O motor é um só: `Camada` (profundidade/Esc/foco) + `PilhaInfo` (composição
   do número) + `PilhaLancamentos` (lista → detalhe → edição). Nada de pilha
   própria por tela.

   FONTE das sanfonas: cartão quando a linha é de cartão, conta quando não é.
   Agrupar por conta juntava 6 cartões em "Conta corrente" (09/12/2026). */
import { useEffect, useState } from 'react'
import { useToast } from '@/hooks/use-toast'
import { useFinanceiroGrid } from '@/hooks/useFinanceiroGrid'
import type { GrupoFonte, Visao } from '@/types/financeiro'
import { moeda, rotuloMes } from '@/lib/format'
import { ehCreditoDeFatura, despesasLiquidas } from '@/lib/ajustes'
import { Kpi } from '@/components/pecas'
import { ItemFonte } from '@/components/ItemFonte'
import { TabelaAnual, MatrizSkeleton, type CelulaAnual } from '@/components/TabelaAnual'
import { PilhaLancamentos, type ModoSoma } from '@/components/PilhaLancamentos'
import { PilhaInfo, type ItemInfo } from '@/components/PilhaInfo'
import { Button } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { Skeleton } from '@/components/ui/skeleton'
import { Inbox } from 'lucide-react'
import { listar, listarLancamentos } from '@/lib/dados'
import { cn } from '@/lib/utils'
import type { Cartao, Categoria, Conta, Lancamento } from '@/lib/dados'

type Catalogo = {
  categorias: Categoria[]
  contas: Conta[]
  cartoes: Cartao[]
  lancamentos: Lancamento[]
}

const CATALOGO_VAZIO: Catalogo = { categorias: [], contas: [], cartoes: [], lancamentos: [] }

/** Natureza de um número nesta tela. */
type NaturezaCard = 'renda' | 'despesas' | 'resultado' | 'saldo'

/** Chave da fonte de um lançamento — a mesma do hook do grid. */
function fonteDe(l: Lancamento): string {
  if (l.cartao_id) return `cartao:${l.cartao_id}`
  if (l.conta_id) return `conta:${l.conta_id}`
  return 'sem-fonte'
}

function daNatureza(l: Lancamento, n: NaturezaCard): boolean {
  if (n === 'despesas') return l.tipo === 'despesa'
  if (n === 'renda') return l.tipo === 'receita' && !ehCreditoDeFatura(l)
  return true
}

/** O que está aberto na pilha desta tela. */
type Alvo =
  | { tipo: 'composicao'; titulo: string; subtitulo: string; itens: ItemInfo[]; rodape: string }
  | {
      tipo: 'lista'
      titulo: string
      subtitulo: string
      lista: Lancamento[]
      total: number
      modo: ModoSoma
      ajuste?: number
    }
  | { tipo: 'lancamento'; id: string }
  | null

function SanfonaSkeleton() {
  return (
    <div className="space-y-2">
      {[0, 1, 2].map((i) => (
        <Skeleton key={i} className="h-12 w-full rounded-lg" />
      ))}
    </div>
  )
}

export default function DashboardFinanceiro() {
  const grid = useFinanceiroGrid()
  const { toast } = useToast()
  const [visao, setVisao] = useState<Visao>('mensal')
  /* Painel flutuante empilhado (pedido repetido do dono). */
  const [alvo, setAlvo] = useState<Alvo>(null)
  const [catalogo, setCatalogo] = useState<Catalogo>(CATALOGO_VAZIO)

  /* Catálogo para o detalhe/edição dentro da pilha. Carregado da mesma camada
     de dados das telas (que já filtra por user_id) — nunca por leitura solta da
     coleção, para não reaparecer o vazamento entre contas. */
  useEffect(() => {
    let vivo = true
    ;(async () => {
      try {
        const [cats, cs, ks, ls] = await Promise.all([
          listar<Categoria>('categorias_user', { sort: 'ordem,nome' }),
          listar<Conta>('contas', { sort: 'nome' }),
          listar<Cartao>('cartoes_fatura', { sort: 'nome' }),
          listarLancamentos(),
        ])
        if (vivo) setCatalogo({ categorias: cats, contas: cs, cartoes: ks, lancamentos: ls })
      } catch (_) {
        /* sem catálogo o painel ainda lista; só não abre o detalhe completo */
      }
    })()
    return () => {
      vivo = false
    }
  }, [])

  useEffect(() => {
    if (grid.estado !== 'erro') return
    toast({
      variant: 'destructive',
      title: 'Não foi possível carregar os dados financeiros',
      action: (
        <Button variant="outline" size="sm" onClick={grid.tentarNovamente}>
          Tentar novamente
        </Button>
      ),
    })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [grid.estado])

  const anual = visao === 'anual'
  const carregando = grid.estado === 'carregando'
  const vazio = grid.estado === 'vazio'
  const carregandoAnual = grid.estadoAnual === 'carregando'
  const vazioAnual = grid.estadoAnual === 'vazio'

  const renda = anual ? grid.anual.renda : grid.renda
  /* Despesa LÍQUIDA (13/12/2026): já com o crédito de fatura abatido. É o que
     faz `renda − despesas = resultado` fechar sem exibir a devolução. */
  const despesas = anual ? despesasLiquidas(grid.anual) : grid.despesas
  const resultado = anual ? grid.anual.saldo : grid.resultadoMes

  /* Listas-base: do mês ou do ano inteiro, conforme a visão. */
  const noPeriodo = catalogo.lancamentos.filter((l) =>
    anual ? l.data.slice(0, 4) === grid.ano : l.data.slice(0, 7) === grid.mes,
  )
  const listaRenda = noPeriodo.filter((l) => daNatureza(l, 'renda'))
  const listaDespesas = noPeriodo.filter((l) => daNatureza(l, 'despesas'))
  const listaPagos = noPeriodo.filter((l) => l.pago)
  const rotuloEscopo = anual ? `Ano ${grid.ano}` : rotuloMes(grid.mes)

  const tituloDe = (n: NaturezaCard) =>
    ({
      renda: 'Renda',
      despesas: 'Despesas',
      resultado: 'Resultado',
      saldo: 'Resultado',
    })[n]

  /* A lista de despesas inclui a linha de crédito que abate (modo 'cartao'),
     senão o rodapé diria que não fecha com o card — que agora é LÍQUIDO. */
  const listaCreditos = noPeriodo.filter((l) => ehCreditoDeFatura(l))

  const listaDe = (n: NaturezaCard) =>
    n === 'renda'
      ? listaRenda
      : n === 'despesas'
        ? [...listaDespesas, ...listaCreditos]
        : [...listaRenda, ...listaDespesas]

  /* Abre a LISTA de uma natureza (nível 1 = a lista que forma o número). */
  function abrirLista(n: NaturezaCard, escopo = rotuloEscopo) {
    const lista = listaDe(n)
    setAlvo({
      tipo: 'lista',
      titulo: `${tituloDe(n)} · ${escopo}`,
      subtitulo: `${lista.length} lançamento(s)`,
      lista,
      total: n === 'renda' ? renda : n === 'despesas' ? despesas : resultado,
      modo: n === 'renda' ? 'sem' : n === 'despesas' ? 'cartao' : 'com',
    })
  }

  /* Abre a COMPOSIÇÃO do resultado (renda − despesas = resultado), com cada
     parcela levando à lista dela no nível 2. "Resultado" não é soma de uma
     lista. */
  function abrirResultado(escopo = rotuloEscopo) {
    setAlvo({
      tipo: 'composicao',
      titulo: `Resultado de ${escopo}`,
      subtitulo: 'renda − despesas = resultado',
      itens: [
        {
          rotulo: 'Renda',
          valor: moeda(renda),
          cor: 'receita',
          total: renda,
          lista: listaRenda,
          modo: 'sem',
          nota: `${listaRenda.length} lançamento(s)`,
        },
        {
          rotulo: 'Despesas',
          valor: `− ${moeda(despesas)}`,
          cor: 'despesa',
          total: -despesas,
          lista: [...listaDespesas, ...listaCreditos],
          modo: 'cartao',
          nota: `${listaDespesas.length} saída(s), já sem o abatimento da fatura`,
        },
        {
          rotulo: 'Resultado',
          valor: moeda(renda - despesas),
          cor: renda - despesas >= 0 ? 'receita' : 'despesa',
          nota: 'renda − despesas = resultado',
        },
      ],
      rodape:
        'Resultado = renda − despesas. O crédito de fatura (estorno/desconto) já vem abatido dentro de Despesas: o número é o valor final a pagar.',
    })
  }

  /* Abre o total de uma fonte (sanfona) no mês. */
  function abrirFonte(g: GrupoFonte, tipo: 'receita' | 'despesa') {
    /* SANFONA DE DESPESAS (ordem do dono, 12/12/2026): no CARTÃO a lista traz as
       despesas E as devoluções do mesmo cartão/mês, que abatem. O rodapé soma no
       modo 'cartao' (despesa +, crédito de cartão −) e fecha com o total líquido
       do grupo — que é o valor final a pagar. Na CONTA não há crédito de fatura:
       lista e total seguem brutos. */
    const doGrupo = noPeriodo.filter((l) => fonteDe(l) === g.id)
    const ehCartao = g.id.startsWith('cartao:') && tipo === 'despesa'
    const lista = (
      ehCartao
        ? doGrupo.filter((l) => l.tipo === 'despesa' || ehCreditoDeFatura(l))
        : doGrupo.filter((l) => (tipo === 'receita' ? l.tipo === 'receita' : l.tipo === 'despesa'))
    ).sort((a, b) => a.data.localeCompare(b.data))
    setAlvo({
      tipo: 'lista',
      titulo: `${g.nome} · ${rotuloEscopo}`,
      subtitulo: ehCartao
        ? `despesas e créditos · ${lista.length} item(ns) · líquido`
        : `${tipo === 'receita' ? 'créditos' : 'lançamentos'} · ${lista.length} item(ns)`,
      lista,
      total: g.total,
      modo: ehCartao ? 'cartao' : 'sem',
    })
  }
  /* Abre uma célula da matriz anual: o mês (ou o ano inteiro) daquela natureza
     e, quando há fonte, restrito à fonte. */
  function abrirCelula(c: CelulaAnual) {
    const mes = c.indiceMes === null ? null : String(c.indiceMes + 1).padStart(2, '0')
    const escopo = mes ? `${mes}/${grid.ano}` : `Ano ${grid.ano}`
    const doAno = catalogo.lancamentos.filter((l) => l.data.slice(0, 4) === grid.ano)
    const doMes = mes ? doAno.filter((l) => l.data.slice(5, 7) === mes) : doAno
    const daFonte = c.fonteId ? doMes.filter((l) => fonteDe(l) === c.fonteId) : doMes

    const nat: NaturezaCard =
      c.natureza === 'despesa' ? 'despesas' : c.natureza === 'saldo' ? 'resultado' : 'renda'

    const somar = (ls: Lancamento[]) => ls.reduce((s, l) => s + l.valor, 0)
    const rendaF = c.natureza === 'saldo' ? daFonte.filter((l) => daNatureza(l, 'renda')) : []
    const despesaF = c.natureza === 'saldo' ? daFonte.filter((l) => daNatureza(l, 'despesas')) : []
    /* A célula de resultado é líquida: o painel leva também os créditos do
       recorte, senão a lista não fecharia com o número da célula. */
    const devolucaoF = daFonte.filter((l) => ehCreditoDeFatura(l))
    const lista =
      nat === 'resultado'
        ? [...rendaF, ...despesaF, ...devolucaoF]
        : daFonte.filter((l) => daNatureza(l, nat))
    const nome = c.fonteNome ? `${c.fonteNome} · ` : ''

    if (nat === 'resultado') {
      setAlvo({
        tipo: 'composicao',
        titulo: `${nome}Resultado de ${escopo}`,
        subtitulo: 'renda − despesas = resultado',
        itens: [
          {
            rotulo: 'Renda',
            valor: moeda(somar(rendaF)),
            cor: 'receita',
            total: somar(rendaF),
            lista: rendaF,
            modo: 'sem',
            nota: `${rendaF.length} lançamento(s)`,
          },
          {
            rotulo: 'Despesas',
            valor: `− ${moeda(somar(despesaF) - somar(devolucaoF))}`,
            cor: 'despesa',
            total: -(somar(despesaF) - somar(devolucaoF)),
            lista: [...despesaF, ...devolucaoF],
            modo: 'cartao',
            nota: `${despesaF.length} saída(s), já sem o abatimento da fatura`,
          },
          {
            rotulo: 'Resultado',
            valor: moeda(c.valor),
            cor: c.valor >= 0 ? 'receita' : 'despesa',
            nota: 'renda − despesas = resultado (o número da célula)',
          },
        ],
        rodape: `${escopo}${c.fonteId ? ` · ${c.fonteNome}` : ''}. Toque numa linha para abrir a lista.`,
      })
      return
    }

    setAlvo({
      tipo: 'lista',
      titulo: `${nome}${tituloDe(nat)} · ${escopo}`,
      subtitulo: `${lista.length} lançamento(s)`,
      lista,
      /* O rodapé mostra o NÚMERO DA CÉLULA, não a soma recalculada: se as duas
         listas divergirem, a pilha avisa "não fecha" em vez de esconder. */
      total: c.valor,
      modo: 'sem',
    })
  }

  const cartoesResumo = (comClique: boolean) => (
    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
      {comClique ? (
        <>
          <KpiAberto
            titulo="Renda"
            valor={moeda(renda)}
            destaque="verde"
            rotuloAbrir={`Ver os lançamentos da renda de ${rotuloEscopo}`}
            onClick={() => abrirLista('renda')}
          />
          <KpiAberto
            titulo="Despesas"
            valor={moeda(despesas)}
            destaque="vermelho"
            sub={anual ? 'lançamentos do ano' : 'pagos + previstos do mês'}
            rotuloAbrir={`Ver os lançamentos de despesa de ${rotuloEscopo}`}
            onClick={() => abrirLista('despesas')}
          />
          <KpiAberto
            titulo="Resultado"
            valor={moeda(resultado)}
            destaque={resultado >= 0 ? 'verde' : 'vermelho'}
            sub={anual ? 'renda − despesas = resultado' : grid.criterio}
            rotuloAbrir={`Ver como se forma o resultado de ${rotuloEscopo}`}
            onClick={() => abrirResultado()}
          />
        </>
      ) : (
        <>
          <Kpi titulo="Renda" valor={moeda(renda)} destaque="verde" />
          <Kpi
            titulo="Despesas"
            valor={moeda(despesas)}
            destaque="vermelho"
            sub={anual ? 'lançamentos do ano' : 'pagos + previstos do mês'}
          />
          <Kpi
            titulo="Resultado"
            valor={moeda(resultado)}
            destaque={resultado >= 0 ? 'verde' : 'vermelho'}
            sub={anual ? 'renda − despesas = resultado' : grid.criterio}
          />
        </>
      )}
    </div>
  )

  /* TOTAL GERAL do período (pedido do dono, 14/12/2026): "na tela de Dashboard
     não mostra o total geral das despesas separadas e receitas. E no final
     gostaria de ter a receita total − a despesa total". Os três números na
     ordem da conta, para a subtração ser lida, não deduzida. */
  const totaisDoMes = (
    <Card>
      <CardContent className="flex flex-col gap-3 py-4 sm:flex-row sm:items-end sm:justify-between">
        <div className="flex flex-wrap items-end gap-x-6 gap-y-3">
          <div>
            <p className="text-xs font-medium text-slate-500">Receita total</p>
            <p className="text-xl font-bold tabular-nums text-emerald-600">{moeda(renda)}</p>
          </div>
          <p className="pb-1 text-lg font-bold text-slate-300">−</p>
          <div>
            <p className="text-xs font-medium text-slate-500">
              Despesa total <span className="font-normal">(já sem o abatimento da fatura)</span>
            </p>
            <p className="text-xl font-bold tabular-nums text-rose-600">{moeda(despesas)}</p>
          </div>
          <p className="pb-1 text-lg font-bold text-slate-300">=</p>
          <div>
            <p className="text-xs font-medium text-slate-500">Resultado</p>
            <p
              className={cn(
                'text-xl font-bold tabular-nums',
                resultado >= 0 ? 'text-emerald-700' : 'text-rose-700',
              )}
            >
              {moeda(resultado)}
            </p>
          </div>
        </div>
        <p className="max-w-xs text-[11px] leading-tight text-slate-500">
          {rotuloEscopo}: receita total − despesa total = resultado. É o mesmo número dos cards
          acima — aqui escrito como conta.
        </p>
      </CardContent>
    </Card>
  )

  /* Rótulo do critério: este painel conta o mês inteiro e o diz; o número
     "só pagos" fica à vista — e CLICÁVEL — para o outro número não parecer
     errado e para o dono poder abrir o detalhamento dele também. */
  const faixaCriterio = anual ? null : (
    <p className="rounded-lg border border-sky-100 bg-sky-50 px-3 py-2 text-xs text-sky-900">
      Este painel conta <strong>todos os lançamentos do mês</strong> (pagos e previstos). Só os
      pagos, o resultado seria{' '}
      <button
        type="button"
        onClick={() =>
          setAlvo({
            tipo: 'composicao',
            titulo: `Resultado só dos pagos · ${rotuloMes(grid.mes)}`,
            subtitulo: 'renda − despesas = resultado, contando apenas lançamentos pagos',
            itens: [
              {
                rotulo: 'Renda recebida',
                valor: moeda(
                  listaPagos.filter((l) => daNatureza(l, 'renda')).reduce((s, l) => s + l.valor, 0),
                ),
                cor: 'receita',
                total: listaPagos
                  .filter((l) => daNatureza(l, 'renda'))
                  .reduce((s, l) => s + l.valor, 0),
                lista: listaPagos.filter((l) => daNatureza(l, 'renda')),
                modo: 'sem',
                nota: `${listaPagos.filter((l) => daNatureza(l, 'renda')).length} receita(s) paga(s)`,
              },
              {
                rotulo: 'Despesas pagas',
                valor: `− ${moeda(
                  listaPagos
                    .filter((l) => daNatureza(l, 'despesas'))
                    .reduce((s, l) => s + l.valor, 0) -
                    listaPagos.filter((l) => ehCreditoDeFatura(l)).reduce((s, l) => s + l.valor, 0),
                )}`,
                cor: 'despesa',
                total: -(
                  listaPagos
                    .filter((l) => daNatureza(l, 'despesas'))
                    .reduce((s, l) => s + l.valor, 0) -
                  listaPagos.filter((l) => ehCreditoDeFatura(l)).reduce((s, l) => s + l.valor, 0)
                ),
                lista: [
                  ...listaPagos.filter((l) => daNatureza(l, 'despesas')),
                  ...listaPagos.filter((l) => ehCreditoDeFatura(l)),
                ],
                modo: 'cartao',
                nota: `${listaPagos.filter((l) => daNatureza(l, 'despesas')).length} saída(s), já sem o abatimento da fatura`,
              },
              {
                rotulo: 'Resultado pago',
                valor: moeda(grid.resultadoPago),
                cor: grid.resultadoPago >= 0 ? 'receita' : 'despesa',
                nota: 'renda recebida − despesas pagas',
              },
            ],
            rodape: 'É o número que a tela de Lançamentos mostra. Previstos ficam de fora.',
          })
        }
        aria-haspopup="dialog"
        className="font-bold tabular-nums underline decoration-dotted underline-offset-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
      >
        {moeda(grid.resultadoPago)}
      </button>{' '}
      — só para conferência: as telas todas mostram o mês inteiro.
    </p>
  )

  return (
    <div className="space-y-4 p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h1 className="text-xl font-bold text-slate-900">Dashboard Financeiro</h1>
        <div className="flex flex-wrap items-center gap-2">
          <Tabs value={visao} onValueChange={(v) => setVisao(v as Visao)}>
            <TabsList aria-label="Tipo de visão">
              <TabsTrigger value="mensal" className="min-h-[36px] px-3">
                Mensal
              </TabsTrigger>
              <TabsTrigger value="anual" className="min-h-[36px] px-3">
                Anual
              </TabsTrigger>
            </TabsList>
          </Tabs>
          {anual ? (
            <Select value={grid.ano} onValueChange={grid.setAno}>
              <SelectTrigger aria-label="Ano do grid financeiro" className="h-10 w-32">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {grid.anos.map((a) => (
                  <SelectItem key={a} value={a}>
                    {a}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          ) : (
            <Select value={grid.mes} onValueChange={grid.setMes}>
              <SelectTrigger aria-label="Mês do grid financeiro" className="h-10 w-40">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {grid.meses.map((m) => (
                  <SelectItem key={m} value={m}>
                    {rotuloMes(m)}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          )}
        </div>
      </div>

      <p className="rounded-lg border border-sky-100 bg-sky-50 px-3 py-2 text-xs text-sky-900">
        Toque em qualquer número, valor de fonte ou célula da matriz para abrir o detalhamento por
        cima desta tela. Ao fechar, você volta para cá com a visão e o período escolhidos.
      </p>

      {anual ? (
        vazioAnual ? (
          <Card className="flex flex-col items-center gap-2 px-6 py-12 text-center">
            <Inbox aria-hidden="true" className="size-10 text-slate-300" />
            <p className="text-base font-semibold text-slate-700">Nenhum lançamento encontrado</p>
            <p className="max-w-sm text-sm text-slate-500">
              Não há renda ou despesas em {grid.ano}. Registre um lançamento nas telas existentes e
              ele aparece aqui automaticamente.
            </p>
          </Card>
        ) : (
          <>
            {carregandoAnual ? (
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
                {[0, 1, 2, 3].map((i) => (
                  <Skeleton key={i} className="h-[74px] rounded-lg" />
                ))}
              </div>
            ) : (
              <div className="contents motion-safe:animate-in motion-safe:fade-in-0 motion-safe:duration-500">
                {cartoesResumo(true)}
              </div>
            )}

            {carregandoAnual ? (
              <MatrizSkeleton />
            ) : (
              <TabelaAnual
                ano={grid.ano}
                anual={grid.anual}
                onCelula={abrirCelula}
                onAbrirLancamento={(id) => setAlvo({ tipo: 'lancamento', id })}
              />
            )}
          </>
        )
      ) : vazio ? (
        <Card className="flex flex-col items-center gap-2 px-6 py-12 text-center">
          <Inbox aria-hidden="true" className="size-10 text-slate-300" />
          <p className="text-base font-semibold text-slate-700">Nenhum lançamento encontrado</p>
          <p className="max-w-sm text-sm text-slate-500">
            Não há renda ou despesas em {rotuloMes(grid.mes)}. Registre um lançamento nas telas
            existentes e ele aparece aqui automaticamente.
          </p>
        </Card>
      ) : (
        <>
          {carregando ? (
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
              {[0, 1, 2, 3].map((i) => (
                <Skeleton key={i} className="h-[74px] rounded-lg" />
              ))}
            </div>
          ) : (
            <div className="motion-safe:animate-in motion-safe:fade-in-0 motion-safe:duration-500">
              {cartoesResumo(true)}
            </div>
          )}

          {!carregando && totaisDoMes}

          {!carregando && faixaCriterio}

          <div className="space-y-6">
            {carregando ? (
              <>
                <SanfonaSkeleton />
                <SanfonaSkeleton />
                <SanfonaSkeleton />
              </>
            ) : (
              <div className="motion-safe:animate-in motion-safe:fade-in-0 motion-safe:duration-500 space-y-6">
                <Secao
                  titulo="Renda por fonte"
                  grupos={grid.fontesRenda}
                  tipo="receita"
                  vazio="Nenhuma renda neste mês."
                  onAbrirFonte={abrirFonte}
                  onAbrirLancamento={(id) => setAlvo({ tipo: 'lancamento', id })}
                />
                <Secao
                  titulo="Despesas por fonte"
                  grupos={grid.fontesDespesas}
                  tipo="despesa"
                  onAbrirFonte={abrirFonte}
                  onAbrirLancamento={(id) => setAlvo({ tipo: 'lancamento', id })}
                />
              </div>
            )}
          </div>
        </>
      )}

      {/* Pilha 1: composição de um número (resultado, resultado pago). */}
      <PilhaInfo
        aberta={alvo?.tipo === 'composicao'}
        titulo={alvo?.tipo === 'composicao' ? alvo.titulo : ''}
        subtitulo={alvo?.tipo === 'composicao' ? alvo.subtitulo : undefined}
        itens={alvo?.tipo === 'composicao' ? alvo.itens : []}
        rodape={alvo?.tipo === 'composicao' ? alvo.rodape : undefined}
        categorias={catalogo.categorias}
        contas={catalogo.contas}
        cartoes={catalogo.cartoes}
        lancamentos={catalogo.lancamentos}
        onSalvo={grid.tentarNovamente}
        onFechar={() => setAlvo(null)}
      />

      {/* Pilha 2: a lista que forma o número (e o detalhe e a edição por cima). */}
      <PilhaLancamentos
        origem="dashboard_financeiro"
        aberta={alvo?.tipo === 'lista'}
        titulo={alvo?.tipo === 'lista' ? alvo.titulo : ''}
        subtitulo={alvo?.tipo === 'lista' ? alvo.subtitulo : undefined}
        lista={alvo?.tipo === 'lista' ? alvo.lista : []}
        total={alvo?.tipo === 'lista' ? alvo.total : 0}
        modo={alvo?.tipo === 'lista' ? alvo.modo : 'sem'}
        ajuste={alvo?.tipo === 'lista' ? alvo.ajuste || 0 : 0}
        categorias={catalogo.categorias}
        contas={catalogo.contas}
        cartoes={catalogo.cartoes}
        lancamentos={catalogo.lancamentos}
        onSalvo={grid.tentarNovamente}
        onFechar={() => setAlvo(null)}
      />

      {/* Pilha 3: um lançamento específico, aberto direto no detalhe. */}
      <PilhaLancamentos
        origem="dashboard_financeiro"
        aberta={alvo?.tipo === 'lancamento'}
        titulo="Lançamento"
        lista={
          alvo?.tipo === 'lancamento' ? catalogo.lancamentos.filter((l) => l.id === alvo.id) : []
        }
        total={
          alvo?.tipo === 'lancamento'
            ? catalogo.lancamentos.find((l) => l.id === alvo.id)?.valor || 0
            : 0
        }
        modo="sem"
        abrirDetalhe
        categorias={catalogo.categorias}
        contas={catalogo.contas}
        cartoes={catalogo.cartoes}
        lancamentos={catalogo.lancamentos}
        onSalvo={grid.tentarNovamente}
        onFechar={() => setAlvo(null)}
      />
    </div>
  )
}

/** KPI clicável: abre a lista dos lançamentos que formam o número. */
function KpiAberto({
  titulo,
  valor,
  destaque,
  sub,
  rotuloAbrir,
  onClick,
}: {
  titulo: string
  valor: string
  destaque?: 'verde' | 'vermelho' | 'neutro'
  sub?: string
  rotuloAbrir: string
  onClick: () => void
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={rotuloAbrir}
      aria-haspopup="dialog"
      className="rounded-xl text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
    >
      <Kpi titulo={titulo} valor={valor} destaque={destaque} sub={sub} />
    </button>
  )
}

function Secao({
  titulo,
  grupos,
  tipo,
  vazio = 'Nenhum lançamento neste mês.',
  nota,
  onAbrirFonte,
  onAbrirLancamento,
}: {
  titulo: string
  grupos: GrupoFonte[]
  tipo: 'receita' | 'despesa'
  vazio?: string
  nota?: string
  onAbrirFonte?: (g: GrupoFonte, tipo: 'receita' | 'despesa') => void
  onAbrirLancamento?: (id: string) => void
}) {
  return (
    <section aria-label={titulo}>
      <h2 className="mb-2 text-sm font-semibold text-slate-700">{titulo}</h2>
      {nota && <p className="-mt-1 mb-2 text-xs text-slate-500">{nota}</p>}
      {grupos.length === 0 ? (
        <p className="rounded-lg border border-dashed border-slate-200 bg-white px-3 py-4 text-center text-sm text-slate-500">
          {vazio}
        </p>
      ) : (
        <div className="space-y-2">
          {grupos.map((g) => (
            <ItemFonte
              key={`${tipo}-${g.id}`}
              grupo={g}
              tipo={tipo}
              onAbrirValor={() => onAbrirFonte?.(g, tipo)}
              onAbrirLancamento={onAbrirLancamento}
            />
          ))}
        </div>
      )}
    </section>
  )
}
