/* Página Recorrentes: modelos de lançamentos automáticos do usuário.
   A geração dos lançamentos é feita pelo cron diário do backend (03:17 UTC,
   com catch-up); aqui só se gerenciam os modelos.
 *
 * PILHA DE PAINÉIS (ordem do dono, 09/12/2026): o card de cada modelo abre a
 * FICHA na pilha única — valor, tipo, frequência, conta, categoria, início,
 * próxima geração e situação. De dentro da ficha: "Lançamentos gerados" abre a
 * lista dos lançamentos que o modelo criou (PilhaLancamentos, com detalhe e
 * edição), e "Editar", "Pausar/Ativar" e "Excluir" fazem o que os botões do card
 * já faziam. Fechar volta um nível por vez, com a lista e a rolagem intactas.
 */
import { useMemo, useState } from 'react'
import {
  useRecorrentes,
  removerRecorrente,
  atualizarRecorrente,
  mesDaData,
  type Recorrente,
} from '@/lib/recorrentes'
import type { Cartao, Categoria, Conta, Lancamento } from '@/lib/dados'
import { moeda, rotuloData, MESES_ABREV } from '@/lib/format'
import { useToast } from '@/hooks/use-toast'
import { SpinnerCentral } from '@/components/SpinnerCentral'
import { ModalRecorrente } from '@/components/ModalRecorrente'
import { CamadaDetalhe, type Campo } from '@/components/CamadaDetalhe'
import { PilhaLancamentos } from '@/components/PilhaLancamentos'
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
import {
  CalendarClock,
  ChevronRight,
  Pause,
  Pencil,
  Play,
  Plus,
  Repeat,
  Trash2,
  Loader2,
} from 'lucide-react'
import { cn } from '@/lib/utils'

/** 'mar/2027' de um mês 'AAAA-MM' (cai para a data_inicial quando o mês vem vazio). */
function rotuloMesLongo(mes: string, dataInicial: string): string {
  const m = (mes || dataInicial || '').slice(0, 7)
  const [ano, mm] = m.split('-').map(Number)
  if (!ano || !mm) return '—'
  return `${MESES_ABREV[mm - 1]}/${ano}`
}

const ROTULO_FREQ: Record<Recorrente['frequencia'], string> = {
  semanal: 'Semanal',
  mensal: 'Mensal',
  anual: 'Anual',
}

type Props = {
  categorias: Categoria[]
  contas: Conta[]
  cartoes?: Cartao[]
  lancamentos?: Lancamento[]
  onSalvo?: () => void
}

export default function Recorrentes({
  categorias,
  contas,
  cartoes = [],
  lancamentos = [],
  onSalvo,
}: Props) {
  const { recorrentes, estado, recarregar } = useRecorrentes()
  const { toast } = useToast()
  const [modalAberto, setModalAberto] = useState(false)
  const [editando, setEditando] = useState<Recorrente | null>(null)
  const [excluindo, setExcluindo] = useState<Recorrente | null>(null)
  const [alterandoId, setAlterandoId] = useState<string | null>(null)
  // overrides otimistas do campo "ativo", aplicados sobre a lista vinda do hook
  const [ativosOverride, setAtivosOverride] = useState<Record<string, boolean>>({})
  /* Pilha: ficha do modelo (nível 1) e lançamentos gerados por ele (nível 2). */
  const [ficha, setFicha] = useState<Recorrente | null>(null)
  const [verGerados, setVerGerados] = useState(false)

  const lista = useMemo(
    () => recorrentes.map((r) => ({ ...r, ativo: ativosOverride[r.id] ?? r.ativo })),
    [recorrentes, ativosOverride],
  )
  const ativos = useMemo(() => lista.filter((r) => r.ativo).length, [lista])

  const nomeConta = (id: string) => contas.find((c) => c.id === id)?.nome || '—'
  const nomeCategoria = (r: Recorrente) =>
    r.expand?.categoria_id?.nome || categorias.find((c) => c.id === r.categoria_id)?.nome || '—'

  const fichaAtual = ficha ? lista.find((r) => r.id === ficha.id) || ficha : null
  const gerados = useMemo(
    () => (fichaAtual ? lancamentos.filter((l) => l.recorrente_id === fichaAtual.id) : []),
    [fichaAtual, lancamentos],
  )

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
      setFicha(null)
      toast({ title: 'Recorrente excluído.' })
      await recarregar()
    } catch {
      toast({ variant: 'destructive', title: 'Não foi possível excluir o recorrente.' })
    }
  }

  const camposDaFicha = useMemo<Campo[]>(() => {
    const r = fichaAtual
    if (!r) return []
    return [
      {
        rotulo: 'Valor',
        valor: (
          <span
            className={cn(
              'font-semibold tabular-nums',
              r.tipo === 'receita' ? 'text-emerald-600' : 'text-rose-600',
            )}
          >
            {r.tipo === 'receita' ? '+' : '−'} {moeda(r.valor)}
          </span>
        ),
      },
      {
        rotulo: 'Tipo',
        valor: (
          <span
            className={cn(
              'rounded-full px-2 py-0.5 text-xs font-semibold',
              r.tipo === 'receita'
                ? 'bg-emerald-100 text-emerald-700'
                : 'bg-rose-100 text-rose-700',
            )}
          >
            {r.tipo === 'receita' ? 'Receita' : 'Despesa'}
          </span>
        ),
      },
      { rotulo: 'Frequência', valor: ROTULO_FREQ[r.frequencia] || r.frequencia },
      { rotulo: 'Conta', valor: nomeConta(r.conta_id) },
      { rotulo: 'Categoria', valor: nomeCategoria(r) },
      {
        rotulo: 'Início',
        valor: rotuloMesLongo(r.mes_inicio || mesDaData(r.data_inicial), r.data_inicial),
      },
      { rotulo: 'Fim', valor: r.mes_fim ? rotuloMesLongo(r.mes_fim, r.data_inicial) : 'Nunca' },
      {
        rotulo: 'Próxima geração',
        valor: r.ativo
          ? r.proxima_geracao
            ? rotuloData(r.proxima_geracao)
            : 'Sem próxima geração — a janela de meses terminou'
          : 'Pausado — não gera',
      },
      {
        rotulo: 'Situação',
        valor: r.ativo ? 'Ativo' : 'Pausado',
      },
      {
        rotulo: 'Lançamentos gerados',
        valor: `${gerados.length} lançamento(s) vinculados a este modelo`,
        onClick: gerados.length > 0 ? () => setVerGerados(true) : undefined,
        rotuloAbrir: 'Ver os lançamentos gerados por este modelo',
      },
      {
        rotulo: 'Editar',
        valor: 'Valor, frequência, meses de início e fim, conta e categoria',
        onClick: () => {
          setEditando(r)
          setModalAberto(true)
        },
        rotuloAbrir: `Editar ${r.descricao}`,
      },
      {
        rotulo: r.ativo ? 'Pausar' : 'Ativar',
        valor: r.ativo
          ? 'Deixa de gerar lançamentos até ser reativado'
          : 'Volta a gerar os lançamentos na data certa',
        onClick: () => void alternarAtivo(r),
        rotuloAbrir: r.ativo ? `Pausar ${r.descricao}` : `Ativar ${r.descricao}`,
      },
      {
        rotulo: 'Excluir',
        valor: 'Os lançamentos já criados não são apagados',
        onClick: () => setExcluindo(r),
        rotuloAbrir: `Excluir ${r.descricao}`,
      },
    ]
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [fichaAtual, gerados, categorias, contas])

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
            <strong>Na hora em que você salva</strong> o modelo, o sistema já cria os lançamentos
            que venceram — não é preciso esperar nada. Depois, todo dia às{' '}
            <strong>03:17 (UTC)</strong>, a mesma rotina roda sozinha para os dias em que o app não
            for aberto. Sempre <strong>dentro dos meses de início e fim</strong> de cada modelo
            (inclusive nos dois; sem mês de fim, continua). Um modelo com início no futuro fica
            parado até lá. Cada lançamento aparece em{' '}
            <span className="font-bold text-slate-800">Lançamentos</span> e nos dashboards,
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
                      {/* O bloco de texto abre a ficha na pilha. */}
                      <button
                        type="button"
                        onClick={() => setFicha(r)}
                        aria-label={`Ver detalhes de ${r.descricao}`}
                        aria-haspopup="dialog"
                        className="flex min-w-0 flex-1 items-center gap-2 rounded-lg text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                      >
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
                            {nomeConta(r.conta_id)} · {nomeCategoria(r)} ·{' '}
                            {rotuloMesLongo(
                              r.mes_inicio || mesDaData(r.data_inicial),
                              r.data_inicial,
                            )}{' '}
                            → {r.mes_fim ? rotuloMesLongo(r.mes_fim, r.data_inicial) : 'nunca'} ·
                            dia {String(r.data_inicial).slice(8, 10)}
                          </p>
                        </div>
                        <ChevronRight
                          aria-hidden="true"
                          className="size-4 shrink-0 text-slate-300"
                        />
                      </button>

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

      {/* Nível 1: a ficha do modelo recorrente. */}
      <CamadaDetalhe
        aberta={Boolean(fichaAtual)}
        titulo={fichaAtual?.descricao || ''}
        subtitulo={`Recorrente ${fichaAtual ? (ROTULO_FREQ[fichaAtual.frequencia] || '').toLowerCase() : ''}`}
        destaque={
          fichaAtual && (
            <div>
              <p
                className={cn(
                  'text-2xl font-bold tabular-nums',
                  fichaAtual.tipo === 'receita' ? 'text-emerald-600' : 'text-rose-600',
                )}
              >
                {fichaAtual.tipo === 'receita' ? '+' : '−'} {moeda(fichaAtual.valor)}
              </p>
              <p className="text-xs text-slate-500">
                {ROTULO_FREQ[fichaAtual.frequencia] || fichaAtual.frequencia} ·{' '}
                {fichaAtual.ativo ? 'ativo' : 'pausado'}
              </p>
            </div>
          )
        }
        campos={camposDaFicha}
        nota="O modelo gera o lançamento na data certa; o valor e a categoria ficam como estão aqui até você editar."
        onFechar={() => setFicha(null)}
      />

      {/* Nível 2: os lançamentos que o modelo já gerou. */}
      <PilhaLancamentos
        aberta={verGerados}
        profundidadeBase={2}
        titulo={`Lançamentos de ${fichaAtual?.descricao || ''}`}
        subtitulo={`${gerados.length} lançamento(s) gerados por este modelo`}
        lista={gerados}
        total={gerados.reduce((s, l) => s + l.valor, 0)}
        modo="sem"
        categorias={categorias}
        contas={contas}
        cartoes={cartoes}
        lancamentos={lancamentos}
        onSalvo={onSalvo}
        onFechar={() => setVerGerados(false)}
      />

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
