/* Dashboard Financeiro: visão Mensal (cards + sanfonas por fonte) e visão Anual
   (matriz tipo planilha, uma coluna por mês), com realtime, filtros e os quatro estados.

   CORREÇÃO DE DINHEIRO (08/12/2026): os cards diziam "Total de Receitas" e
   somavam estorno/desconto de fatura junto com salário. Agora são Renda,
   Devoluções (crédito da fatura) e Despesas, com o Resultado
   renda − despesas + devoluções.

   RÓTULO DO CRITÉRIO (ordem do dono, 08/12/2026 — via DONA): Início,
   Lançamentos e este painel calculavam a mesma coisa com conjuntos diferentes e
   o mesmo rótulo. Quem soma é resumoPeriodo(), em `@/lib/ajustes`; aqui é o mês
   INTEIRO (pagos + previstos) e a tela diz isso, mostrando também o resultado
   "só pagos" para ninguém achar que um dos dois números está errado. */
import { useEffect, useState } from 'react'
import { useToast } from '@/hooks/use-toast'
import { useFinanceiroGrid } from '@/hooks/useFinanceiroGrid'
import type { GrupoFonte, Visao } from '@/types/financeiro'
import { moeda, rotuloMes } from '@/lib/format'
import { Kpi } from '@/components/pecas'
import { ItemFonte } from '@/components/ItemFonte'
import { TabelaAnual, MatrizSkeleton } from '@/components/TabelaAnual'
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
}: {
  titulo: string
  grupos: GrupoFonte[]
  tipo: 'receita' | 'despesa'
  vazio?: string
}) {
  return (
    <section aria-label={titulo}>
      <h2 className="mb-2 text-sm font-semibold text-slate-700">{titulo}</h2>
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

export default function DashboardFinanceiro() {
  const grid = useFinanceiroGrid()
  const { toast } = useToast()
  const [visao, setVisao] = useState<Visao>('mensal')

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
  const saldo = anual ? grid.anual.saldo : grid.saldo

  const cartoesResumo = (
    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
      <Kpi titulo="Renda" valor={moeda(renda)} destaque="verde" />
      <Kpi titulo="Devoluções e estornos" valor={moeda(devolucoes)} destaque="neutro" />
      <Kpi
        titulo="Despesas"
        valor={moeda(despesas)}
        destaque="vermelho"
        sub={anual ? 'lançamentos do ano' : 'pagos + previstos do mês'}
      />
      <Kpi
        titulo="Resultado"
        valor={moeda(saldo)}
        destaque={saldo >= 0 ? 'verde' : 'vermelho'}
        sub={anual ? 'renda − despesas + devoluções' : grid.criterio}
      />
    </div>
  )

  /* Rótulo do critério (ordem do dono): este painel conta o mês inteiro e o
     diz; o número "só pagos" fica à vista para o outro número não parecer
     errado. */
  const faixaCriterio = anual ? null : (
    <p className="rounded-lg border border-sky-100 bg-sky-50 px-3 py-2 text-xs text-sky-900">
      Este painel conta <strong>todos os lançamentos do mês</strong> (pagos e previstos). Só os
      pagos, o resultado seria <strong>{moeda(grid.resultadoPago)}</strong> — é o número que a tela
      de Lançamentos mostra.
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
            {/* Resumo do ano */}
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

            {/* Matriz anual */}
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
          {/* Resumo do mês */}
          {carregando ? (
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
              {[0, 1, 2, 3].map((i) => (
                <Skeleton key={i} className="h-[74px] rounded-lg" />
              ))}
            </div>
          ) : (
            <div className="motion-safe:animate-in motion-safe:fade-in-0 motion-safe:duration-500">
              {cartoesResumo}
            </div>
          )}

          {!carregando && faixaCriterio}

          {/* Grid de sanfonas */}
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
                  titulo="Devoluções e estornos por fonte"
                  grupos={grid.fontesDevolucoes}
                  tipo="receita"
                  vazio="Nenhum crédito de fatura neste mês."
                />
                <Secao titulo="Despesas por fonte" grupos={grid.fontesDespesas} tipo="despesa" />
              </div>
            )}
          </div>
        </>
      )}
    </div>
  )
}
