/* Objetivos (metas financeiras): valor alvo, prazo, valor guardado,
   depósito e barra de progresso até a meta. */
import { useState } from 'react'
import type { FormEvent } from 'react'
import { type DadosApp } from '@/hooks/useDados'
import { criar, atualizar, remover, type Lancamento, type Objetivo } from '@/lib/dados'
import { moeda } from '@/lib/format'
import { FabNovo, LinhaLancamento } from '@/components/pecas'
import { ModalLancamento } from '@/components/ModalLancamento'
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
import { Loader2, Pencil, Plus, Target, Trash2 } from 'lucide-react'
import { cn } from '@/lib/utils'

type Props = { dados: DadosApp }

const EMOJIS = ['🎯', '✈️', '🏠', '🚗', '💻', '🎓', '💍', '🏝️', '🛡️', '🎁']
const VAZIO = { nome: '', emoji: EMOJIS[0], valor_alvo: '', prazo: '' }

export default function Objetivos({ dados }: Props) {
  const { objetivos, lancamentos, categorias, contas, cartoes, recarregar } = dados
  const [aberto, setAberto] = useState(false)
  const [editando, setEditando] = useState<Objetivo | null>(null)
  const [form, setForm] = useState(VAZIO)
  const [erros, setErros] = useState<{ nome?: string; valor_alvo?: string; prazo?: string }>({})
  const [salvando, setSalvando] = useState(false)
  const [excluir, setExcluir] = useState<Objetivo | null>(null)
  const [deposito, setDeposito] = useState<Objetivo | null>(null)
  const [valorDeposito, setValorDeposito] = useState('')
  const [erroDeposito, setErroDeposito] = useState('')
  const [salvandoDeposito, setSalvandoDeposito] = useState(false)
  const [modalLanc, setModalLanc] = useState(false)
  const [editandoLanc, setEditandoLanc] = useState<Lancamento | null>(null)

  function abrirNovo() {
    setEditando(null)
    setForm(VAZIO)
    setErros({})
    setAberto(true)
  }

  function abrirEdicao(o: Objetivo) {
    setEditando(o)
    setForm({
      nome: o.nome,
      emoji: o.emoji,
      valor_alvo: String(o.valor_alvo),
      prazo: o.prazo ? o.prazo.slice(0, 10) : '',
    })
    setErros({})
    setAberto(true)
  }

  function validar() {
    const e: typeof erros = {}
    if (!form.nome.trim()) e.nome = 'Dê um nome ao objetivo.'
    const alvo = Number(form.valor_alvo.replace(',', '.'))
    if (!form.valor_alvo.trim() || !Number.isFinite(alvo) || alvo <= 0)
      e.valor_alvo = 'Informe um valor alvo maior que zero.'
    setErros(e)
    return Object.keys(e).length === 0
  }

  async function salvar(ev: FormEvent) {
    ev.preventDefault()
    if (salvando || !validar()) return
    setSalvando(true)
    try {
      const payload = {
        nome: form.nome.trim(),
        emoji: form.emoji,
        valor_alvo: Number(form.valor_alvo.replace(',', '.')),
        valor_guardado: editando ? editando.valor_guardado : 0,
        prazo: form.prazo ? `${form.prazo} 12:00:00.000Z` : '',
      }
      if (editando) await atualizar('objetivos', editando.id, payload)
      else await criar('objetivos', payload)
      setAberto(false)
      await recarregar()
    } catch {
      setErros({ nome: 'Não foi possível salvar. Tente novamente.' })
    } finally {
      setSalvando(false)
    }
  }

  async function confirmarExcluir() {
    if (!excluir) return
    try {
      await remover('objetivos', excluir.id)
      setExcluir(null)
      await recarregar()
    } catch {
      setExcluir(null)
    }
  }

  async function depositar(ev: FormEvent) {
    ev.preventDefault()
    if (!deposito || salvandoDeposito) return
    const v = Number(valorDeposito.replace(',', '.'))
    if (!valorDeposito.trim() || !Number.isFinite(v) || v <= 0) {
      setErroDeposito('Informe um valor maior que zero.')
      return
    }
    setSalvandoDeposito(true)
    try {
      await atualizar('objetivos', deposito.id, { valor_guardado: deposito.valor_guardado + v })
      setDeposito(null)
      setValorDeposito('')
      setErroDeposito('')
      await recarregar()
    } catch {
      setErroDeposito('Não foi possível depositar. Tente novamente.')
    } finally {
      setSalvandoDeposito(false)
    }
  }

  return (
    <div className="space-y-4 p-4">
      <div className="flex items-center justify-between gap-2">
        <h1 className="text-xl font-bold text-slate-900">Objetivos</h1>
        <Button onClick={abrirNovo} className="bg-emerald-500 hover:bg-emerald-600">
          <Plus aria-hidden="true" /> Novo objetivo
        </Button>
      </div>

      {objetivos.length === 0 ? (
        <Card>
          <CardContent className="py-10 text-center">
            <Target aria-hidden="true" className="mx-auto size-10 text-slate-300" />
            <p className="mt-2 text-sm text-slate-500">
              Nenhum objetivo ainda. Crie uma meta — uma viagem, um carro, uma reserva.
            </p>
            <Button onClick={abrirNovo} variant="outline" className="mt-4">
              Criar primeiro objetivo
            </Button>
          </CardContent>
        </Card>
      ) : (
        <div className="grid gap-3 md:grid-cols-2">
          {objetivos.map((o) => {
            const pct =
              o.valor_alvo > 0 ? Math.min((o.valor_guardado / o.valor_alvo) * 100, 100) : 0
            const falta = Math.max(o.valor_alvo - o.valor_guardado, 0)
            const concluido = o.valor_guardado >= o.valor_alvo
            return (
              <Card key={o.id}>
                <CardContent className="pt-4">
                  <div className="flex items-start justify-between">
                    <div className="flex items-center gap-3">
                      <span
                        aria-hidden="true"
                        className="flex size-11 items-center justify-center rounded-full bg-emerald-50 text-xl"
                      >
                        {o.emoji}
                      </span>
                      <div>
                        <p className="text-sm font-semibold text-slate-900">{o.nome}</p>
                        <p className="text-xs text-slate-500">
                          {concluido
                            ? 'Meta conquistada! 🎉'
                            : `Falta ${moeda(falta)} de ${moeda(o.valor_alvo)}`}
                          {o.prazo && !concluido && ` · até ${formatarData(o.prazo)}`}
                        </p>
                      </div>
                    </div>
                    <div className="flex gap-0.5">
                      <Button
                        variant="ghost"
                        size="icon"
                        className="size-8"
                        aria-label={`Editar ${o.nome}`}
                        onClick={() => abrirEdicao(o)}
                      >
                        <Pencil aria-hidden="true" className="size-4 text-slate-400" />
                      </Button>
                      <Button
                        variant="ghost"
                        size="icon"
                        className="size-8"
                        aria-label={`Excluir ${o.nome}`}
                        onClick={() => setExcluir(o)}
                      >
                        <Trash2 aria-hidden="true" className="size-4 text-slate-400" />
                      </Button>
                    </div>
                  </div>
                  <Progress
                    aria-label={`Progresso de ${o.nome}: ${Math.round(pct)}%`}
                    value={pct}
                    className="mt-3 h-2.5 [&>div]:bg-emerald-500"
                  />
                  <div className="mt-1 flex items-center justify-between text-xs">
                    <span className="font-medium text-emerald-700">
                      {moeda(o.valor_guardado)} guardado
                    </span>
                    <span className="text-slate-400">{Math.round(pct)}%</span>
                  </div>
                  {!concluido && (
                    <Button
                      size="sm"
                      variant="outline"
                      className="mt-3 w-full border-emerald-200 text-emerald-700 hover:bg-emerald-50"
                      onClick={() => {
                        setDeposito(o)
                        setValorDeposito('')
                        setErroDeposito('')
                      }}
                    >
                      <Plus aria-hidden="true" className="size-4" /> Depositar
                    </Button>
                  )}
                </CardContent>
              </Card>
            )
          })}
        </div>
      )}

      {/* Depósitos registrados como lançamentos de despesa na categoria "Objetivos" */}
      <section aria-labelledby="dep-titulo" className="space-y-2">
        <h2 id="dep-titulo" className="text-sm font-semibold text-slate-700">
          Movimentos de objetivos
        </h2>
        {lancamentos.filter((l) => l.tags.includes('objetivo')).length === 0 ? (
          <p className="text-sm text-slate-500">Deposite para registrar movimentos aqui.</p>
        ) : (
          <ul
            role="list"
            className="divide-y divide-slate-100 rounded-xl border border-slate-100 bg-white"
          >
            {lancamentos
              .filter((l) => l.tags.includes('objetivo'))
              .slice(0, 10)
              .map((l) => (
                <LinhaLancamento
                  key={l.id}
                  l={l}
                  categorias={categorias}
                  contas={contas}
                  cartoes={cartoes}
                  onEditar={(x) => {
                    setEditandoLanc(x)
                    setModalLanc(true)
                  }}
                />
              ))}
          </ul>
        )}
      </section>

      <FabNovo
        onClick={() => {
          setEditandoLanc(null)
          setModalLanc(true)
        }}
      />
      <ModalLancamento
        aberto={modalLanc}
        onAberto={setModalLanc}
        categorias={categorias}
        contas={contas}
        cartoes={cartoes}
        original={editandoLanc}
        onSalvo={recarregar}
      />

      <Dialog open={aberto} onOpenChange={setAberto}>
        <DialogContent className="sm:max-w-sm">
          <DialogHeader>
            <DialogTitle>{editando ? 'Editar objetivo' : 'Novo objetivo'}</DialogTitle>
            <DialogDescription>
              Defina para que você está economizando e quanto precisa.
            </DialogDescription>
          </DialogHeader>
          <form noValidate onSubmit={salvar} className="space-y-4">
            <div className="space-y-1.5">
              <Label htmlFor="obj-nome">Nome</Label>
              <Input
                id="obj-nome"
                value={form.nome}
                onChange={(e) => setForm((f) => ({ ...f, nome: e.target.value }))}
                placeholder="Ex.: Viagem para a praia"
                aria-invalid={Boolean(erros.nome)}
                required
              />
              {erros.nome && <p className="text-xs font-medium text-red-600">{erros.nome}</p>}
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="obj-alvo">Valor alvo (R$)</Label>
              <Input
                id="obj-alvo"
                inputMode="decimal"
                value={form.valor_alvo}
                onChange={(e) =>
                  setForm((f) => ({ ...f, valor_alvo: e.target.value.replace(/[^\d.,]/g, '') }))
                }
                placeholder="0,00"
                aria-invalid={Boolean(erros.valor_alvo)}
                required
              />
              {erros.valor_alvo && (
                <p className="text-xs font-medium text-red-600">{erros.valor_alvo}</p>
              )}
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="obj-prazo">Prazo (opcional)</Label>
              <Input
                id="obj-prazo"
                type="date"
                value={form.prazo}
                onChange={(e) => setForm((f) => ({ ...f, prazo: e.target.value }))}
              />
            </div>
            <div className="space-y-1.5">
              <Label>Ícone</Label>
              <div role="radiogroup" aria-label="Escolher ícone" className="flex flex-wrap gap-1.5">
                {EMOJIS.map((i) => (
                  <button
                    key={i}
                    type="button"
                    role="radio"
                    aria-checked={form.emoji === i}
                    onClick={() => setForm((f) => ({ ...f, emoji: i }))}
                    className={cn(
                      'flex size-10 items-center justify-center rounded-lg border text-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                      form.emoji === i ? 'border-emerald-500 bg-emerald-50' : 'border-slate-200',
                    )}
                  >
                    {i}
                  </button>
                ))}
              </div>
            </div>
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

      <Dialog open={Boolean(deposito)} onOpenChange={(v) => !v && setDeposito(null)}>
        <DialogContent className="sm:max-w-xs">
          <DialogHeader>
            <DialogTitle>Depositar em {deposito?.nome}</DialogTitle>
            <DialogDescription>Quanto você quer guardar agora?</DialogDescription>
          </DialogHeader>
          <form noValidate onSubmit={depositar} className="space-y-4">
            <div className="space-y-1.5">
              <Label htmlFor="dep-valor">Valor (R$)</Label>
              <Input
                id="dep-valor"
                inputMode="decimal"
                value={valorDeposito}
                onChange={(e) => {
                  setValorDeposito(e.target.value.replace(/[^\d.,]/g, ''))
                  setErroDeposito('')
                }}
                placeholder="0,00"
                autoFocus
                required
              />
              {erroDeposito && <p className="text-xs font-medium text-red-600">{erroDeposito}</p>}
            </div>
            <DialogFooter className="gap-2">
              <Button type="button" variant="outline" onClick={() => setDeposito(null)}>
                Cancelar
              </Button>
              <Button
                type="submit"
                className="bg-emerald-500 hover:bg-emerald-600"
                aria-disabled={salvandoDeposito}
              >
                {salvandoDeposito && <Loader2 aria-hidden="true" className="animate-spin" />}
                {salvandoDeposito ? 'Depositando…' : 'Depositar'}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      <AlertDialog open={Boolean(excluir)} onOpenChange={(v) => !v && setExcluir(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Excluir objetivo?</AlertDialogTitle>
            <AlertDialogDescription>
              {excluir
                ? `"${excluir.nome}" será removido. O valor guardado não é devolvido automaticamente.`
                : ''}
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

function formatarData(iso: string): string {
  const [a, m, d] = iso.split('-')
  return `${d}/${m}/${a}`
}
