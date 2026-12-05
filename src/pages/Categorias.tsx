/* Categorias: CRUD com cor, ícone (emoji) e tipo; subcategorias aninhadas. */
import { useState } from 'react'
import type { FormEvent } from 'react'
import { type DadosApp } from '@/hooks/useDados'
import { criar, atualizar, remover, type Categoria } from '@/lib/dados'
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
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { Loader2, Pencil, Plus, Trash2 } from 'lucide-react'
import { cn } from '@/lib/utils'

type Props = { dados: DadosApp }

const CORES = [
  '#ef4444',
  '#f97316',
  '#eab308',
  '#22c55e',
  '#10b981',
  '#06b6d4',
  '#3b82f6',
  '#6366f1',
  '#a855f7',
  '#ec4899',
  '#94a3b8',
]
const ICONES = [
  '🏠',
  '🍔',
  '🚗',
  '🎬',
  '💊',
  '🎓',
  '📺',
  '🛒',
  '✈️',
  '💼',
  '💰',
  '📦',
  '🐶',
  '☕',
  '🎁',
  '💡',
]

const VAZIO = { nome: '', tipo: 'despesa', cor: CORES[0], icone: ICONES[0], pai: 'nenhum' }

export default function Categorias({ dados }: Props) {
  const { categorias, recarregar } = dados
  const [aberto, setAberto] = useState(false)
  const [editando, setEditando] = useState<Categoria | null>(null)
  const [form, setForm] = useState(VAZIO)
  const [erro, setErro] = useState('')
  const [salvando, setSalvando] = useState(false)
  const [excluir, setExcluir] = useState<Categoria | null>(null)

  const principais = categorias.filter((c) => !c.pai_id)
  const subcategorias = new Map<string, Categoria[]>()
  for (const c of categorias) {
    if (c.pai_id) {
      const lista = subcategorias.get(c.pai_id) || []
      lista.push(c)
      subcategorias.set(c.pai_id, lista)
    }
  }

  function abrirNova(paiId?: string) {
    const pai = paiId ? categorias.find((c) => c.id === paiId) : null
    setEditando(null)
    setForm({ ...VAZIO, tipo: pai?.tipo || 'despesa', pai: paiId || 'nenhum' })
    setErro('')
    setAberto(true)
  }

  function abrirEdicao(c: Categoria) {
    setEditando(c)
    setForm({
      nome: c.nome,
      tipo: c.tipo,
      cor: c.cor,
      icone: c.icone || ICONES[0],
      pai: c.pai_id || 'nenhum',
    })
    setErro('')
    setAberto(true)
  }

  async function salvar(ev: FormEvent) {
    ev.preventDefault()
    if (salvando) return
    if (!form.nome.trim()) {
      setErro('Informe o nome da categoria.')
      return
    }
    setSalvando(true)
    try {
      const payload = {
        nome: form.nome.trim(),
        tipo: form.tipo as 'receita' | 'despesa',
        cor: form.cor,
        icone: form.icone,
        pai_id: form.pai === 'nenhum' ? '' : form.pai,
      }
      if (editando) await atualizar('categorias_user', editando.id, payload)
      else await criar('categorias_user', payload)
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
      const subs = subcategorias.get(excluir.id) || []
      for (const s of subs) await remover('categorias_user', s.id)
      await remover('categorias_user', excluir.id)
      setExcluir(null)
      await recarregar()
    } catch {
      setExcluir(null)
    }
  }

  return (
    <div className="space-y-4 p-4">
      <div className="flex items-center justify-between gap-2">
        <h1 className="text-xl font-bold text-slate-900">Categorias</h1>
        <Button onClick={() => abrirNova()} className="bg-emerald-500 hover:bg-emerald-600">
          <Plus aria-hidden="true" /> Nova categoria
        </Button>
      </div>

      {principais.length === 0 ? (
        <Card>
          <CardContent className="py-10 text-center text-sm text-slate-500">
            Nenhuma categoria. Crie a primeira!
          </CardContent>
        </Card>
      ) : (
        <div className="grid gap-3 md:grid-cols-2">
          {principais.map((c) => (
            <Card key={c.id}>
              <CardContent className="pt-4">
                <div className="flex items-center gap-3">
                  <span
                    aria-hidden="true"
                    className="flex size-10 items-center justify-center rounded-full text-lg"
                    style={{ backgroundColor: c.cor + '22' }}
                  >
                    {c.icone || '❓'}
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-semibold text-slate-900">{c.nome}</p>
                    <p className="text-xs text-slate-500">
                      {c.tipo === 'receita' ? 'Receita' : 'Despesa'}
                      {(subcategorias.get(c.id) || []).length > 0 &&
                        ` · ${(subcategorias.get(c.id) || []).length} subcategoria(s)`}
                    </p>
                  </div>
                  <div className="flex gap-0.5">
                    <Button
                      variant="ghost"
                      size="icon"
                      className="size-8"
                      aria-label={`Adicionar subcategoria em ${c.nome}`}
                      onClick={() => abrirNova(c.id)}
                    >
                      <Plus aria-hidden="true" className="size-4 text-slate-400" />
                    </Button>
                    <Button
                      variant="ghost"
                      size="icon"
                      className="size-8"
                      aria-label={`Editar ${c.nome}`}
                      onClick={() => abrirEdicao(c)}
                    >
                      <Pencil aria-hidden="true" className="size-4 text-slate-400" />
                    </Button>
                    <Button
                      variant="ghost"
                      size="icon"
                      className="size-8"
                      aria-label={`Excluir ${c.nome}`}
                      onClick={() => setExcluir(c)}
                    >
                      <Trash2 aria-hidden="true" className="size-4 text-slate-400" />
                    </Button>
                  </div>
                </div>
                {(subcategorias.get(c.id) || []).length > 0 && (
                  <ul role="list" className="mt-2 ml-12 space-y-1">
                    {(subcategorias.get(c.id) || []).map((s) => (
                      <li key={s.id} className="flex items-center gap-2 text-sm text-slate-600">
                        <span
                          aria-hidden="true"
                          className="size-2 rounded-full"
                          style={{ backgroundColor: s.cor }}
                        />
                        {s.icone} {s.nome}
                        <button
                          type="button"
                          className="ml-auto text-xs text-slate-400 hover:text-slate-600 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                          onClick={() => abrirEdicao(s)}
                        >
                          editar
                        </button>
                        <button
                          type="button"
                          className="text-xs text-slate-400 hover:text-rose-600 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                          onClick={() => setExcluir(s)}
                        >
                          excluir
                        </button>
                      </li>
                    ))}
                  </ul>
                )}
              </CardContent>
            </Card>
          ))}
        </div>
      )}

      <Dialog open={aberto} onOpenChange={setAberto}>
        <DialogContent className="sm:max-w-sm">
          <DialogHeader>
            <DialogTitle>{editando ? 'Editar categoria' : 'Nova categoria'}</DialogTitle>
            <DialogDescription>
              Use cores e emojis para reconhecer tudo de relance.
            </DialogDescription>
          </DialogHeader>
          <form noValidate onSubmit={salvar} className="space-y-4">
            <div className="space-y-1.5">
              <Label htmlFor="cat-nome">Nome</Label>
              <Input
                id="cat-nome"
                value={form.nome}
                onChange={(e) => setForm((f) => ({ ...f, nome: e.target.value }))}
                placeholder="Ex.: Alimentação"
                aria-invalid={Boolean(erro)}
                required
              />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label htmlFor="cat-tipo">Tipo</Label>
                <Select
                  value={form.tipo}
                  onValueChange={(v) => setForm((f) => ({ ...f, tipo: v }))}
                  disabled={Boolean(editando)}
                >
                  <SelectTrigger id="cat-tipo">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="despesa">Despesa</SelectItem>
                    <SelectItem value="receita">Receita</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="cat-pai">Subcategoria de</Label>
                <Select value={form.pai} onValueChange={(v) => setForm((f) => ({ ...f, pai: v }))}>
                  <SelectTrigger id="cat-pai">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="nenhum">Nenhuma (principal)</SelectItem>
                    {principais
                      .filter((c) => !editando || c.id !== editando.id)
                      .map((c) => (
                        <SelectItem key={c.id} value={c.id}>
                          {c.nome}
                        </SelectItem>
                      ))}
                  </SelectContent>
                </Select>
              </div>
            </div>
            <div className="space-y-1.5">
              <Label>Ícone</Label>
              <div role="radiogroup" aria-label="Escolher ícone" className="flex flex-wrap gap-1.5">
                {ICONES.map((i) => (
                  <button
                    key={i}
                    type="button"
                    role="radio"
                    aria-checked={form.icone === i}
                    onClick={() => setForm((f) => ({ ...f, icone: i }))}
                    className={cn(
                      'flex size-10 items-center justify-center rounded-lg border text-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                      form.icone === i ? 'border-emerald-500 bg-emerald-50' : 'border-slate-200',
                    )}
                  >
                    {i}
                  </button>
                ))}
              </div>
            </div>
            <div className="space-y-1.5">
              <Label>Cor</Label>
              <div role="radiogroup" aria-label="Escolher cor" className="flex flex-wrap gap-1.5">
                {CORES.map((cor) => (
                  <button
                    key={cor}
                    type="button"
                    role="radio"
                    aria-checked={form.cor === cor}
                    aria-label={`Cor ${cor}`}
                    onClick={() => setForm((f) => ({ ...f, cor }))}
                    className={cn(
                      'size-8 rounded-full focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2',
                      form.cor === cor && 'ring-2 ring-slate-900 ring-offset-2',
                    )}
                    style={{ backgroundColor: cor }}
                  />
                ))}
              </div>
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
            <AlertDialogTitle>Excluir categoria?</AlertDialogTitle>
            <AlertDialogDescription>
              {excluir
                ? `"${excluir.nome}" e suas subcategorias serão removidas. Lançamentos existentes ficarão sem categoria.`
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
