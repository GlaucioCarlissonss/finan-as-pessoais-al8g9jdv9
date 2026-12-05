/* Diálogo de criar/editar um modelo de lançamento recorrente. */
import { useEffect, useMemo, useState, type FormEvent } from 'react'
import { criarRecorrente, atualizarRecorrente, type Recorrente } from '@/lib/recorrentes'
import type { Categoria, Conta } from '@/lib/dados'
import { hoje } from '@/lib/format'
import { Button } from '@/components/ui/button'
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
import { Switch } from '@/components/ui/switch'
import { Loader2 } from 'lucide-react'
import { cn } from '@/lib/utils'

type Props = {
  aberto: boolean
  onAberto: (v: boolean) => void
  categorias: Categoria[]
  contas: Conta[]
  original?: Recorrente | null
  onSalvo?: () => void
}

type Frequencia = 'semanal' | 'mensal' | 'anual'
const FREQUENCIAS: { valor: Frequencia; rotulo: string }[] = [
  { valor: 'semanal', rotulo: 'Semanal' },
  { valor: 'mensal', rotulo: 'Mensal' },
  { valor: 'anual', rotulo: 'Anual' },
]

type Erros = Partial<Record<'descricao' | 'valor' | 'data' | 'conta', string>>

export function ModalRecorrente({
  aberto,
  onAberto,
  categorias,
  contas,
  original,
  onSalvo,
}: Props) {
  const editando = Boolean(original)
  const [tipo, setTipo] = useState<'receita' | 'despesa'>('despesa')
  const [descricao, setDescricao] = useState('')
  const [valor, setValor] = useState('')
  const [frequencia, setFrequencia] = useState<Frequencia>('mensal')
  const [contaId, setContaId] = useState('')
  const [categoriaId, setCategoriaId] = useState('')
  const [dataInicial, setDataInicial] = useState(hoje())
  const [ativo, setAtivo] = useState(true)
  const [erros, setErros] = useState<Erros>({})
  const [salvando, setSalvando] = useState(false)

  const categoriasDoTipo = useMemo(
    () => categorias.filter((c) => c.tipo === tipo),
    [categorias, tipo],
  )

  useEffect(() => {
    if (!aberto) return
    setErros({})
    if (original) {
      setTipo(original.tipo)
      setDescricao(original.descricao || '')
      setValor(String(original.valor))
      setFrequencia(original.frequencia || 'mensal')
      setContaId(original.conta_id || '')
      setCategoriaId(original.categoria_id || '')
      setDataInicial(original.data_inicial || hoje())
      setAtivo(original.ativo)
    } else {
      setTipo('despesa')
      setDescricao('')
      setValor('')
      setFrequencia('mensal')
      setContaId(contas[0]?.id || '')
      setCategoriaId('')
      setDataInicial(hoje())
      setAtivo(true)
    }
  }, [aberto, original, contas])

  function validar(): boolean {
    const e: Erros = {}
    if (!descricao.trim()) e.descricao = 'Informe uma descrição.'
    const v = Number(valor.replace(',', '.'))
    if (!valor.trim() || !Number.isFinite(v) || v <= 0) e.valor = 'Informe um valor maior que zero.'
    if (!dataInicial) e.data = 'Informe a data inicial.'
    if (!contaId) e.conta = 'Escolha a conta.'
    setErros(e)
    return Object.keys(e).length === 0
  }

  async function salvar(ev: FormEvent) {
    ev.preventDefault()
    if (salvando || !validar()) return
    setSalvando(true)
    const dados = {
      descricao: descricao.trim(),
      valor: Number(valor.replace(',', '.')),
      tipo,
      frequencia,
      data_inicial: dataInicial,
      conta_id: contaId,
      categoria_id: categoriaId,
      ativo,
    }
    try {
      if (editando && original) await atualizarRecorrente(original.id, dados)
      else await criarRecorrente(dados)
      onAberto(false)
      onSalvo?.()
    } catch {
      setErros((p) => ({ ...p, descricao: 'Não foi possível salvar. Tente novamente.' }))
    } finally {
      setSalvando(false)
    }
  }

  return (
    <Dialog open={aberto} onOpenChange={onAberto}>
      <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-md">
        <DialogHeader>
          <DialogTitle>{editando ? 'Editar recorrente' : 'Novo lançamento recorrente'}</DialogTitle>
          <DialogDescription>
            O lançamento é gerado automaticamente na frequência escolhida.
          </DialogDescription>
        </DialogHeader>

        <form noValidate onSubmit={salvar} className="space-y-4">
          <div className="grid grid-cols-2 gap-2" role="group" aria-label="Tipo do recorrente">
            {(['despesa', 'receita'] as const).map((t) => (
              <button
                key={t}
                type="button"
                aria-pressed={tipo === t}
                onClick={() => {
                  setTipo(t)
                  setCategoriaId('')
                }}
                className={cn(
                  'min-h-11 rounded-lg border px-3 text-sm font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                  tipo === t
                    ? t === 'receita'
                      ? 'border-emerald-500 bg-emerald-50 text-emerald-700'
                      : 'border-rose-500 bg-rose-50 text-rose-700'
                    : 'border-slate-200 text-slate-500 hover:bg-slate-50',
                )}
              >
                {t === 'receita' ? 'Receita' : 'Despesa'}
              </button>
            ))}
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="r-desc">Descrição</Label>
            <Input
              id="r-desc"
              value={descricao}
              onChange={(e) => setDescricao(e.target.value)}
              placeholder="Ex.: Aluguel, Netflix, Salário…"
              aria-invalid={Boolean(erros.descricao)}
              required
            />
            {erros.descricao && (
              <p className="text-xs font-medium text-red-600">{erros.descricao}</p>
            )}
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <Label htmlFor="r-valor">Valor (R$)</Label>
              <Input
                id="r-valor"
                inputMode="decimal"
                value={valor}
                onChange={(e) => setValor(e.target.value.replace(/[^\d.,]/g, ''))}
                placeholder="0,00"
                aria-invalid={Boolean(erros.valor)}
                required
              />
              {erros.valor && <p className="text-xs font-medium text-red-600">{erros.valor}</p>}
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="r-frequencia">Frequência</Label>
              <Select value={frequencia} onValueChange={(v) => setFrequencia(v as Frequencia)}>
                <SelectTrigger id="r-frequencia">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {FREQUENCIAS.map((f) => (
                    <SelectItem key={f.valor} value={f.valor}>
                      {f.rotulo}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="r-data">Data inicial</Label>
            <Input
              id="r-data"
              type="date"
              value={dataInicial}
              onChange={(e) => setDataInicial(e.target.value)}
              aria-invalid={Boolean(erros.data)}
              required
            />
            {erros.data && <p className="text-xs font-medium text-red-600">{erros.data}</p>}
            <p className="text-xs text-slate-500">
              Primeira data em que o lançamento deve ser gerado.
            </p>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="r-conta">Conta</Label>
            <Select value={contaId} onValueChange={setContaId}>
              <SelectTrigger id="r-conta" aria-invalid={Boolean(erros.conta)}>
                <SelectValue placeholder="Escolha…" />
              </SelectTrigger>
              <SelectContent>
                {contas.map((c) => (
                  <SelectItem key={c.id} value={c.id}>
                    {c.nome}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            {erros.conta && <p className="text-xs font-medium text-red-600">{erros.conta}</p>}
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="r-categoria">Categoria</Label>
            <Select
              value={categoriaId}
              onValueChange={setCategoriaId}
              disabled={categoriasDoTipo.length === 0}
            >
              <SelectTrigger id="r-categoria">
                <SelectValue placeholder="Sem categoria" />
              </SelectTrigger>
              <SelectContent>
                {categoriasDoTipo.map((c) => (
                  <SelectItem key={c.id} value={c.id}>
                    {c.icone ? c.icone + ' ' : ''}
                    {c.nome}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          <div className="flex items-center justify-between rounded-lg border border-slate-200 px-3 py-2.5">
            <div>
              <Label htmlFor="r-ativo" className="text-sm font-medium">
                Ativo
              </Label>
              <p className="text-xs text-slate-500">Pausado não gera novos lançamentos.</p>
            </div>
            <Switch id="r-ativo" checked={ativo} onCheckedChange={setAtivo} />
          </div>

          {erros.descricao && erros.descricao.startsWith('Não foi') && (
            <p role="alert" className="text-xs font-medium text-red-600">
              {erros.descricao}
            </p>
          )}

          <DialogFooter className="gap-2">
            <Button type="button" variant="outline" onClick={() => onAberto(false)}>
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
  )
}
