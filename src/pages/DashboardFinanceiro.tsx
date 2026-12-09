/* Dashboard Financeiro: visão Mensal (cards + sanfonas por fonte) e visão Anual
   (matriz tipo planilha, uma coluna por mês), com realtime, filtros e os quatro
   estados.

   REGRA DE DINHEIRO (ordem do dono, 08/12 e 09/12/2026):
   - estorno/desconto de fatura NÃO é receita (o crédito abate dívida de cartão);
   - e NÃO entra no resultado: a conta é BRUTA, renda − despesas. Devoluções
     aparecem como linha informativa própria. Em dez/2026: 10.000,00 −
     18.088,62 = −R$ 8.088,62 (antes aparecia −2.741,40 porque somava 5.347,22).
   Quem soma é resumoPeriodo(), em `@/lib/ajustes`; esta tela só exibe.

   RÓTULO DO CRITÉRIO: aqui é o mês INTEIRO (pagos + previstos) e a tela diz
   isso, mostrando também o resultado "só pagos" para ninguém achar que um dos
   dois números está errado.

   TELA FLUTUANTE EMPILHADA (pedido repetido do dono): cada card deste painel
   abre a lista que forma o número, por cima da tela, com o detalhe do
   lançamento e a edição por cima disso — mesmo componente de Início e
   Lançamentos (PilhaLancamentos).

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
import { TabelaAnual, MatrizSkeleton } from '@/components/TabelaAnual'
import { PilhaLancamentos } from '@/components/PilhaLancamentos'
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

function SanfonaSkeleton() {
  return (
    <div className="space-y-2">
      {[0, 1, 2].map((i) => (
        <Skeleton key={i} className="h-12 w-full rounded-lg" />
      ))}
    </div>
  )
}

function Secao({
  titulo,
  grupos,
  tipo,
  vazio = 'Nenhum lançamento neste mês.',
  nota,
}: {
  titulo: string
  grupos: GrupoFonte[]
  tipo: 'receita' | 'despesa'
  vazio?: string
  nota?: string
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
            <ItemFonte key={`${tipo}-${g.id}`} grupo={g} tipo={tipo} />
          ))}
        </div>
      )}
    </section>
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

type Catalogo = {
  categorias: Categoria[]
  contas: Conta[]
  cartoes: Cartao[]
  lancamentos: Lancamento[]
}

const CATALOGO_VAZIO: Catalogo = { categorias: [], contas: [], cartoes: [], lancamentos: [] }

export default function DashboardFinanceiro() {
  const grid = useFinanceiroGrid()
  const { toast } = useToast()
  const [visao, setVisao] = useState<Visao>('mensal')
  /* Painel flutuante empilhado (pedido repetido do dono). */
  const [painel, setPainel] = useState<'renda' | 'devolucoes' | 'despesas' | null>(null)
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
  /* Resultado = renda − despesas. Devoluções NÃO somam (regra do dono). */
  const resultado = anual ? grid.anual.saldo : grid.resultadoMes

  const doMes = catalogo.lancamentos.filter((l) => l.data.slice(0, 7) === grid.mes)
  const listaRenda = doMes.filter((l) => l.tipo === 'receita' && !ehCreditoDeFatura(l))
  const listaDevolucoes = doMes.filter((l) => ehCreditoDeFatura(l))
  const listaDespesas = doMes.filter((l) => l.tipo === 'despesa')

  const cartoesResumo = (
    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
      <Kpi titulo="Renda" valor={moeda(renda)} destaque="verde" />
      <Kpi
        titulo="Devoluções e estornos"
        valor={moeda(devolucoes)}
        destaque="neutro"
        sub="fora do resultado"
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
        sub={anual ? 'renda − despesas' : grid.criterio}
      />
    </div>
  )

  /* Mesmos quatro números, clicáveis (pedido repetido do dono: todo número e
     todo gráfico abre a tela flutuante empilhada). */
  const cartoesResumoAbertos = (
    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
      <KpiAberto
        titulo="Renda"
        valor={moeda(renda)}
        destaque="verde"
        rotuloAbrir="Ver os lançamentos da renda do mês"
        onClick={() => setPainel('renda')}
      />
      <KpiAberto
        titulo="Devoluções e estornos"
        valor={moeda(devolucoes)}
        destaque="neutro"
        sub="fora do resultado"
        rotuloAbrir="Ver os estornos e descontos de fatura do mês"
        onClick={() => setPainel('devolucoes')}
      />
      <KpiAberto
        titulo="Despesas"
        valor={moeda(despesas)}
        destaque="vermelho"
        sub="pagos + previstos do mês"
        rotuloAbrir="Ver os lançamentos de despesa do mês"
        onClick={() => setPainel('despesas')}
      />
      <KpiAberto
        titulo="Resultado"
        valor={moeda(resultado)}
        destaque={resultado >= 0 ? 'verde' : 'vermelho'}
        sub={grid.criterio}
        rotuloAbrir="Ver as despesas que formam o resultado"
        onClick={() => setPainel('despesas')}
      />
    </div>
  )

  /* Rótulo do critério: este painel conta o mês inteiro e o diz; o número
     "só pagos" fica à vista para o outro número não parecer errado. */
  const faixaCriterio = anual ? null : (
    <p className="rounded-lg border border-sky-100 bg-sky-50 px-3 py-2 text-xs text-sky-900">
      Este painel conta <strong>todos os lançamentos do mês</strong> (pagos e previstos). Só os
      pagos, o resultado seria <strong>{moeda(grid.resultadoPago)}</strong> — é o número que a tela
      de Lançamentos mostra.
      {grid.devolucoes > 0 && (
        <>
          {' '}
          As devoluções e estornos (<strong>{moeda(grid.devolucoes)}</strong>) ficam fora do
          resultado: abatem a fatura do cartão, não são receita.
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
                {cartoesResumo}
              </div>
            )}

            {carregandoAnual ? (
              <MatrizSkeleton />
            ) : (
              <TabelaAnual ano={grid.ano} anual={grid.anual} />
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
              {cartoesResumoAbertos}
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
                />
                <Secao
                  titulo="Devoluções e estornos por cartão"
                  grupos={grid.fontesDevolucoes}
                  tipo="receita"
                  vazio="Nenhum crédito de fatura neste mês."
                  nota="Crédito de fatura (estorno, desconto, cancelamento). Não é receita e não entra no resultado: abate a fatura do cartão."
                />
                <Secao titulo="Despesas por fonte" grupos={grid.fontesDespesas} tipo="despesa" />
              </div>
            )}
          </div>
        </>
      )}

      {/* Painel flutuante empilhado sobre o próprio painel. */}
      <PilhaLancamentos
        aberta={painel !== null}
        titulo={
          painel === 'renda'
            ? 'Renda do mês'
            : painel === 'devolucoes'
              ? 'Devoluções e estornos do mês'
              : 'Despesas do mês'
        }
        subtitulo={
          painel === 'devolucoes'
            ? `${rotuloMes(grid.mes)} · fora do resultado`
            : rotuloMes(grid.mes)
        }
        lista={
          painel === 'renda'
            ? listaRenda
            : painel === 'devolucoes'
              ? listaDevolucoes
              : listaDespesas
        }
        total={painel === 'renda' ? renda : painel === 'devolucoes' ? devolucoes : despesas}
        categorias={catalogo.categorias}
        contas={catalogo.contas}
        cartoes={catalogo.cartoes}
        lancamentos={catalogo.lancamentos}
        onSalvo={grid.tentarNovamente}
        onFechar={() => setPainel(null)}
      />
    </div>
  )
}
