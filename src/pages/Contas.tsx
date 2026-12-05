/* Contas: carteiras manuais (o usuário digita o saldo inicial) com CRUD. */
import { useState } from 'react'
import { type DadosApp, saldoConta } from '@/hooks/useDados'
import { criar, atualizar, remover, type Conta } from '@/lib/dados'
import { moeda } from '@/lib/format'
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
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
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
import { Loader2, Pencil, Plus, Trash2, Wallet } from 'lucide-react'

type Props = { dados: DadosApp; mes: string; onNovo: () => void }

const VAZIA = { nome: '', saldo_inicial: '', cor: '#0ea5e9' }

export default function Contas({ dados }: Props) {
  const { contas, lancamentos, recarregar } = dados
  const [aberto, setAberto] = useState(false)
  const [editando, setEditando] = useState<Conta | null>(null)
  const [form, setForm] = useState(VAZIA)
  const [erros, setErros] = useState<{ nome?: string; saldo_inicial?: string }>({})
  const [salvando, setSalvando] = useState(false)
  const [excluir, setExcluir] = useState<Conta | null>(null)

  function abrirNova() {
    setEditando(null)
    setForm(VAZIA)
    setErros({})
    setAberto(true)
  }

  function abrirEdicao(c: Conta) {
    setEditando(c)
    setForm({ nome: c.nome, saldo_inicial: String(c.saldo_inicial), cor: c.cor })
    setErros({})
    setAberto(true)
  }

  function validar() {
    const e: typeof erros = {}
    if (!form.nome.trim()) e.nome = 'Informe o nome da conta.'
    const s = Number(form.saldo_inicial.replace(',', '.'))
    if (form.saldo_inicial.trim() && (!Number.isFinite(s) || s < 0))
      e.saldo_inicial = 'Saldo inicial deve ser zero ou positivo.'
    setErros(e)
    return Object.keys(e).length === 0
  }

  async function salvar(ev: React.FormEvent) {
    ev.preventDefault()
    if (salvando || !validar()) return
    setSalvando(true)
    try {
      const payload = {
        nome: form.nome.trim(),
        saldo_inicial: Number(form.saldo_inicial.replace(',', '.') || 0),
        cor: form.cor,
      }
      if (editando) await atualizar('contas_user', editando.id, payload)
      else await criar('contas_user', payload)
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
      await remover('contas_user', excluir.id)
      setExcluir(null)
      await recarregar()
    } catch {
      setExcluir(null)
    }
  }

  const total = contas.reduce((s, c) => s + saldoConta(c, lancamentos), 0)

  return (
    <div className="space-y-4 p-4">
      <div className="flex items-center justify-between gap-2">
        <h1 className="text-xl font-bold text-slate-900">Contas</h1>
        <Button onClick={abrirNova} className="bg-emerald-500 hover:bg-emerald-600">
          <Plus aria-hidden="true" /> Nova conta
        </Button>
      </div>

      <p className="rounded-lg bg-sky-50 px-3 py-2 text-xs text-sky-800">
        As contas são manuais: o saldo inicial é informado por você e o saldo atual é esse valor
        somado às receitas e subtraído das despesas efetivadas lançadas na conta.
      </p>

      <KpiTotal valor={total} />

      {contas.length === 0 ? (
        <Card>
          <CardContent className="py-10 text-center">
            <Wallet aria-hidden="true" className="mx-auto size-10 text-slate-300" />
            <p className="mt-2 text-sm text-slate-500">
              Nenhuma conta ainda. Crie uma carteira, conta corrente ou poupança.
            </p>
            <Button onClick={abrirNova} variant="outline" className="mt-4">
              Criar primeira conta
            </Button>
          </CardContent>
        </Card>
      ) : (
        <div className="grid gap-3 sm:grid-cols-2">
          {contas.map((c) => {
            const saldo = saldoConta(c, lancamentos)
            return (
              <Card key={c.id}>
                <CardHeader className="flex-row items-start justify-between pb-1">
                  <CardTitle className="flex items-center gap-2 text-base">
                    <span
                      aria-hidden="true"
                      className="size-3 rounded-full"
                      style={{ backgroundColor: c.cor }}
                    />
                    {c.nome}
                  </CardTitle>
                  <div className="flex gap-0.5">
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
                </CardHeader>
                <CardContent>
                  <p className="text-xs text-slate-500">Saldo atual</p>
                  <p
                    className={`text-2xl font-bold tabular-nums ${saldo < 0 ? 'text-rose-600' : 'text-slate-900'}`}
                  >
                    {moeda(saldo)}
                  </p>
                  <p className="mt-1 text-xs text-slate-400">
                    Saldo inicial: {moeda(c.saldo_inicial)}
                  </p>
                </CardContent>
              </Card>
            )
          })}
        </div>
      )}

      <Dialog open={aberto} onOpenChange={setAberto}>
        <DialogContent className="sm:max-w-sm">
          <DialogHeader>
            <DialogTitle>{editando ? 'Editar conta' : 'Nova conta'}</DialogTitle>
            <DialogDescription>O saldo inicial é informado manualmente por você.</DialogDescription>
          </DialogHeader>
          <form noValidate onSubmit={salvar} className="space-y-4">
            <div className="space-y-1.5">
              <Label htmlFor="c-nome">Nome</Label>
              <Input
                id="c-nome"
                value={form.nome}
                onChange={(e) => setForm((f) => ({ ...f, nome: e.target.value }))}
                placeholder="Ex.: Conta corrente, Carteira…"
                aria-invalid={Boolean(erros.nome)}
                required
              />
              {erros.nome && <p className="text-xs font-medium text-red-600">{erros.nome}</p>}
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="c-saldo">Saldo inicial (R$)</Label>
              <Input
                id="c-saldo"
                inputMode="decimal"
                value={form.saldo_inicial}
                onChange={(e) =>
                  setForm((f) => ({ ...f, saldo_inicial: e.target.value.replace(/[^\d.,-]/g, '') }))
                }
                placeholder="0,00"
                aria-invalid={Boolean(erros.saldo_inicial)}
              />
              {erros.saldo_inicial && (
                <p className="text-xs font-medium text-red-600">{erros.saldo_inicial}</p>
              )}
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="c-cor">Cor</Label>
              <Input
                id="c-cor"
                type="color"
                className="h-10 w-20 p-1"
                value={form.cor}
                onChange={(e) => setForm((f) => ({ ...f, cor: e.target.value }))}
              />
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

      <AlertDialog open={Boolean(excluir)} onOpenChange={(v) => !v && setExcluir(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Excluir conta?</AlertDialogTitle>
            <AlertDialogDescription>
              {excluir
                ? `"${excluir.nome}" será removida. Lançamentos já feitos nela continuarão existindo, mas ficarão sem conta vinculada.`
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

function KpiTotal({ valor }: { valor: number }) {
  return (
    <div className="rounded-xl bg-emerald-500 p-4 text-white">
      <p className="text-xs font-medium opacity-80">Saldo total em contas</p>
      <p className="text-2xl font-bold tabular-nums">{moeda(valor)}</p>
    </div>
  )
}
