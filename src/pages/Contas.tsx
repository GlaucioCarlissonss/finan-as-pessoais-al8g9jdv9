/* Contas: carteiras manuais (o usuário digita o saldo inicial) com CRUD.
 *
 * PILHA DE PAINÉIS (ordem do dono, 09/12/2026, repetida): "todo número ...
 * seja clicável e abra a tela flutuante com o detalhamento". Nesta tela isso
 * vale para os dois números que existem:
 *   · o SALDO TOTAL (card verde) — nível 1 mostra a composição por conta;
 *   · o SALDO de cada conta — nível 1 mostra como ele se forma (saldo inicial +
 *     entradas pagas − saídas pagas), e cada parcela abre a lista no nível 2,
 *     o lançamento no 3 e a edição no 4.
 * Fechar volta um nível por vez, com a lista de contas intacta atrás.
 * O motor é o mesmo de Início, Lançamentos, Relatórios e Dashboard Financeiro.
 */
import { useMemo, useState } from 'react'
import type { FormEvent } from 'react'
import { type DadosApp, saldoConta } from '@/hooks/useDados'
import { criar, atualizar, remover, type Conta, type Lancamento } from '@/lib/dados'
import { moeda } from '@/lib/format'
import { PilhaInfo, type ItemInfo } from '@/components/PilhaInfo'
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

type Props = { dados: DadosApp }

const VAZIA = { nome: '', saldo_inicial: '', cor: '#0ea5e9' }

/** Lançamentos pagos de uma conta (os únicos que mexem no saldo). */
function pagosDaConta(contaId: string, lancamentos: Lancamento[]): Lancamento[] {
  return lancamentos
    .filter((l) => l.conta_id === contaId && l.pago)
    .sort((a, b) => a.data.localeCompare(b.data))
}

export default function Contas({ dados }: Props) {
  const { contas, lancamentos, recarregar } = dados
  const [aberto, setAberto] = useState(false)
  const [editando, setEditando] = useState<Conta | null>(null)
  const [form, setForm] = useState(VAZIA)
  const [erros, setErros] = useState<{ nome?: string; saldo_inicial?: string }>({})
  const [salvando, setSalvando] = useState(false)
  const [excluir, setExcluir] = useState<Conta | null>(null)
  /* Tela flutuante empilhada: conta cujo saldo está aberto; e o painel do
     saldo total (lista de todas as contas). */
  const [verSaldo, setVerSaldo] = useState<Conta | null>(null)
  const [verTotal, setVerTotal] = useState(false)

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

  async function salvar(ev: FormEvent) {
    ev.preventDefault()
    if (salvando || !validar()) return
    setSalvando(true)
    try {
      const payload = {
        nome: form.nome.trim(),
        saldo_inicial: Number(form.saldo_inicial.replace(',', '.') || 0),
        cor: form.cor,
      }
      if (editando) await atualizar('contas', editando.id, payload)
      else await criar('contas', payload)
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
      await remover('contas', excluir.id)
      setExcluir(null)
      await recarregar()
    } catch {
      setExcluir(null)
    }
  }

  const total = contas.reduce((s, c) => s + saldoConta(c, lancamentos), 0)

  /* Composição de cada conta: saldo inicial, entradas pagas e saídas pagas,
     cada uma com a lista que a forma. É o nível 1 do saldo da conta. */
  const itensDaConta = useMemo<ItemInfo[]>(() => {
    if (!verSaldo) return []
    const pagos = pagosDaConta(verSaldo.id, lancamentos)
    const entradas = pagos.filter((l) => l.tipo === 'receita')
    const saidas = pagos.filter((l) => l.tipo === 'despesa')
    const soma = (ls: Lancamento[]) => ls.reduce((s, l) => s + l.valor, 0)
    const saldo = saldoConta(verSaldo, lancamentos)
    return [
      {
        rotulo: 'Saldo inicial',
        valor: moeda(verSaldo.saldo_inicial || 0),
        nota: 'informado por você no cadastro da conta',
      },
      {
        rotulo: 'Entradas pagas',
        valor: moeda(soma(entradas)),
        cor: 'receita',
        total: soma(entradas),
        lista: entradas,
        modo: 'sem',
        nota: `${entradas.length} lançamento(s) recebido(s) nesta conta`,
      },
      {
        rotulo: 'Saídas pagas',
        valor: `− ${moeda(soma(saidas))}`,
        cor: 'despesa',
        total: -soma(saidas),
        lista: saidas,
        modo: 'com',
        nota: `${saidas.length} lançamento(s) pago(s) nesta conta`,
      },
      {
        rotulo: 'Saldo atual',
        valor: moeda(saldo),
        cor: saldo >= 0 ? 'receita' : 'despesa',
        nota: 'saldo inicial + entradas pagas − saídas pagas',
      },
    ]
  }, [verSaldo, lancamentos])

  /* Composição do total: uma linha por conta, clicável para o detalhe dela. */
  const itensDoTotal = useMemo<ItemInfo[]>(() => {
    const linhas = contas
      .map((c) => ({ conta: c, saldo: saldoConta(c, lancamentos) }))
      .sort((a, b) => b.saldo - a.saldo)
    return [
      ...linhas.map(({ conta, saldo }) => ({
        rotulo: conta.nome,
        valor: moeda(saldo),
        cor: saldo >= 0 ? ('receita' as const) : ('despesa' as const),
        nota: `saldo inicial ${moeda(conta.saldo_inicial || 0)} · ${
          pagosDaConta(conta.id, lancamentos).length
        } lançamento(s) pago(s)`,
        /* Clicar na conta dentro do total abre a lista de lançamentos dela
           (nível 2), mantendo a composição atrás. */
        lista: pagosDaConta(conta.id, lancamentos),
        total: saldo,
        modo: 'com' as const,
        ajuste: conta.saldo_inicial || 0,
        rotuloAbrir: `Ver os lançamentos que formam o saldo de ${conta.nome}`,
      })),
      {
        rotulo: 'Saldo total em contas',
        valor: moeda(total),
        cor: total >= 0 ? ('receita' as const) : ('despesa' as const),
        nota: `${contas.length} conta(s) · só lançamentos pagos`,
      },
    ]
  }, [contas, lancamentos, total])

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

      <KpiTotal valor={total} onAbrir={() => setVerTotal(true)} />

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
            const pagos = pagosDaConta(c.id, lancamentos)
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
                  {/* O SALDO É CLICÁVEL (pedido repetido do dono: todo número abre
                      tela flutuante empilhada). Abre a composição do saldo e, de
                      lá, a lista de cada parcela. */}
                  <button
                    type="button"
                    onClick={() => setVerSaldo(c)}
                    aria-label={`Ver como se forma o saldo de ${c.nome}`}
                    aria-haspopup="dialog"
                    className="w-full rounded-lg text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  >
                    <p className="text-xs text-slate-500">Saldo atual</p>
                    <p
                      className={`text-2xl font-bold tabular-nums ${saldo < 0 ? 'text-rose-600' : 'text-slate-900'}`}
                    >
                      {moeda(saldo)}
                    </p>
                    <p className="mt-1 text-xs text-slate-400">
                      Saldo inicial: {moeda(c.saldo_inicial)} · {pagos.length} lançamento(s) pago(s)
                      · ver detalhamento
                    </p>
                  </button>
                </CardContent>
              </Card>
            )
          })}
        </div>
      )}

      {/* Pilha do SALDO DE UMA CONTA: composição (1) → lista (2) → detalhe (3)
          → edição (4). */}
      <PilhaInfo
        aberta={verSaldo !== null}
        titulo={verSaldo ? `Saldo de ${verSaldo.nome}` : 'Saldo da conta'}
        subtitulo={verSaldo ? 'só lançamentos pagos nesta conta' : undefined}
        itens={itensDaConta}
        rodape="Saldo inicial + entradas pagas − saídas pagas. Toque numa linha com lançamentos para abrir a lista."
        categorias={dados.categorias}
        contas={contas}
        cartoes={dados.cartoes}
        lancamentos={lancamentos}
        onSalvo={recarregar}
        onFechar={() => setVerSaldo(null)}
      />

      {/* Pilha do SALDO TOTAL: composição por conta (1) → lista de uma conta (2). */}
      <PilhaInfo
        aberta={verTotal}
        titulo="Saldo total em contas"
        subtitulo={`${contas.length} conta(s) · só lançamentos pagos`}
        itens={itensDoTotal}
        rodape="Cada conta abre a lista dos lançamentos pagos que formam o saldo dela, com o saldo inicial como ajuste."
        categorias={dados.categorias}
        contas={contas}
        cartoes={dados.cartoes}
        lancamentos={lancamentos}
        onSalvo={recarregar}
        onFechar={() => setVerTotal(false)}
      />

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

function KpiTotal({ valor, onAbrir }: { valor: number; onAbrir: () => void }) {
  return (
    <button
      type="button"
      onClick={onAbrir}
      aria-label="Ver como o saldo total em contas se forma, conta por conta"
      aria-haspopup="dialog"
      className="w-full rounded-xl bg-emerald-500 p-4 text-left text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
    >
      <p className="text-xs font-medium opacity-80">Saldo total em contas · ver detalhamento</p>
      <p className="text-2xl font-bold tabular-nums">{moeda(valor)}</p>
    </button>
  )
}
