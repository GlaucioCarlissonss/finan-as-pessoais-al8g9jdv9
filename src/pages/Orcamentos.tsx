/* Orçamentos: limite mensal por categoria, planejado vs realizado com
   barra de progresso verde/amarela/vermelha e valor excedente.
 *
 * PILHA DE PAINÉIS (ordem do dono, 09/12/2026): nesta tela todo card e todo
 * número abrem o detalhamento, e o motor é o mesmo das outras telas — nada de
 * pilha própria.
 *   · o card do TOTAL abre a composição (PilhaInfo): uma linha por categoria com
 *     planejado e realizado, e cada linha abre a lista das despesas dela (nível 2);
 *   · o card de CADA orçamento abre a FICHA do orçamento (CamadaDetalhe, nível 1):
 *     limite, realizado, quanto sobra ou quanto passou;
 *   · na ficha, o REALIZADO abre a lista das despesas da categoria no mês
 *     (PilhaLancamentos no nível 2), de onde se chega ao detalhe e à edição.
 * Fechar volta um nível por vez, com o mês escolhido e a rolagem intactos.
 */
import { useMemo, useState } from 'react'
import type { FormEvent } from 'react'
import { type DadosApp } from '@/hooks/useDados'
import { criar, atualizar, remover, type Lancamento, type Orcamento } from '@/lib/dados'
import { moeda, deslocarMes, rotuloMes } from '@/lib/format'
import { Camada } from '@/components/Camada'
import { CamadaDetalhe, type Campo } from '@/components/CamadaDetalhe'
import { PilhaInfo, type ItemInfo } from '@/components/PilhaInfo'
import { PilhaLancamentos } from '@/components/PilhaLancamentos'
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
import { Button } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Progress } from '@/components/ui/progress'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { ChevronLeft, ChevronRight, Loader2, Pencil, PiggyBank, Plus, Trash2 } from 'lucide-react'
import { cn } from '@/lib/utils'

type Props = { dados: DadosApp; mes: string; onMes: (m: string) => void }

type Linha = {
  orc: Orcamento
  realizado: number
  pct: number
  nivel: 'ok' | 'atencao' | 'excedido'
  lancamentos: Lancamento[]
}

export default function Orcamentos({ dados, mes, onMes }: Props) {
  const { orcamentos, categorias, lancamentos, recarregar } = dados
  const [aberto, setAberto] = useState(false)
  const [editando, setEditando] = useState<Orcamento | null>(null)
  const [categoria, setCategoria] = useState('')
  const [valor, setValor] = useState('')
  const [erro, setErro] = useState('')
  const [salvando, setSalvando] = useState(false)
  const [excluir, setExcluir] = useState<Orcamento | null>(null)
  /* Pilha: total da tela (nível 1), ficha de um orçamento (nível 1) e, dentro
     da ficha, a lista do realizado (nível 2) e a nota do limite (nível 2). */
  const [verTotal, setVerTotal] = useState(false)
  const [ficha, setFicha] = useState<Orcamento | null>(null)
  const [verRealizado, setVerRealizado] = useState(false)
  const [verLimite, setVerLimite] = useState(false)

  const linhas = useMemo<Linha[]>(() => {
    /* Os lançamentos de cada categoria no mês ficam guardados junto da linha:
       é isso que permite o realizado abrir a lista fechando com o card, sem
       recalcular no clique (o dono já reclamou de rodapé que não fecha). */
    const despesasDoMes = new Map<string, { total: number; lista: Lancamento[] }>()
    for (const l of lancamentos) {
      if (l.tipo !== 'despesa' || l.data.slice(0, 7) !== mes) continue
      const id = l.categoria_id || 'sem'
      const atual = despesasDoMes.get(id) || { total: 0, lista: [] }
      atual.total += l.valor
      atual.lista.push(l)
      despesasDoMes.set(id, atual)
    }
    return orcamentos
      .filter((o) => o.mes === mes)
      .map((o) => {
        const dado = despesasDoMes.get(o.categoria_id) || { total: 0, lista: [] }
        const realizado = dado.total
        const pct = o.valor_limite > 0 ? (realizado / o.valor_limite) * 100 : 0
        return {
          orc: o,
          realizado,
          pct,
          nivel: (pct >= 100 ? 'excedido' : pct >= 80 ? 'atencao' : 'ok') as Linha['nivel'],
          lancamentos: dado.lista,
        }
      })
      .sort((a, b) => b.pct - a.pct)
  }, [orcamentos, lancamentos, mes])

  function abrirNova() {
    setEditando(null)
    setCategoria('')
    setValor('')
    setErro('')
    setAberto(true)
  }

  function abrirEdicao(o: Orcamento) {
    setEditando(o)
    setCategoria(o.categoria_id)
    setValor(String(o.valor_limite))
    setErro('')
    setAberto(true)
  }

  async function salvar(ev: FormEvent) {
    ev.preventDefault()
    if (salvando) return
    const v = Number(valor.replace(',', '.'))
    if (!categoria) {
      setErro('Escolha uma categoria.')
      return
    }
    if (!valor.trim() || !Number.isFinite(v) || v <= 0) {
      setErro('Informe um limite maior que zero.')
      return
    }
    const duplicado = orcamentos.some(
      (o) => o.mes === mes && o.categoria_id === categoria && o.id !== editando?.id,
    )
    if (duplicado) {
      setErro('Já existe um orçamento para essa categoria neste mês.')
      return
    }
    setSalvando(true)
    try {
      const payload = { mes, categoria_id: categoria, valor_limite: v }
      if (editando) await atualizar('orcamentos', editando.id, payload)
      else await criar('orcamentos', payload)
      setAberto(false)
      await recarregar()
    } catch {
      setErro('Não foi possível salvar. Tente novamente.')
    } finally {
      setSalvando(false)
    }
  }

  async function confirmarExcluir() {
    if (!excluir) return
    try {
      await remover('orcamentos', excluir.id)
      setExcluir(null)
      setFicha(null)
      await recarregar()
    } catch {
      setExcluir(null)
    }
  }

  const totalPlanejado = linhas.reduce((s, l) => s + l.orc.valor_limite, 0)
  const totalRealizado = linhas.reduce((s, l) => s + l.realizado, 0)

  /* ---- nível 1 do total: composição por categoria ---- */
  const itensDoTotal = useMemo<ItemInfo[]>(
    () => [
      ...linhas.map(({ orc, realizado, lancamentos: ls }) => {
        const cat = categorias.find((c) => c.id === orc.categoria_id)
        return {
          rotulo: `${cat?.icone || '❓'} ${cat?.nome || 'Categoria removida'}`,
          valor: `${moeda(realizado)} de ${moeda(orc.valor_limite)}`,
          nota:
            realizado > orc.valor_limite
              ? `passou ${moeda(realizado - orc.valor_limite)} do limite`
              : `${moeda(orc.valor_limite - realizado)} ainda disponível`,
          cor: realizado > orc.valor_limite ? ('despesa' as const) : ('neutro' as const),
          lista: ls,
          total: realizado,
          modo: 'sem' as const,
          rotuloAbrir: `Ver os lançamentos de ${cat?.nome || 'categoria'} no mês`,
        }
      }),
      {
        rotulo: 'Total planejado',
        valor: moeda(totalPlanejado),
        nota: `${linhas.length} categoria(s) com orçamento neste mês`,
      },
      {
        rotulo: 'Total realizado',
        valor: moeda(totalRealizado),
        nota: `${Math.round(totalPlanejado > 0 ? (totalRealizado / totalPlanejado) * 100 : 0)}% do planejado`,
        cor: totalRealizado > totalPlanejado ? ('despesa' as const) : ('receita' as const),
      },
    ],
    [linhas, categorias, totalPlanejado, totalRealizado],
  )

  const linhaDaFicha = linhas.find((l) => l.orc.id === ficha?.id)
  const catDaFicha = ficha ? categorias.find((c) => c.id === ficha.categoria_id) : undefined

  /* ---- nível 1 de um orçamento: a ficha ---- */
  const camposDaFicha = useMemo<Campo[]>(() => {
    if (!ficha || !linhaDaFicha) return []
    const sobra = ficha.valor_limite - linhaDaFicha.realizado
    return [
      {
        rotulo: 'Categoria',
        valor: (
          <span className="inline-flex items-center gap-1">
            <span aria-hidden="true">{catDaFicha?.icone || '❓'}</span>
            {catDaFicha?.nome || 'Categoria removida'}
          </span>
        ),
      },
      { rotulo: 'Mês', valor: rotuloMes(ficha.mes) },
      {
        rotulo: 'Limite planejado',
        valor: <span className="font-semibold tabular-nums">{moeda(ficha.valor_limite)}</span>,
        onClick: () => setVerLimite(true),
        rotuloAbrir: 'Ver o que é o limite planejado',
      },
      {
        rotulo: 'Realizado no mês',
        valor: (
          <span
            className={cn(
              'font-semibold tabular-nums',
              sobra < 0 ? 'text-rose-600' : 'text-slate-800',
            )}
          >
            {moeda(linhaDaFicha.realizado)}
          </span>
        ),
        onClick: linhaDaFicha.lancamentos.length > 0 ? () => setVerRealizado(true) : undefined,
        rotuloAbrir: 'Ver os lançamentos que formam o realizado',
      },
      {
        rotulo: sobra < 0 ? 'Passou do limite' : 'Ainda disponível',
        valor: (
          <span
            className={cn(
              'font-semibold tabular-nums',
              sobra < 0 ? 'text-rose-600' : 'text-emerald-600',
            )}
          >
            {moeda(Math.abs(sobra))}
          </span>
        ),
      },
      { rotulo: 'Uso do limite', valor: `${Math.round(linhaDaFicha.pct)}%` },
      {
        rotulo: 'Lançamentos considerados',
        valor: `${linhaDaFicha.lancamentos.length} despesa(s) da categoria em ${rotuloMes(ficha.mes)}`,
      },
      {
        rotulo: 'Editar',
        valor: 'Alterar o limite mensal',
        onClick: () => abrirEdicao(ficha),
        rotuloAbrir: `Editar o orçamento de ${catDaFicha?.nome || 'categoria'}`,
      },
      {
        rotulo: 'Excluir',
        valor: 'Deixar de acompanhar este limite',
        onClick: () => setExcluir(ficha),
        rotuloAbrir: `Excluir o orçamento de ${catDaFicha?.nome || 'categoria'}`,
      },
    ]
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ficha, linhaDaFicha, catDaFicha])

  return (
    <div className="space-y-4 p-4">
      <div className="flex items-center justify-between gap-2">
        <h1 className="text-xl font-bold text-slate-900">Orçamentos</h1>
        <Button onClick={abrirNova} className="bg-emerald-500 hover:bg-emerald-600">
          <Plus aria-hidden="true" /> Novo orçamento
        </Button>
      </div>

      <div className="flex items-center justify-center gap-1">
        <Button
          variant="ghost"
          size="icon"
          aria-label="Mês anterior"
          onClick={() => onMes(deslocarMes(mes, -1))}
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
          onClick={() => onMes(deslocarMes(mes, 1))}
        >
          <ChevronRight aria-hidden="true" />
        </Button>
      </div>

      {linhas.length > 0 && (
        <Card>
          <CardContent className="pt-4">
            <button
              type="button"
              onClick={() => setVerTotal(true)}
              aria-label={`Ver a composição do orçamento de ${rotuloMes(mes)}`}
              aria-haspopup="dialog"
              className="w-full rounded-lg text-left hover:bg-slate-50/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              <div className="flex items-center justify-between gap-3 text-sm">
                <span className="min-w-0 text-slate-500">
                  Planejado:{' '}
                  <strong className="whitespace-nowrap text-slate-900">
                    {moeda(totalPlanejado)}
                  </strong>
                </span>
                <span className="min-w-0 text-right text-slate-500">
                  Realizado:{' '}
                  <strong
                    className={cn(
                      'whitespace-nowrap',
                      totalRealizado > totalPlanejado ? 'text-rose-600' : 'text-emerald-600',
                    )}
                  >
                    {moeda(totalRealizado)}
                  </strong>
                </span>
              </div>
              <Progress
                aria-label="Progresso total do orçamento"
                className="mt-2 h-2"
                value={
                  totalPlanejado > 0 ? Math.min((totalRealizado / totalPlanejado) * 100, 100) : 0
                }
              />
              <p className="mt-1 text-xs text-slate-400">
                {linhas.length} categoria(s) com orçamento · toque para ver a composição
              </p>
            </button>
          </CardContent>
        </Card>
      )}

      {linhas.length === 0 ? (
        <Card>
          <CardContent className="py-10 text-center">
            <PiggyBank aria-hidden="true" className="mx-auto size-10 text-slate-300" />
            <p className="mt-2 text-sm text-slate-500">
              Nenhum orçamento em {rotuloMes(mes).toLowerCase()}.
            </p>
            <Button onClick={abrirNova} variant="outline" className="mt-4">
              Definir primeiro orçamento
            </Button>
          </CardContent>
        </Card>
      ) : (
        <ul role="list" className="space-y-3">
          {linhas.map(({ orc, realizado, pct, nivel, lancamentos: ls }) => {
            const cat = categorias.find((c) => c.id === orc.categoria_id)
            const excedente = realizado - orc.valor_limite
            return (
              <li key={orc.id}>
                <Card>
                  <CardContent className="pt-4">
                    <div className="flex items-center gap-2">
                      {/* O card inteiro abre a ficha do orçamento; os botões de
                          ação ficam fora do botão. */}
                      <button
                        type="button"
                        onClick={() => setFicha(orc)}
                        aria-label={`Ver detalhes do orçamento de ${cat?.nome || 'categoria'}`}
                        aria-haspopup="dialog"
                        className="flex min-w-0 flex-1 items-center gap-2 rounded-lg text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                      >
                        <span
                          aria-hidden="true"
                          className="flex size-9 shrink-0 items-center justify-center rounded-full text-base"
                          style={{ backgroundColor: (cat?.cor || '#94a3b8') + '22' }}
                        >
                          {cat?.icone || '❓'}
                        </span>
                        <div className="min-w-0 flex-1">
                          <p className="truncate text-sm font-semibold text-slate-900">
                            {cat?.nome || 'Categoria removida'}
                          </p>
                          <p className="truncate text-xs text-slate-500">
                            {moeda(realizado)} de {moeda(orc.valor_limite)}
                            {nivel === 'excedido' && (
                              <span className="font-semibold text-rose-600">
                                {' '}
                                · excedido em {moeda(excedente)}
                              </span>
                            )}
                          </p>
                        </div>
                        <ChevronRight
                          aria-hidden="true"
                          className="size-4 shrink-0 text-slate-300"
                        />
                      </button>
                      <div className="flex shrink-0 gap-0.5">
                        <Button
                          variant="ghost"
                          size="icon"
                          className="size-8"
                          aria-label={`Editar orçamento de ${cat?.nome || 'categoria'}`}
                          onClick={() => abrirEdicao(orc)}
                        >
                          <Pencil aria-hidden="true" className="size-4 text-slate-400" />
                        </Button>
                        <Button
                          variant="ghost"
                          size="icon"
                          className="size-8"
                          aria-label={`Excluir orçamento de ${cat?.nome || 'categoria'}`}
                          onClick={() => setExcluir(orc)}
                        >
                          <Trash2 aria-hidden="true" className="size-4 text-slate-400" />
                        </Button>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => setFicha(orc)}
                      aria-label={`Ver o detalhamento do orçamento de ${cat?.nome || 'categoria'}`}
                      aria-haspopup="dialog"
                      className="mt-1 block w-full rounded focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                    >
                      <Progress
                        aria-label={`Orçamento ${cat?.nome || ''}: ${Math.round(pct)}% utilizado`}
                        value={Math.min(pct, 100)}
                        className={cn(
                          'mt-1 h-2.5',
                          nivel === 'excedido' && '[&>div]:bg-rose-500',
                          nivel === 'atencao' && '[&>div]:bg-amber-400',
                          nivel === 'ok' && '[&>div]:bg-emerald-500',
                        )}
                      />
                      <p
                        className={cn(
                          'mt-1 text-left text-xs font-medium',
                          nivel === 'excedido'
                            ? 'text-rose-600'
                            : nivel === 'atencao'
                              ? 'text-amber-600'
                              : 'text-emerald-600',
                        )}
                      >
                        {Math.round(pct)}% do limite utilizado
                        {nivel === 'excedido' && ' — passou do planejado!'}
                        {nivel === 'atencao' && ' — cuidado, está chegando perto do limite'}
                      </p>
                    </button>
                  </CardContent>
                </Card>
              </li>
            )
          })}
        </ul>
      )}

      {/* Nível 1 do total: composição por categoria (e a lista de cada uma). */}
      <PilhaInfo
        aberta={verTotal}
        titulo={`Orçamento de ${rotuloMes(mes)}`}
        subtitulo={`Planejado ${moeda(totalPlanejado)} · realizado ${moeda(totalRealizado)}`}
        itens={itensDoTotal}
        rodape="Cada categoria abre a lista das despesas dela no mês; dentro da lista, o lançamento abre o detalhe e a edição."
        categorias={categorias}
        contas={dados.contas}
        cartoes={dados.cartoes}
        lancamentos={lancamentos}
        onSalvo={recarregar}
        onFechar={() => setVerTotal(false)}
      />

      {/* Nível 1 de um orçamento: a ficha. */}
      <CamadaDetalhe
        aberta={Boolean(ficha) && Boolean(linhaDaFicha)}
        titulo={catDaFicha?.nome || 'Orçamento'}
        subtitulo={ficha ? `Orçamento de ${rotuloMes(ficha.mes)}` : ''}
        destaque={
          ficha &&
          linhaDaFicha && (
            <div>
              <p className="text-xs text-slate-500">
                Realizado de {moeda(ficha.valor_limite)} de limite
              </p>
              <p
                className={cn(
                  'text-2xl font-bold tabular-nums',
                  linhaDaFicha.realizado > ficha.valor_limite ? 'text-rose-600' : 'text-slate-900',
                )}
              >
                {moeda(linhaDaFicha.realizado)}
              </p>
              <p className="text-xs text-slate-500">
                {Math.round(linhaDaFicha.pct)}% do limite · {linhaDaFicha.lancamentos.length}{' '}
                lançamento(s)
              </p>
            </div>
          )
        }
        campos={camposDaFicha}
        nota="O realizado conta as despesas da categoria com competência neste mês, pagas e previstas."
        onFechar={() => setFicha(null)}
      />

      {/* Nível 2a: a lista que forma o realizado da categoria no mês. */}
      <PilhaLancamentos
        aberta={verRealizado}
        profundidadeBase={2}
        titulo={`Despesas de ${catDaFicha?.nome || ''}`}
        subtitulo={`${linhaDaFicha?.lancamentos.length || 0} lançamento(s) · ${rotuloMes(mes)}`}
        lista={linhaDaFicha?.lancamentos || []}
        total={linhaDaFicha?.realizado || 0}
        modo="sem"
        categorias={categorias}
        contas={dados.contas}
        cartoes={dados.cartoes}
        lancamentos={lancamentos}
        podeEditar
        onSalvo={recarregar}
        onFechar={() => setVerRealizado(false)}
      />

      {/* Nível 2b: o limite planejado é um número só, definido pelo usuário. */}
      {verLimite && (
        <Camada
          profundidade={2}
          titulo="Limite planejado"
          subtitulo={ficha ? `${catDaFicha?.nome || ''} · ${rotuloMes(ficha.mes)}` : ''}
          rotuloVoltar="Voltar para o orçamento"
          onFechar={() => setVerLimite(false)}
          className="sm:max-w-md"
        >
          <div className="space-y-3">
            <div className="flex items-center justify-between text-sm">
              <span className="text-slate-500">Limite definido por você</span>
              <span className="text-base font-bold tabular-nums text-slate-900">
                {moeda(ficha?.valor_limite || 0)}
              </span>
            </div>
            <div className="flex items-center justify-between text-sm">
              <span className="text-slate-500">Já realizado no mês</span>
              <span className="font-semibold tabular-nums text-slate-800">
                {moeda(linhaDaFicha?.realizado || 0)}
              </span>
            </div>
            <p className="text-xs text-slate-500">
              Um orçamento é um número único, definido por você — não é soma de lançamentos. O que
              se compara com ele é o realizado, que conta as despesas da categoria com competência
              no mês, pagas e previstas.
            </p>
          </div>
        </Camada>
      )}

      <Dialog open={aberto} onOpenChange={setAberto}>
        <DialogContent className="sm:max-w-sm">
          <DialogHeader>
            <DialogTitle>{editando ? 'Editar orçamento' : 'Novo orçamento'}</DialogTitle>
            <DialogDescription>
              Limite mensal de gastos para uma categoria em {rotuloMes(mes).toLowerCase()}.
            </DialogDescription>
          </DialogHeader>
          <form noValidate onSubmit={salvar} className="space-y-4">
            <div className="space-y-1.5">
              <Label htmlFor="orc-cat">Categoria de despesa</Label>
              <Select value={categoria} onValueChange={setCategoria}>
                <SelectTrigger id="orc-cat">
                  <SelectValue placeholder="Escolha…" />
                </SelectTrigger>
                <SelectContent>
                  {categorias
                    .filter((c) => c.tipo === 'despesa')
                    .map((c) => (
                      <SelectItem key={c.id} value={c.id}>
                        {c.icone} {c.nome}
                      </SelectItem>
                    ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="orc-valor">Limite mensal (R$)</Label>
              <Input
                id="orc-valor"
                inputMode="decimal"
                value={valor}
                onChange={(e) => setValor(e.target.value.replace(/[^\d.,]/g, ''))}
                placeholder="0,00"
                aria-invalid={Boolean(erro && !categoria)}
                required
              />
            </div>
            {erro && <p className="text-xs font-medium text-red-600">{erro}</p>}
            <DialogFooter className="gap-2">
              <Button type="button" variant="outline" onClick={() => setAberto(false)}>
                Cancelar
              </Button>
              <Button type="submit" aria-disabled={salvando}>
                {salvando && <Loader2 aria-hidden="true" className="animate-spin" />}
                {salvando ? 'Salvando…' : 'Salvar'}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      <AlertDialog open={Boolean(excluir)} onOpenChange={(v) => !v && setExcluir(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Excluir orçamento?</AlertDialogTitle>
            <AlertDialogDescription>
              O limite dessa categoria neste mês deixará de ser acompanhado.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancelar</AlertDialogCancel>
            <AlertDialogAction className="bg-rose-600 hover:bg-rose-700" onClick={confirmarExcluir}>
              Excluir
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  )
}
