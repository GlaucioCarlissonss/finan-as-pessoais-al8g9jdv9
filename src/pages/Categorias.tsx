/* Categorias: CRUD com cor, ícone (emoji) e tipo; subcategorias aninhadas.
 *
 * PILHA DE PAINÉIS (ordem do dono, 09/12/2026): aqui não existe "número": o que
 * existe é o REGISTRO. Então o card inteiro é clicável e abre a FICHA da
 * categoria na pilha única (CamadaDetalhe), com nome, tipo, cor, ícone, pai,
 * quantas subcategorias tem e quantos lançamentos usam a categoria. Dentro da
 * ficha, "Editar" e "Adicionar subcategoria" abrem a camada seguinte; fechar
 * volta para a ficha, e fechar a ficha volta para a lista com tudo intacto.
 *
 * Antes: só havia editar/excluir nos ícones do card. Clicar no card não abria
 * nada — a tela ficou de fora da pilha.
 */
import { useMemo, useState } from 'react'
import type { FormEvent } from 'react'
import { type DadosApp } from '@/hooks/useDados'
import { criar, atualizar, remover, type Categoria } from '@/lib/dados'
import { moeda } from '@/lib/format'
import { Camada } from '@/components/Camada'
import { CamadaDetalhe, type Campo } from '@/components/CamadaDetalhe'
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
import { ChevronRight, Loader2, Pencil, Plus, Trash2 } from 'lucide-react'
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

/** Quantos lançamentos e quanto cada categoria movimenta (pago e previsto). */
type UsoCategoria = { quantidade: number; total: number }

export default function Categorias({ dados }: Props) {
  const { categorias, lancamentos, recarregar } = dados
  const [aberto, setAberto] = useState(false)
  const [editando, setEditando] = useState<Categoria | null>(null)
  const [form, setForm] = useState(VAZIO)
  const [erro, setErro] = useState('')
  const [salvando, setSalvando] = useState(false)
  const [excluir, setExcluir] = useState<Categoria | null>(null)
  /* Pilha: ficha da categoria (nível 1) e lista de subcategorias (nível 2). */
  const [ficha, setFicha] = useState<Categoria | null>(null)
  const [subsAberta, setSubsAberta] = useState(false)

  const principais = categorias.filter((c) => !c.pai_id)
  const subcategorias = new Map<string, Categoria[]>()
  for (const c of categorias) {
    if (c.pai_id) {
      const lista = subcategorias.get(c.pai_id) || []
      lista.push(c)
      subcategorias.set(c.pai_id, lista)
    }
  }

  const uso = useMemo(() => {
    const mapa = new Map<string, UsoCategoria>()
    for (const l of lancamentos) {
      const id = l.categoria_id || 'sem'
      const atual = mapa.get(id) || { quantidade: 0, total: 0 }
      atual.quantidade += 1
      atual.total += l.tipo === 'receita' ? l.valor : -l.valor
      mapa.set(id, atual)
    }
    return mapa
  }, [lancamentos])

  /* A ficha aberta acompanha a versão nova do registro depois de salvar a
     edição, em vez de ficar com o retrato de antes. */
  const fichaAtual = ficha ? categorias.find((c) => c.id === ficha.id) || ficha : null
  const paiDe = (c: Categoria) => categorias.find((x) => x.id === c.pai_id)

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
      setFicha(null)
      await recarregar()
    } catch {
      setExcluir(null)
    }
  }

  const camposDaFicha = useMemo<Campo[]>(() => {
    const c = fichaAtual
    if (!c) return []
    const u = uso.get(c.id) || { quantidade: 0, total: 0 }
    const pai = paiDe(c)
    const subs = subcategorias.get(c.id) || []
    return [
      {
        rotulo: 'Tipo',
        valor: (
          <span
            className={cn(
              'rounded-full px-2 py-0.5 text-xs font-semibold',
              c.tipo === 'receita'
                ? 'bg-emerald-100 text-emerald-700'
                : 'bg-rose-100 text-rose-700',
            )}
          >
            {c.tipo === 'receita' ? 'Receita' : 'Despesa'}
          </span>
        ),
      },
      {
        rotulo: 'Categoria principal',
        valor: pai ? (
          <span className="inline-flex items-center gap-1">
            <span aria-hidden="true">{pai.icone}</span>
            {pai.nome}
          </span>
        ) : (
          'É uma categoria principal'
        ),
        onClick: pai ? () => setFicha(pai) : undefined,
        rotuloAbrir: pai ? `Abrir ${pai.nome}` : undefined,
      },
      {
        rotulo: 'Subcategorias',
        valor:
          subs.length === 0 ? (
            'Nenhuma'
          ) : (
            <span className="inline-flex items-center gap-1">
              {subs.length}
              <span className="truncate text-xs text-slate-400">
                (
                {subs
                  .slice(0, 3)
                  .map((s) => s.nome)
                  .join(', ')}
                {subs.length > 3 ? '…' : ''})
              </span>
            </span>
          ),
        onClick:
          subs.length === 1
            ? () => setFicha(subs[0])
            : subs.length > 1
              ? () => setSubsAberta(true)
              : undefined,
        rotuloAbrir:
          subs.length === 1
            ? `Abrir ${subs[0].nome}`
            : subs.length > 1
              ? 'Ver as subcategorias'
              : undefined,
      },
      {
        rotulo: 'Lançamentos nesta categoria',
        valor: `${u.quantidade}`,
      },
      {
        rotulo: c.tipo === 'receita' ? 'Total recebido e previsto' : 'Total gasto e previsto',
        valor: (
          <span
            className={cn(
              'font-semibold tabular-nums',
              c.tipo === 'receita' ? 'text-emerald-600' : 'text-rose-600',
            )}
          >
            {moeda(Math.abs(u.total))}
          </span>
        ),
      },
      {
        rotulo: 'Editar',
        valor: 'Nome, cor, ícone e categoria principal',
        onClick: () => abrirEdicao(c),
        rotuloAbrir: `Editar ${c.nome}`,
      },
      {
        rotulo: 'Adicionar subcategoria',
        valor: 'Criar uma categoria filha desta',
        onClick: () => abrirNova(c.id),
        rotuloAbrir: `Adicionar subcategoria em ${c.nome}`,
      },
      {
        rotulo: 'Excluir',
        valor: 'Remove a categoria e as subcategorias',
        onClick: () => setExcluir(c),
        rotuloAbrir: `Excluir ${c.nome}`,
      },
    ]
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [fichaAtual, uso, categorias])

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
          {principais.map((c) => {
            const subs = subcategorias.get(c.id) || []
            const u = uso.get(c.id) || { quantidade: 0, total: 0 }
            return (
              <Card key={c.id}>
                <CardContent className="pt-4">
                  <div className="flex items-center gap-3">
                    {/* O card inteiro abre a ficha; os botões de ação ficam fora
                        do botão (botão dentro de botão não é clicável). */}
                    <button
                      type="button"
                      onClick={() => setFicha(c)}
                      aria-label={`Ver detalhes de ${c.nome}`}
                      aria-haspopup="dialog"
                      className="flex min-w-0 flex-1 items-center gap-3 rounded-lg text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                    >
                      <span
                        aria-hidden="true"
                        className="flex size-10 shrink-0 items-center justify-center rounded-full text-lg"
                        style={{ backgroundColor: c.cor + '22' }}
                      >
                        {c.icone || '❓'}
                      </span>
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-sm font-semibold text-slate-900">{c.nome}</p>
                        <p className="truncate text-xs text-slate-500">
                          {c.tipo === 'receita' ? 'Receita' : 'Despesa'}
                          {subs.length > 0 && ` · ${subs.length} subcategoria(s)`}
                          {` · ${u.quantidade} lanç.`}
                        </p>
                      </div>
                      <ChevronRight aria-hidden="true" className="size-4 shrink-0 text-slate-300" />
                    </button>
                    <div className="flex shrink-0 gap-0.5">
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
                  {subs.length > 0 && (
                    <ul role="list" className="mt-2 ml-12 space-y-1">
                      {subs.map((s) => (
                        <li key={s.id}>
                          <button
                            type="button"
                            onClick={() => setFicha(s)}
                            aria-label={`Ver detalhes de ${s.nome}`}
                            aria-haspopup="dialog"
                            className="flex w-full items-center gap-2 rounded px-1 py-0.5 text-left text-sm text-slate-600 hover:bg-slate-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                          >
                            <span
                              aria-hidden="true"
                              className="size-2 shrink-0 rounded-full"
                              style={{ backgroundColor: s.cor }}
                            />
                            <span className="min-w-0 truncate">
                              {s.icone} {s.nome}
                            </span>
                          </button>
                        </li>
                      ))}
                    </ul>
                  )}
                </CardContent>
              </Card>
            )
          })}
        </div>
      )}

      {/* Nível 1 da pilha: a ficha da categoria. */}
      <CamadaDetalhe
        aberta={Boolean(fichaAtual)}
        titulo={fichaAtual?.nome || ''}
        subtitulo={
          fichaAtual && fichaAtual.pai_id
            ? `Subcategoria de ${paiDe(fichaAtual)?.nome || '—'}`
            : 'Categoria principal'
        }
        destaque={
          fichaAtual && (
            <div className="flex items-center gap-3">
              <span
                aria-hidden="true"
                className="flex size-12 items-center justify-center rounded-full text-2xl"
                style={{ backgroundColor: fichaAtual.cor + '22' }}
              >
                {fichaAtual.icone || '❓'}
              </span>
              <div className="min-w-0">
                <p className="break-words text-base font-semibold text-slate-900">
                  {fichaAtual.nome}
                </p>
                <p className="text-xs text-slate-500">
                  {fichaAtual.tipo === 'receita' ? 'Receita' : 'Despesa'} · cor{' '}
                  <span
                    className="inline-block size-2.5 rounded-full align-middle"
                    style={{ backgroundColor: fichaAtual.cor }}
                  />
                </p>
              </div>
            </div>
          )
        }
        campos={camposDaFicha}
        nota="Os totais somam lançamentos pagos e previstos desta categoria. Para ver os lançamentos um a um, use Lançamentos com o filtro de categoria."
        onFechar={() => setFicha(null)}
      />

      {/* Nível 2: as subcategorias da categoria da ficha. Cada uma abre a ficha
          dela (nível 3); fechar volta para a lista de subcategorias. */}
      {subsAberta && (
        <Camada
          profundidade={2}
          titulo={`Subcategorias de ${fichaAtual?.nome || ''}`}
          subtitulo={`${(fichaAtual && subcategorias.get(fichaAtual.id)?.length) || 0} subcategoria(s)`}
          rotuloVoltar="Voltar para a categoria"
          onFechar={() => setSubsAberta(false)}
          className="sm:max-w-md"
        >
          <ul role="list" className="divide-y divide-slate-100">
            {((fichaAtual && subcategorias.get(fichaAtual.id)) || []).map((s) => (
              <li key={s.id}>
                <button
                  type="button"
                  onClick={() => {
                    setSubsAberta(false)
                    setFicha(s)
                  }}
                  aria-label={`Ver detalhes de ${s.nome}`}
                  aria-haspopup="dialog"
                  className="flex w-full items-center gap-3 rounded-lg px-1 py-2.5 text-left hover:bg-slate-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  <span
                    aria-hidden="true"
                    className="flex size-8 shrink-0 items-center justify-center rounded-full text-base"
                    style={{ backgroundColor: s.cor + '22' }}
                  >
                    {s.icone || '❓'}
                  </span>
                  <span className="min-w-0 flex-1 truncate text-sm font-medium text-slate-900">
                    {s.nome}
                  </span>
                  <ChevronRight aria-hidden="true" className="size-4 shrink-0 text-slate-300" />
                </button>
              </li>
            ))}
          </ul>
        </Camada>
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
