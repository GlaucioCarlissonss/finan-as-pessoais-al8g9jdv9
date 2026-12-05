/* Página Recorrentes: modelos de lançamentos automáticos do usuário.
   A geração dos lançamentos é feita pelo cron diário do backend (03:17 UTC,
   com catch-up); aqui só se gerenciam os modelos. */
import { useMemo, useState } from 'react'
import {
  useRecorrentes,
  removerRecorrente,
  atualizarRecorrente,
  type Recorrente,
} from '@/lib/recorrentes'
import type { Categoria, Conta } from '@/lib/dados'
import { moeda, rotuloData } from '@/lib/format'
import { useToast } from '@/hooks/use-toast'
import { SpinnerCentral } from '@/components/SpinnerCentral'
import { ModalRecorrente } from '@/components/ModalRecorrente'
import { Button } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'
import { Badge } from '@/components/ui/badge'
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog'
import { CalendarClock, Pause, Pencil, Play, Plus, Repeat, Trash2, Loader2 } from 'lucide-react'
import { cn } from '@/lib/utils'

const ROTULO_FREQ: Record<Recorrente['frequencia'], string> = {
  semanal: 'Semanal',
  mensal: 'Mensal',
  anual: 'Anual',
}

type Props = { categorias: Categoria[]; contas: Conta[] }

export default function Recorrentes({ categorias, contas }: Props) {
  const { recorrentes, estado, recarregar } = useRecorrentes()
  const { toast } = useToast()
  const [modalAberto, setModalAberto] = useState(false)
  const [editando, setEditando] = useState<Recorrente | null>(null)
  const [excluindo, setExcluindo] = useState<Recorrente | null>(null)
  const [alterandoId, setAlterandoId] = useState<string | null>(null)
  // overrides otimistas do campo "ativo", aplicados sobre a lista vinda do hook
  const [ativosOverride, setAtivosOverride] = useState<Record<string, boolean>>({})

  const lista = useMemo(
    () => recorrentes.map((r) => ({ ...r, ativo: ativosOverride[r.id] ?? r.ativo })),
    [recorrentes, ativosOverride],
  )
  const ativos = useMemo(() => lista.filter((r) => r.ativo).length, [lista])

  const nomeConta = (id: string) => contas.find((c) => c.id === id)?.nome || '—'
  const nomeCategoria = (r: Recorrente) =>
    r.expand?.categoria_id?.nome || categorias.find((c) => c.id === r.categoria_id)?.nome || '—'

  async function alternarAtivo(r: Recorrente) {
    if (alterandoId) return
    setAlterandoId(r.id)
    // otimista: vira na lista na hora; o realtime/recarregar confirma depois
    setAtivosOverride((p) => ({ ...p, [r.id]: !r.ativo }))
    try {
      await atualizarRecorrente(r.id, { ativo: !r.ativo })
      toast({ title: r.ativo ? 'Recorrente pausado.' : 'Recorrente ativado.' })
    } catch {
      setAtivosOverride((p) => ({ ...p, [r.id]: r.ativo }))
      toast({ variant: 'destructive', title: 'Não foi possível atualizar o recorrente.' })
    } finally {
      setAlterandoId(null)
    }
  }

  async function confirmarExclusao() {
    if (!excluindo) return
    const alvo = excluindo
    setExcluindo(null)
    try {
      await removerRecorrente(alvo.id)
      setAtivosOverride((p) => {
        const n = { ...p }
        delete n[alvo.id]
        return n
      })
      toast({ title: 'Recorrente excluído.' })
      await recarregar()
    } catch {
      toast({ variant: 'destructive', title: 'Não foi possível excluir o recorrente.' })
    }
  }

  if (estado === 'carregando') return <SpinnerCentral rotulo="Carregando recorrentes…" />

  return (
    <div className="space-y-4 p-4 md:p-6">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h1 className="text-2xl font-bold text-slate-900">Recorrentes</h1>
        <Button
          onClick={() => {
            setEditando(null)
            setModalAberto(true)
          }}
          className="min-h-11 bg-emerald-500 hover:bg-emerald-600"
        >
          <Plus aria-hidden="true" className="size-4" />
          Novo recorrente
        </Button>
      </div>

      <Card>
        <CardContent className="flex items-start gap-3 pt-6">
          <CalendarClock aria-hidden="true" className="mt-0.5 size-5 shrink-0 text-emerald-600" />
          <p className="text-sm text-slate-600">
            Todo dia às <strong>03:17 (UTC)</strong> o sistema gera automaticamente os lançamentos
            dos modelos ativos cuja data chegou (inclusive os que ficaram para trás). Cada
            lançamento gerado aparece normalmente em{' '}
            <span className="font-medium text-slate-800">Lançamentos</span> e nos dashboards,
            vinculado ao modelo pelo campo <code className="text-xs">recorrente_id</code>.
          </p>
        </CardContent>
      </Card>

      {estado === 'erro' ? (
        <Card>
          <CardContent className="flex flex-col items-center gap-2 py-10 text-center">
            <p className="text-sm font-medium text-slate-700">
              Não foi possível carregar os recorrentes.
            </p>
            <Button variant="outline" onClick={() => void recarregar()}>
              Tentar novamente
            </Button>
          </CardContent>
        </Card>
      ) : lista.length === 0 ? (
        <Card>
          <CardContent className="flex flex-col items-center gap-2 py-12 text-center">
            <Repeat aria-hidden="true" className="size-10 text-slate-300" />
            <p className="text-base font-semibold text-slate-700">Nenhum modelo recorrente</p>
            <p className="max-w-sm text-sm text-slate-500">
              Crie um modelo para contas fixas como aluguel, assinaturas ou salário, e o lançamento
              entra automaticamente na data certa.
            </p>
            <Button
              onClick={() => {
                setEditando(null)
                setModalAberto(true)
              }}
              className="mt-2 min-h-11 bg-emerald-500 hover:bg-emerald-600"
            >
              <Plus aria-hidden="true" className="size-4" />
              Criar o primeiro
            </Button>
          </CardContent>
        </Card>
      ) : (
        <>
          <p className="text-sm text-slate-500" aria-live="polite">
            {lista.length} modelo(s) · {ativos} ativo(s)
          </p>
          <ul role="list" className="space-y-2">
            {lista.map((r) => {
              const ocupado = alterandoId === r.id
              return (
                <li key={r.id}>
                  <Card
                    className={cn(
                      'py-3 transition-opacity',
                      !r.ativo && 'opacity-70',
                      ocupado && 'opacity-50',
                    )}
                  >
                    <CardContent className="flex flex-col gap-3 px-4 sm:flex-row sm:items-center">
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="truncate text-sm font-semibold text-slate-900">
                            {r.descricao}
                          </span>
                          <Badge
                            className={cn(
                              'shrink-0',
                              r.tipo === 'receita'
                                ? 'bg-emerald-100 text-emerald-700 hover:bg-emerald-100'
                                : 'bg-rose-100 text-rose-700 hover:bg-rose-100',
                            )}
                          >
                            {r.tipo === 'receita' ? 'Receita' : 'Despesa'}
                          </Badge>
                          {!r.ativo && (
                            <Badge className="shrink-0 bg-slate-200 text-slate-600 hover:bg-slate-200">
                              Pausado
                            </Badge>
                          )}
                        </div>
                        <p className="mt-1 truncate text-xs text-slate-500">
                          {ROTULO_FREQ[r.frequencia] || r.frequencia} · {moeda(r.valor)} ·{' '}
                          {nomeConta(r.conta_id)} · {nomeCategoria(r)} · início{' '}
                          {rotuloData(r.data_inicial)}
                        </p>
                      </div>

                      <div className="flex items-center justify-between gap-2 sm:justify-end">
                        <span className="flex items-center gap-1.5 text-xs text-slate-600">
                          <CalendarClock aria-hidden="true" className="size-3.5 text-slate-400" />
                          {r.ativo
                            ? r.proxima_geracao
                              ? `Próxima: ${rotuloData(r.proxima_geracao)}`
                              : 'Sem próxima geração'
                            : 'Pausado'}
                        </span>
                        <div className="flex items-center gap-1">
                          <Button
                            variant="ghost"
                            size="icon"
                            className="size-11 text-slate-500 hover:text-slate-800"
                            aria-label={`Editar ${r.descricao}`}
                            onClick={() => {
                              setEditando(r)
                              setModalAberto(true)
                            }}
                          >
                            <Pencil aria-hidden="true" className="size-4" />
                          </Button>
                          <Button
                            variant="ghost"
                            size="icon"
                            className="size-11 text-slate-500 hover:text-slate-800"
                            aria-label={r.ativo ? `Pausar ${r.descricao}` : `Ativar ${r.descricao}`}
                            disabled={Boolean(alterandoId)}
                            onClick={() => void alternarAtivo(r)}
                          >
                            {ocupado ? (
                              <Loader2 aria-hidden="true" className="size-4 animate-spin" />
                            ) : r.ativo ? (
                              <Pause aria-hidden="true" className="size-4" />
                            ) : (
                              <Play aria-hidden="true" className="size-4" />
                            )}
                          </Button>
                          <Button
                            variant="ghost"
                            size="icon"
                            className="size-11 text-rose-500 hover:text-rose-700"
                            aria-label={`Excluir ${r.descricao}`}
                            onClick={() => setExcluindo(r)}
                          >
                            <Trash2 aria-hidden="true" className="size-4" />
                          </Button>
                        </div>
                      </div>
                    </CardContent>
                  </Card>
                </li>
              )
            })}
          </ul>
        </>
      )}

      <ModalRecorrente
        aberto={modalAberto}
        onAberto={setModalAberto}
        categorias={categorias}
        contas={contas}
        original={editando}
        onSalvo={() => {
          toast({ title: 'Recorrente salvo!' })
          void recarregar()
        }}
      />

      <AlertDialog
        open={Boolean(excluindo)}
        onOpenChange={(v) => {
          if (!v) setExcluindo(null)
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Excluir recorrente?</AlertDialogTitle>
            <AlertDialogDescription>
              O modelo “{excluindo?.descricao}” deixará de gerar lançamentos. Os lançamentos já
              criados por ele não são apagados.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancelar</AlertDialogCancel>
            <AlertDialogAction
              onClick={() => void confirmarExclusao()}
              className="bg-rose-600 text-white hover:bg-rose-700"
            >
              Excluir
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  )
}
