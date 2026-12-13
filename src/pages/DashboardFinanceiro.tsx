/* Dashboard Financeiro: visão Mensal (cards + sanfonas por fonte) e visão Anual
   (matriz tipo planilha, uma coluna por mês), com realtime, filtros e os quatro
   estados.

   REGRA DE DINHEIRO (ordem do dono, 12/12/2026, que revoga a de 09/12):
   - estorno/desconto de fatura NÃO é receita (o crédito abate dívida de cartão);
   - mas ENTRA no resultado como abatimento da despesa: a conta é LÍQUIDA,
     renda − despesas + devoluções. Em dez/2026: 25.902,00 − 22.487,63 +
     5.347,22 = R$ 8.761,59 (antes, bruto, dava 3.414,37).
   Quem soma é resumoPeriodo(), em `@/lib/ajustes`; esta tela só exibe.

   SANFONA DE DESPESAS POR FONTE: no CARTÃO o total é líquido (despesas −
   devoluções do mesmo cartão no mês) e a lista traz os créditos abatendo; na
   CONTA é bruto. A sanfona "Devoluções e estornos por cartão" continua bruta.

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
import { ehCreditoDeFatura } from '@/lib/ajustes'
import { Kpi } from '@/components/pecas'
import { ItemFonte } from '@/components/ItemFonte'
import { TabelaAnual, MatrizSkeleton, type CelulaAnual } from '@/components/TabelaAnual'
import { PilhaLancamentos } from '@/components/PilhaLancamentos'
import { PilhaInfo, type ItemInfo } from '@/components/PilhaInfo'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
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
import type { Cartao, Categoria, Conta, Lancamento } from '@/lib/dados'

type Catalogo = {
  categorias: Categoria[]
  contas: Conta[]
  cartoes: Cartao[]
  lancamentos: Lancamento[]
}

const CATALOGO_VAZIO: Catalogo = { categorias: [], contas: [], cartoes: [], lancamentos: [] }

/** Natureza de um número nesta tela. */
type NaturezaCard = 'renda' | 'devolucoes' | 'despesas' | 'resultado' | 'saldo'

/** Chave da fonte de um lançamento — a mesma do hook do grid. */
function fonteDe(l: Lancamento): string {
  if (l.cartao_id) return `cartao:${l.cartao_id}`
  if (l.conta_id) return `conta:${l.conta_id}`
  return 'sem-fonte'
}

function daNatureza(l: Lancamento, n: NaturezaCard): boolean {
  if (n === 'despesas') return l.tipo === 'despesa'
  if (n === 'devolucoes') return ehCreditoDeFatura(l)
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
      modo: 'com' | 'sem'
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
  const devolucoes = anual ? grid.anual.devolucoes : grid.devolucoes
  const despesas = anual ? grid.anual.despesas : grid.despesas
  /* Resultado = renda − despesas + devoluções (ordem do dono, 12/12/2026). */
  const resultado = anual ? grid.anual.saldo : grid.resultadoMes

  /* Listas-base: do mês ou do ano inteiro, conforme a visão. */
  const noPeriodo = catalogo.lancamentos.filter((l) =>
    anual ? l.data.slice(0, 4) === grid.ano : l.data.slice(0, 7) === grid.mes,
  )
  const listaRenda = noPeriodo.filter((l) => daNatureza(l, 'renda'))
  const listaDevolucoes = noPeriodo.filter((l) => daNatureza(l, 'devolucoes'))
  const listaDespesas = noPeriodo.filter((l) => daNatureza(l, 'despesas'))
  const listaPagos = noPeriodo.filter((l) => l.pago)
  const rotuloEscopo = anual ? `Ano ${grid.ano}` : rotuloMes(grid.mes)

  const tituloDe = (n: NaturezaCard) =>
    ({
      renda: 'Renda',
      devolucoes: 'Devoluções e estornos',
      despesas: 'Despesas',
      resultado: 'Resultado',
      saldo: 'Resultado',
    })[n]

  const listaDe = (n: NaturezaCard) =>
    n === 'renda'
      ? listaRenda
      : n === 'devolucoes'
        ? listaDevolucoes
        : n === 'despesas'
          ? listaDespesas
          : [...listaRenda, ...listaDespesas]

  /* Abre a LISTA de uma natureza (nível 1 = a lista que forma o número). */
  function abrirLista(n: NaturezaCard, escopo = rotuloEscopo) {
    const lista = listaDe(n)
    setAlvo({
      tipo: 'lista',
      titulo: `${tituloDe(n)} · ${escopo}`,
      subtitulo: `${lista.length} lançamento(s)`,
      lista,
      total:
        n === 'renda'
          ? renda
          : n === 'devolucoes'
            ? devolucoes
            : n === 'despesas'
              ? despesas
              : resultado,
      modo: n === 'renda' || n === 'devolucoes' || n === 'despesas' ? 'sem' : 'com',
    })
  }

  /* Abre a COMPOSIÇÃO do resultado (renda − despesas + devoluções), com cada
     parcela levando à lista dela no nível 2. "Resultado" não é soma de uma
     lista. */
  function abrirResultado(escopo = rotuloEscopo) {
    setAlvo({
      tipo: 'composicao',
      titulo: `Resultado de ${escopo}`,
      subtitulo: 'renda − despesas + devoluções',
      itens: [
        {
          rotulo: 'Renda',
          valor: moeda(renda),
          cor: 'receita',
          total: renda,
          lista: listaRenda,
          modo: 'sem',
          nota: `${listaRenda.length} lançamento(s) · não inclui estorno nem desconto`,
        },
        {
          rotulo: 'Despesas',
          valor: `− ${moeda(despesas)}`,
          cor: 'despesa',
          total: -despesas,
          lista: listaDespesas,
          modo: 'com',
          nota: `${listaDespesas.length} lançamento(s)`,
        },
        {
          rotulo: 'Devoluções e estornos',
          valor: `+ ${moeda(devolucoes)}`,
          cor: 'receita',
          total: devolucoes,
          lista: listaDevolucoes,
          modo: 'sem',
          nota: `${listaDevolucoes.length} crédito(s) de fatura · abatem a despesa do cartão`,
        },
        {
          rotulo: 'Resultado',
          valor: moeda(renda - despesas + devolucoes),
          cor: renda - despesas + devolucoes >= 0 ? 'receita' : 'despesa',
          nota: 'renda − despesas + devoluções',
        },
      ],
      rodape:
        'Resultado = renda − despesas + devoluções (ordem do dono, 12/12/2026). Estorno e desconto de fatura não são receita: abatem a despesa que geraram, e o que aparece é o valor final a pagar.',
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
        ? `despesas e devoluções · ${lista.length} item(ns) · líquido`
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
      c.natureza === 'devolucao'
        ? 'devolucoes'
        : c.natureza === 'despesa'
          ? 'despesas'
          : c.natureza === 'saldo'
            ? 'resultado'
            : 'renda'

    const somar = (ls: Lancamento[]) => ls.reduce((s, l) => s + l.valor, 0)
    const rendaF = c.natureza === 'saldo' ? daFonte.filter((l) => daNatureza(l, 'renda')) : []
    const despesaF = c.natureza === 'saldo' ? daFonte.filter((l) => daNatureza(l, 'despesas')) : []
    /* A célula de resultado é líquida: o painel leva também as devoluções do
       recorte, senão mostraria renda − despesas e não fecharia com a célula. */
    const devolucaoF =
      c.natureza === 'saldo' ? daFonte.filter((l) => daNatureza(l, 'devolucoes')) : []
    const lista =
      nat === 'resultado'
        ? [...rendaF, ...despesaF, ...devolucaoF]
        : daFonte.filter((l) => daNatureza(l, nat))
    const nome = c.fonteNome ? `${c.fonteNome} · ` : ''

    if (nat === 'resultado') {
      setAlvo({
        tipo: 'composicao',
        titulo: `${nome}Resultado de ${escopo}`,
        subtitulo: 'renda − despesas + devoluções',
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
            valor: `− ${moeda(somar(despesaF))}`,
            cor: 'despesa',
            total: -somar(despesaF),
            lista: despesaF,
            modo: 'com',
            nota: `${despesaF.length} lançamento(s)`,
          },
          {
            rotulo: 'Devoluções e estornos',
            valor: `+ ${moeda(somar(devolucaoF))}`,
            cor: 'receita',
            total: somar(devolucaoF),
            lista: devolucaoF,
            modo: 'sem',
            nota: `${devolucaoF.length} crédito(s) de fatura · abatem a despesa`,
          },
          {
            rotulo: 'Resultado',
            valor: moeda(c.valor),
            cor: c.valor >= 0 ? 'receita' : 'despesa',
            nota: 'renda − despesas + devoluções (o número da célula)',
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
            titulo="Devoluções e estornos"
            valor={moeda(devolucoes)}
            destaque="neutro"
            sub="abatem a despesa do cartão"
            rotuloAbrir={`Ver os estornos e descontos de fatura de ${rotuloEscopo}`}
            onClick={() => abrirLista('devolucoes')}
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
            sub={anual ? 'renda − despesas + devoluções' : grid.criterio}
            rotuloAbrir={`Ver como se forma o resultado de ${rotuloEscopo}`}
            onClick={() => abrirResultado()}
          />
        </>
      ) : (
        <>
          <Kpi titulo="Renda" valor={moeda(renda)} destaque="verde" />
          <Kpi
            titulo="Devoluções e estornos"
            valor={moeda(devolucoes)}
            destaque="neutro"
            sub="abatem a despesa do cartão"
          />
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
            sub={anual ? 'renda − despesas + devoluções' : grid.criterio}
          />
        </>
      )}
    </div>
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
            subtitulo: 'renda − despesas + devoluções, contando apenas lançamentos pagos',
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
                valor: `− ${moeda(listaPagos.filter((l) => daNatureza(l, 'despesas')).reduce((s, l) => s + l.valor, 0))}`,
                cor: 'despesa',
                total: -listaPagos
                  .filter((l) => daNatureza(l, 'despesas'))
                  .reduce((s, l) => s + l.valor, 0),
                lista: listaPagos.filter((l) => daNatureza(l, 'despesas')),
                modo: 'com',
                nota: `${listaPagos.filter((l) => daNatureza(l, 'despesas')).length} despesa(s) paga(s)`,
              },
              {
                rotulo: 'Devoluções e estornos (pagos)',
                valor: `+ ${moeda(listaPagos.filter((l) => daNatureza(l, 'devolucoes')).reduce((s, l) => s + l.valor, 0))}`,
                cor: 'receita',
                total: listaPagos
                  .filter((l) => daNatureza(l, 'devolucoes'))
                  .reduce((s, l) => s + l.valor, 0),
                lista: listaPagos.filter((l) => daNatureza(l, 'devolucoes')),
                modo: 'sem',
                nota: `${listaPagos.filter((l) => daNatureza(l, 'devolucoes')).length} crédito(s) de fatura pago(s) · abatem a despesa`,
              },
              {
                rotulo: 'Resultado pago',
                valor: moeda(grid.resultadoPago),
                cor: grid.resultadoPago >= 0 ? 'receita' : 'despesa',
                nota: 'renda recebida − despesas pagas + devoluções pagas',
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
      {grid.devolucoes > 0 && (
        <>
          {' '}
          As devoluções e estornos (<strong>{moeda(grid.devolucoes)}</strong>) já abatem a despesa
          do cartão: entram no resultado, e o que aparece é o valor final a pagar.
        </>
      )}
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
              Não há renda, devoluções ou despesas em {grid.ano}. Registre um lançamento nas telas
              existentes e ele aparece aqui automaticamente.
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
            Não há renda, devoluções ou despesas em {rotuloMes(grid.mes)}. Registre um lançamento
            nas telas existentes e ele aparece aqui automaticamente.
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
                  titulo="Devoluções e estornos por cartão"
                  grupos={grid.fontesDevolucoes}
                  tipo="receita"
                  vazio="Nenhum crédito de fatura neste mês."
                  nota="Crédito de fatura (estorno, desconto, cancelamento). Não é receita, mas abate a despesa: entra no resultado como abatimento, e o que aparece é o valor final a pagar."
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
