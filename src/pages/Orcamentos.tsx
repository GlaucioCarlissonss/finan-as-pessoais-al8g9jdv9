/* Orçamentos: limite mensal por categoria, planejado vs realizado com
   barra de progresso verde/amarela/vermelha e valor excedente. */
import { useMemo, useState } from 'react'
import type { FormEvent } from 'react'
import { type DadosApp } from '@/hooks/useDados'
import { criar, atualizar, remover, type Lancamento, type Orcamento } from '@/lib/dados'
import { moeda, deslocarMes, rotuloMes } from '@/lib/format'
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

  const linhas = useMemo<Linha[]>(() => {
    const despesasDoMes = new Map<string, number>()
    for (const l of lancamentos) {
      if (l.tipo !== 'despesa' || l.data.slice(0, 7) !== mes) continue
      const id = l.categoria_id || 'sem'
      despesasDoMes.set(id, (despesasDoMes.get(id) || 0) + l.valor)
    }
    return orcamentos
      .filter((o) => o.mes === mes)
      .map((o) => {
        const realizado = despesasDoMes.get(o.categoria_id) || 0
        const pct = o.valor_limite > 0 ? (realizado / o.valor_limite) * 100 : 0
        return {
          orc: o,
          realizado,
          pct,
          nivel: (pct >= 100 ? 'excedido' : pct >= 80 ? 'atencao' : 'ok') as Linha['nivel'],
        }
      })
      .sort((a, b) => b.pct - a.pct)
  }, [orcamentos, lancamentos, mes])

  function abrirNova() {
    setEditando(null)
    setCategoria(orcamentos.some((o) => o.mes === mes) ? '' : '')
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
      await recarregar()
    } catch {
      setExcluir(null)
    }
  }

  const totalPlanejado = linhas.reduce((s, l) => s + l.orc.valor_limite, 0)
  const totalRealizado = linhas.reduce((s, l) => s + l.realizado, 0)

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
            <div className="flex items-center justify-between text-sm">
              <span className="text-slate-500">
                Planejado: <strong className="text-slate-900">{moeda(totalPlanejado)}</strong>
              </span>
              <span className="text-slate-500">
                Realizado:{' '}
                <strong
                  className={totalRealizado > totalPlanejado ? 'text-rose-600' : 'text-emerald-600'}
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
          {linhas.map(({ orc, realizado, pct, nivel }) => {
            const cat = categorias.find((c) => c.id === orc.categoria_id)
            const excedente = realizado - orc.valor_limite
            return (
              <li key={orc.id}>
                <Card>
                  <CardContent className="pt-4">
                    <div className="flex items-center gap-2">
                      <span
                        aria-hidden="true"
                        className="flex size-9 items-center justify-center rounded-full text-base"
                        style={{ backgroundColor: (cat?.cor || '#94a3b8') + '22' }}
                      >
                        {cat?.icone || '❓'}
                      </span>
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-sm font-semibold text-slate-900">
                          {cat?.nome || 'Categoria removida'}
                        </p>
                        <p className="text-xs text-slate-500">
                          {moeda(realizado)} de {moeda(orc.valor_limite)}
                          {nivel === 'excedido' && (
                            <span className="font-semibold text-rose-600">
                              {' '}
                              · excedido em {moeda(excedente)}
                            </span>
                          )}
                        </p>
                      </div>
                      <div className="flex gap-0.5">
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
                    <Progress
                      aria-label={`Orçamento ${cat?.nome || ''}: ${Math.round(pct)}% utilizado`}
                      value={Math.min(pct, 100)}
                      className={cn(
                        'mt-2 h-2.5',
                        nivel === 'excedido' && '[&>div]:bg-rose-500',
                        nivel === 'atencao' && '[&>div]:bg-amber-400',
                        nivel === 'ok' && '[&>div]:bg-emerald-500',
                      )}
                    />
                    <p
                      className={cn(
                        'mt-1 text-xs font-medium',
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
                  </CardContent>
                </Card>
              </li>
            )
          })}
        </ul>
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
