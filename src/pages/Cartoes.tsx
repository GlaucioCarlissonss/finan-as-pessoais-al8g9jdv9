/* Cartões de crédito: cadastro (limite, fechamento, vencimento), limite
   disponível e fatura por mês. */
import { useMemo, useState } from 'react'
import type { FormEvent } from 'react'
import { type DadosApp } from '@/hooks/useDados'
import { criar, atualizar, remover, type Cartao, type Lancamento } from '@/lib/dados'
import { moeda, deslocarMes, hoje, rotuloMes } from '@/lib/format'
import {
  faturaAberta,
  lancamentosDaFatura,
  limiteUsado,
  limiteDisponivel,
  periodoFaturaAtual,
} from '@/lib/fatura'
import { LinhaLancamento } from '@/components/pecas'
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
import { ChevronLeft, ChevronRight, CreditCard, Loader2, Pencil, Plus, Trash2 } from 'lucide-react'
import { cn } from '@/lib/utils'

type Props = { dados: DadosApp; mes: string; onMes: (m: string) => void }

/* Dia 0 significa "não informado" no banco — não "fecha no dia zero".
   Antes a tela imprimia literalmente "fecha dia 0 · vence dia 0". */
function diasDoCartao(c: { dia_fechamento?: number; dia_vencimento?: number }): string {
  const f = Number(c.dia_fechamento || 0)
  const v = Number(c.dia_vencimento || 0)
  const partes: string[] = []
  if (f >= 1) partes.push(`fecha dia ${f}`)
  if (v >= 1) partes.push(`vence dia ${v}`)
  if (partes.length === 0) return 'fechamento e vencimento não informados'
  return partes.join(' · ')
}

const VAZIO = {
  nome: '',
  titular: '',
  final: '',
  limite_total: '',
  dia_fechamento: '1',
  dia_vencimento: '10',
  cor: '#6366f1',
}

export default function Cartoes({ dados, mes, onMes }: Props) {
  const { cartoes, lancamentos, categorias, contas, recarregar } = dados
  const [detalhe, setDetalhe] = useState<Cartao | null>(null)
  const [aberto, setAberto] = useState(false)
  const [editando, setEditando] = useState<Cartao | null>(null)
  const [form, setForm] = useState(VAZIO)
  const [erros, setErros] = useState<{
    nome?: string
    limite_total?: string
    dia_fechamento?: string
    dia_vencimento?: string
  }>({})
  /* Fatura exibida no detalhe: começa na fatura corrente do cartão, não no
     mês global (o seletor de mês da barra lateral filtra outras telas). */
  const [mesDetalhe, setMesDetalhe] = useState<string | null>(null)
  const [salvando, setSalvando] = useState(false)
  const [excluir, setExcluir] = useState<Cartao | null>(null)
  const [modalLanc, setModalLanc] = useState(false)
  const [editandoLanc, setEditandoLanc] = useState<Lancamento | null>(null)

  function abrirNovo() {
    setEditando(null)
    setForm(VAZIO)
    setErros({})
    setAberto(true)
  }

  function abrirDetalhe(c: Cartao) {
    setDetalhe(c)
    setMesDetalhe(null) // volta a iniciar na fatura corrente do cartão
  }

  function abrirEdicao(c: Cartao) {
    setEditando(c)
    setForm({
      nome: c.nome,
      titular: c.titular || '',
      final: c.final || '',
      limite_total: String(c.limite_total).replace('.', ','),
      dia_fechamento: String(c.dia_fechamento),
      dia_vencimento: String(c.dia_vencimento),
      cor: c.cor || '#6366f1',
    })
    setErros({})
    setAberto(true)
  }

  function validar() {
    const e: typeof erros = {}
    if (!form.nome.trim()) e.nome = 'Informe o nome do cartão.'
    const lim = Number(form.limite_total.replace(',', '.'))
    if (!form.limite_total.trim() || !Number.isFinite(lim) || lim <= 0)
      e.limite_total = 'Informe um limite maior que zero.'
    const erroDia = (rotulo: string, bruto: string): string | undefined => {
      if (!bruto.trim()) return `Informe o dia de ${rotulo}.`
      const n = Number(bruto)
      if (!Number.isInteger(n) || n < 1 || n > 28)
        return `O dia de ${rotulo} deve ser entre 1 e 28.`
      return undefined
    }
    const erroFecha = erroDia('fechamento', form.dia_fechamento)
    const erroVenc = erroDia('vencimento', form.dia_vencimento)
    if (erroFecha) e.dia_fechamento = erroFecha
    if (erroVenc) e.dia_vencimento = erroVenc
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
        titular: form.titular.trim(),
        final: form.final.trim(),
        limite_total: Number(form.limite_total.replace(',', '.')),
        dia_fechamento: Number(form.dia_fechamento),
        dia_vencimento: Number(form.dia_vencimento),
        cor: form.cor,
      }
      if (editando) await atualizar('cartoes_fatura', editando.id, payload)
      else await criar('cartoes_fatura', payload)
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
      await remover('cartoes_fatura', excluir.id)
      setExcluir(null)
      if (detalhe?.id === excluir.id) setDetalhe(null)
      await recarregar()
    } catch {
      setExcluir(null)
    }
  }

  /* ---------- detalhe do cartão ---------- */
  if (detalhe) {
    const mesFaturaDetalhe = mesDetalhe ?? periodoFaturaAtual(detalhe).mes
    const lancFatura = lancamentosDaFatura(detalhe, lancamentos, mesFaturaDetalhe)
    const totalFatura = lancFatura.reduce((s, l) => s + l.valor, 0)
    const utilizado = limiteUsado(detalhe, lancamentos)
    const disponivel = limiteDisponivel(detalhe, lancamentos)
    const faturaCorrenteMes = periodoFaturaAtual(detalhe).mes
    const faturaCorrente = faturaAberta(detalhe, lancamentos)

    return (
      <div className="space-y-4 p-4">
        <button
          type="button"
          onClick={() => setDetalhe(null)}
          className="flex items-center gap-1 text-sm font-medium text-emerald-600 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          <ChevronLeft aria-hidden="true" className="size-4" /> Voltar aos cartões
        </button>

        <div
          className="rounded-2xl p-5 text-white shadow-lg"
          style={{ background: `linear-gradient(135deg, ${detalhe.cor}, ${detalhe.cor}cc)` }}
        >
          <p className="text-sm opacity-90">{detalhe.nome}</p>
          <p className="mt-0.5 text-xs opacity-75">
            {[detalhe.titular, detalhe.final ? 'final ' + detalhe.final : '']
              .filter(Boolean)
              .join(' · ') || 'titular e final não informados'}
          </p>
          <p className="mt-1 text-3xl font-bold tabular-nums">{moeda(disponivel)}</p>
          <p className="text-xs opacity-80">limite disponível de {moeda(detalhe.limite_total)}</p>
          <p className="mt-2 text-sm font-medium opacity-95">
            Fatura atual: {moeda(faturaCorrente)}
          </p>
          <div className="mt-3">
            <Progress
              value={
                detalhe.limite_total > 0
                  ? Math.min((utilizado / detalhe.limite_total) * 100, 100)
                  : 0
              }
              className="h-2 bg-white/25 [&>div]:bg-white"
              aria-label={`Limite utilizado: ${moeda(utilizado)}`}
            />
            <p className="mt-1 text-xs opacity-90">Utilizado: {moeda(utilizado)}</p>
          </div>
          <p className="mt-3 text-xs opacity-80">{diasDoCartao(detalhe)}</p>
        </div>

        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-1">
            <Button
              variant="ghost"
              size="icon"
              aria-label="Fatura anterior"
              onClick={() => setMesDetalhe(deslocarMes(mesFaturaDetalhe, -1))}
            >
              <ChevronLeft aria-hidden="true" />
            </Button>
            <span className="min-w-28 text-center text-sm font-semibold text-slate-700">
              Fatura {rotuloMes(mesFaturaDetalhe)}
            </span>
            <Button
              variant="ghost"
              size="icon"
              aria-label="Próxima fatura"
              onClick={() => setMesDetalhe(deslocarMes(mesFaturaDetalhe, 1))}
            >
              <ChevronRight aria-hidden="true" />
            </Button>
          </div>
          <div className="flex gap-2">
            <Button variant="outline" size="sm" onClick={() => abrirEdicao(detalhe)}>
              <Pencil aria-hidden="true" className="size-4" /> Editar
            </Button>
            <Button
              size="sm"
              className="bg-emerald-500 hover:bg-emerald-600"
              onClick={() => {
                setEditandoLanc(null)
                setModalLanc(true)
              }}
            >
              <Plus aria-hidden="true" className="size-4" /> Gasto no cartão
            </Button>
          </div>
        </div>

        {mesFaturaDetalhe !== faturaCorrenteMes && (
          <p className="text-sm text-slate-500">
            Mostrando uma fatura antiga/futura — a fatura atual está em{' '}
            <button
              type="button"
              className="font-medium text-emerald-600 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              onClick={() => setMesDetalhe(null)}
            >
              {rotuloMes(faturaCorrenteMes)}
            </button>
            .
          </p>
        )}

        <Card>
          <CardContent className="pt-4">
            <div className="mb-2 flex items-center justify-between">
              <h2 className="text-sm font-semibold text-slate-700">Lançamentos desta fatura</h2>
              <span className="text-sm font-bold tabular-nums text-rose-600">
                {moeda(totalFatura)}
              </span>
            </div>
            {lancFatura.length === 0 ? (
              <p className="py-6 text-center text-sm text-slate-500">
                Nenhum gasto cai nesta fatura.
              </p>
            ) : (
              <ul role="list" className="divide-y divide-slate-100">
                {lancFatura.map((l) => (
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
          </CardContent>
        </Card>

        <ModalLancamento
          aberto={modalLanc}
          onAberto={setModalLanc}
          categorias={categorias}
          contas={contas}
          cartoes={cartoes}
          original={editandoLanc}
          tipoInicial="despesa"
          onSalvo={recarregar}
        />
        {renderDialogs()}
      </div>
    )
  }

  function renderDialogs() {
    return (
      <>
        <Dialog open={aberto} onOpenChange={setAberto}>
          <DialogContent className="sm:max-w-sm">
            <DialogHeader>
              <DialogTitle>{editando ? 'Editar cartão' : 'Novo cartão'}</DialogTitle>
              <DialogDescription>
                Compras feitas até o dia de fechamento entram na fatura do mesmo mês; depois, na do
                mês seguinte.
              </DialogDescription>
            </DialogHeader>
            <form noValidate onSubmit={salvar} className="space-y-4">
              <div className="space-y-1.5">
                <Label htmlFor="cc-nome">Nome</Label>
                <Input
                  id="cc-nome"
                  autoComplete="off"
                  value={form.nome}
                  onChange={(e) => setForm((f) => ({ ...f, nome: e.target.value }))}
                  placeholder="Ex.: Cartão Nubank"
                  aria-invalid={Boolean(erros.nome)}
                  required
                />
                {erros.nome && <p className="text-xs font-medium text-red-600">{erros.nome}</p>}
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1.5">
                  <Label htmlFor="cc-titular">Titular</Label>
                  <Input
                    id="cc-titular"
                    autoComplete="off"
                    value={form.titular}
                    onChange={(e) => setForm((f) => ({ ...f, titular: e.target.value }))}
                    placeholder="Quem é o titular"
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="cc-final">Final do cartão</Label>
                  <Input
                    id="cc-final"
                    autoComplete="off"
                    inputMode="numeric"
                    value={form.final}
                    onChange={(e) => setForm((f) => ({ ...f, final: e.target.value }))}
                    placeholder="Ex.: 1095"
                  />
                </div>
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="cc-limite">Limite total (R$)</Label>
                <Input
                  id="cc-limite"
                  inputMode="decimal"
                  autoComplete="off"
                  value={form.limite_total}
                  onChange={(e) =>
                    setForm((f) => ({ ...f, limite_total: e.target.value.replace(/[^\d.,]/g, '') }))
                  }
                  placeholder="0,00"
                  aria-invalid={Boolean(erros.limite_total)}
                  required
                />
                {erros.limite_total && (
                  <p className="text-xs font-medium text-red-600">{erros.limite_total}</p>
                )}
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1.5">
                  <Label htmlFor="cc-fecha">Dia de fechamento</Label>
                  <Input
                    id="cc-fecha"
                    inputMode="numeric"
                    autoComplete="off"
                    value={form.dia_fechamento}
                    onChange={(e) =>
                      setForm((f) => ({ ...f, dia_fechamento: e.target.value.replace(/\D/g, '') }))
                    }
                    maxLength={2}
                    placeholder="1–28"
                    aria-invalid={Boolean(erros.dia_fechamento)}
                    aria-describedby={erros.dia_fechamento ? 'cc-fecha-erro' : undefined}
                    className="h-11"
                    required
                  />
                  {erros.dia_fechamento && (
                    <p id="cc-fecha-erro" className="text-xs font-medium text-red-600">
                      {erros.dia_fechamento}
                    </p>
                  )}
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="cc-venc">Dia de vencimento</Label>
                  <Input
                    id="cc-venc"
                    inputMode="numeric"
                    autoComplete="off"
                    value={form.dia_vencimento}
                    onChange={(e) =>
                      setForm((f) => ({ ...f, dia_vencimento: e.target.value.replace(/\D/g, '') }))
                    }
                    maxLength={2}
                    placeholder="1–28"
                    aria-invalid={Boolean(erros.dia_vencimento)}
                    aria-describedby={erros.dia_vencimento ? 'cc-venc-erro' : undefined}
                    className="h-11"
                    required
                  />
                  {erros.dia_vencimento && (
                    <p id="cc-venc-erro" className="text-xs font-medium text-red-600">
                      {erros.dia_vencimento}
                    </p>
                  )}
                </div>
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="cc-cor">Cor</Label>
                <Input
                  id="cc-cor"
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
              <AlertDialogTitle>Excluir cartão?</AlertDialogTitle>
              <AlertDialogDescription>
                {excluir
                  ? `"${excluir.nome}" será removido. Os lançamentos nele ficarão sem cartão vinculado.`
                  : ''}
              </AlertDialogDescription>
            </AlertDialogHeader>
            <AlertDialogFooter>
              <AlertDialogCancel>Cancelar</AlertDialogCancel>
              <AlertDialogAction
                className="bg-rose-600 hover:bg-rose-700"
                onClick={confirmarExcluir}
              >
                Excluir
              </AlertDialogAction>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>
      </>
    )
  }

  /* ---------- lista de cartões ---------- */
  return (
    <div className="space-y-4 p-4">
      <div className="flex items-center justify-between gap-2">
        <h1 className="text-xl font-bold text-slate-900">Cartões de crédito</h1>
        <Button onClick={abrirNovo} className="bg-emerald-500 hover:bg-emerald-600">
          <Plus aria-hidden="true" /> Novo cartão
        </Button>
      </div>

      {cartoes.length === 0 ? (
        <Card>
          <CardContent className="py-10 text-center">
            <CreditCard aria-hidden="true" className="mx-auto size-10 text-slate-300" />
            <p className="mt-2 text-sm text-slate-500">Nenhum cartão cadastrado ainda.</p>
            <Button onClick={abrirNovo} variant="outline" className="mt-4">
              Cadastrar cartão
            </Button>
          </CardContent>
        </Card>
      ) : (
        <div className="grid gap-3 sm:grid-cols-2">
          {cartoes.map((c) => {
            const utilizado = limiteUsado(c, lancamentos)
            const disponivel = limiteDisponivel(c, lancamentos)
            const fatura = faturaAberta(c, lancamentos)
            const pct = c.limite_total > 0 ? Math.min((utilizado / c.limite_total) * 100, 100) : 0
            return (
              <div
                key={c.id}
                className="group relative cursor-pointer rounded-2xl p-5 text-white shadow transition-transform hover:scale-[1.01] focus-within:ring-2 focus-within:ring-ring"
                style={{ background: `linear-gradient(135deg, ${c.cor}, ${c.cor}cc)` }}
              >
                <button
                  type="button"
                  className="absolute inset-0 rounded-2xl focus-visible:outline-none"
                  aria-label={`Ver faturas de ${c.nome}`}
                  onClick={() => abrirDetalhe(c)}
                />
                <div className="relative flex items-start justify-between">
                  <p className="font-semibold">{c.nome}</p>
                  <CreditCard aria-hidden="true" className="size-5 opacity-80" />
                </div>
                <p className="relative mt-0.5 text-xs opacity-75">
                  {[c.titular, c.final ? 'final ' + c.final : ''].filter(Boolean).join(' · ') ||
                    'titular e final não informados'}
                </p>
                <p className="relative mt-2 text-2xl font-bold tabular-nums">{moeda(disponivel)}</p>
                <p className="relative text-xs opacity-80">disponível de {moeda(c.limite_total)}</p>
                <p className="relative mt-1 text-sm font-medium opacity-95">
                  Fatura atual: {moeda(fatura)}
                </p>
                <Progress
                  value={pct}
                  className="relative mt-3 h-2 bg-white/25 [&>div]:bg-white"
                  aria-label={`Limite utilizado: ${moeda(utilizado)} de ${moeda(c.limite_total)}`}
                />
                <p className="relative mt-1 text-xs opacity-90">
                  Utilizado: {moeda(utilizado)} · {diasDoCartao(c)}
                </p>
                <div className="relative mt-2 flex gap-1">
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    className="size-8 text-white hover:bg-white/20 hover:text-white"
                    aria-label={`Editar ${c.nome}`}
                    onClick={() => abrirEdicao(c)}
                  >
                    <Pencil aria-hidden="true" className="size-4" />
                  </Button>
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    className="size-8 text-white hover:bg-white/20 hover:text-white"
                    aria-label={`Excluir ${c.nome}`}
                    onClick={() => setExcluir(c)}
                  >
                    <Trash2 aria-hidden="true" className="size-4" />
                  </Button>
                </div>
              </div>
            )
          })}
        </div>
      )}

      {renderDialogs()}
    </div>
  )
}
