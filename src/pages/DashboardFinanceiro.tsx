/* Dashboard Financeiro: resumo do mês em cards + grid de sanfonas por fonte
   (conta), com realtime, filtro de mês e os quatro estados. */
import { useEffect } from 'react'
import { useToast } from '@/hooks/use-toast'
import { useFinanceiroGrid } from '@/hooks/useFinanceiroGrid'
import type { GrupoFonte } from '@/types/financeiro'
import { moeda, rotuloMes } from '@/lib/format'
import { Kpi } from '@/components/pecas'
import { ItemFonte } from '@/components/ItemFonte'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { Skeleton } from '@/components/ui/skeleton'
import { cn } from '@/lib/utils'
import { AlertCircle, Inbox, RefreshCw } from 'lucide-react'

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
}: {
  titulo: string
  grupos: GrupoFonte[]
  tipo: 'receita' | 'despesa'
}) {
  return (
    <section aria-label={titulo}>
      <h2 className="mb-2 text-sm font-semibold text-slate-700">{titulo}</h2>
      {grupos.length === 0 ? (
        <p className="rounded-lg border border-dashed border-slate-200 bg-white px-3 py-4 text-center text-sm text-slate-500">
          Nenhum lançamento neste mês.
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

  const carregando = grid.estado === 'carregando'
  const vazio = grid.estado === 'vazio'

  return (
    <div className="space-y-4 p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h1 className="text-xl font-bold text-slate-900">Dashboard Financeiro</h1>
        <Select value={grid.mes} onValueChange={grid.setMes}>
          <SelectTrigger aria-label="Mês do grid financeiro" className="w-40">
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
      </div>

      {vazio ? (
        <Card className="flex flex-col items-center gap-2 px-6 py-12 text-center">
          <Inbox aria-hidden="true" className="size-10 text-slate-300" />
          <p className="text-base font-semibold text-slate-700">Nenhum lançamento encontrado</p>
          <p className="max-w-sm text-sm text-slate-500">
            Não há receitas ou despesas em {rotuloMes(grid.mes)}. Registre um lançamento nas telas
            existentes e ele aparece aqui automaticamente.
          </p>
        </Card>
      ) : (
        <>
          {/* Resumo do mês */}
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            {carregando ? (
              <>
                <Skeleton className="h-[74px] rounded-lg" />
                <Skeleton className="h-[74px] rounded-lg" />
                <Skeleton className="h-[74px] rounded-lg" />
              </>
            ) : (
              <div className="contents motion-safe:animate-in motion-safe:fade-in-0 motion-safe:duration-500">
                <Kpi titulo="Total de Receitas" valor={moeda(grid.receitas)} destaque="verde" />
                <Kpi titulo="Total de Despesas" valor={moeda(grid.despesas)} destaque="vermelho" />
                <Kpi
                  titulo="Saldo"
                  valor={moeda(grid.saldo)}
                  destaque={grid.saldo >= 0 ? 'verde' : 'vermelho'}
                  sub={grid.saldo >= 0 ? 'positivo no mês' : 'negativo no mês'}
                />
              </div>
            )}
          </div>

          {/* Grid de sanfonas */}
          <div className="space-y-6">
            {carregando ? (
              <>
                <SanfonaSkeleton />
                <SanfonaSkeleton />
              </>
            ) : (
              <div className="motion-safe:animate-in motion-safe:fade-in-0 motion-safe:duration-500 space-y-6">
                <Secao titulo="Receitas por fonte" grupos={grid.fontesReceitas} tipo="receita" />
                <Secao titulo="Despesas por fonte" grupos={grid.fontesDespesas} tipo="despesa" />
              </div>
            )}
          </div>
        </>
      )}
    </div>
  )
}
