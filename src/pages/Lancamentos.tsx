/* Lançamentos: lista filtrável por mês, tipo, categoria, conta/cartão e busca,
   separando efetivados de previstos (futuros). */
import { useMemo, useState } from 'react'
import { type DadosApp } from '@/hooks/useDados'
import { remover, type Lancamento } from '@/lib/dados'
import { moeda, rotuloMes } from '@/lib/format'
import { FabNovo, Kpi, LinhaLancamento } from '@/components/pecas'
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
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { deslocarMes } from '@/lib/format'
import { Plus } from 'lucide-react'

type Props = { dados: DadosApp; mes: string; onMes: (m: string) => void }

export default function Lancamentos({ dados, mes, onMes }: Props) {
  const { lancamentos, categorias, contas, cartoes, recarregar } = dados
  const [tipo, setTipo] = useState<'todos' | 'receita' | 'despesa'>('todos')
  const [categoria, setCategoria] = useState('todas')
  const [destino, setDestino] = useState('todos')
  const [busca, setBusca] = useState('')
  const [modal, setModal] = useState(false)
  const [editando, setEditando] = useState<Lancamento | null>(null)
  const [excluir, setExcluir] = useState<Lancamento | null>(null)
  const [somenteMes, setSomenteMes] = useState(true)

  const filtrados = useMemo(() => {
    const termo = busca.trim().toLowerCase()
    return lancamentos.filter((l) => {
      if (somenteMes && l.data.slice(0, 7) !== mes) return false
      if (tipo !== 'todos' && l.tipo !== tipo) return false
      if (categoria !== 'todas' && l.categoria_id !== categoria) return false
      if (destino !== 'todos') {
        if (destino.startsWith('conta:') && l.conta_id !== destino.slice(6)) return false
        if (destino.startsWith('cartao:') && l.cartao_id !== destino.slice(7)) return false
      }
      if (termo && !`${l.descricao} ${l.tags} ${l.observacao}`.toLowerCase().includes(termo))
        return false
      return true
    })
  }, [lancamentos, busca, tipo, categoria, destino, mes, somenteMes])

  const efetivados = filtrados.filter((l) => l.pago)
  const previstos = filtrados.filter((l) => !l.pago)
  const totalRec = efetivados.filter((l) => l.tipo === 'receita').reduce((s, l) => s + l.valor, 0)
  const totalDesp = efetivados.filter((l) => l.tipo === 'despesa').reduce((s, l) => s + l.valor, 0)

  function abrirNovo() {
    setEditando(null)
    setModal(true)
  }

  async function confirmarExcluir() {
    if (!excluir) return
    try {
      await remover('lancamentos_user', excluir.id)
      setExcluir(null)
      await recarregar()
    } catch {
      setExcluir(null)
    }
  }

  return (
    <div className="space-y-4 p-4">
      <div className="flex items-center justify-between gap-2">
        <h1 className="text-xl font-bold text-slate-900">Lançamentos</h1>
        <Button
          onClick={abrirNovo}
          className="hidden bg-emerald-500 hover:bg-emerald-600 md:inline-flex"
        >
          <Plus aria-hidden="true" /> Novo lançamento
        </Button>
      </div>

      <div className="grid grid-cols-3 gap-3">
        <Kpi titulo="Receitas do período" valor={moeda(totalRec)} destaque="verde" />
        <Kpi titulo="Despesas do período" valor={moeda(totalDesp)} destaque="vermelho" />
        <Kpi
          titulo="Saldo do período"
          valor={moeda(totalRec - totalDesp)}
          destaque={totalRec - totalDesp >= 0 ? 'verde' : 'vermelho'}
        />
      </div>

      <Card className="p-4">
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
          <div className="space-y-1.5">
            <Label htmlFor="f-mes">Mês</Label>
            <div className="flex gap-1">
              <Select
                value={somenteMes ? mes : 'todos'}
                onValueChange={(v) => {
                  if (v === 'todos') setSomenteMes(false)
                  else {
                    setSomenteMes(true)
                    onMes(v)
                  }
                }}
              >
                <SelectTrigger id="f-mes" aria-label="Filtrar por mês">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value={mes}>{rotuloMes(mes)}</SelectItem>
                  <SelectItem value={deslocarMes(mes, -1)}>
                    {rotuloMes(deslocarMes(mes, -1))}
                  </SelectItem>
                  <SelectItem value={deslocarMes(mes, -2)}>
                    {rotuloMes(deslocarMes(mes, -2))}
                  </SelectItem>
                  <SelectItem value="todos">Todos os meses</SelectItem>
                </SelectContent>
              </Select>
            </div>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="f-tipo">Tipo</Label>
            <Select value={tipo} onValueChange={(v) => setTipo(v as typeof tipo)}>
              <SelectTrigger id="f-tipo">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="todos">Todos</SelectItem>
                <SelectItem value="receita">Receitas</SelectItem>
                <SelectItem value="despesa">Despesas</SelectItem>
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="f-cat">Categoria</Label>
            <Select value={categoria} onValueChange={setCategoria}>
              <SelectTrigger id="f-cat">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="todas">Todas</SelectItem>
                {categorias.map((c) => (
                  <SelectItem key={c.id} value={c.id}>
                    {c.nome}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="f-destino">Conta ou cartão</Label>
            <Select value={destino} onValueChange={setDestino}>
              <SelectTrigger id="f-destino">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="todos">Todos</SelectItem>
                {contas.map((c) => (
                  <SelectItem key={c.id} value={`conta:${c.id}`}>
                    {c.nome}
                  </SelectItem>
                ))}
                {cartoes.map((c) => (
                  <SelectItem key={c.id} value={`cartao:${c.id}`}>
                    {c.nome} (cartão)
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="f-busca">Buscar</Label>
            <Input
              id="f-busca"
              type="search"
              enterKeyHint="search"
              value={busca}
              onChange={(e) => setBusca(e.target.value)}
              placeholder="descrição, tag…"
            />
          </div>
        </div>
      </Card>

      <Card>
        <CardContent className="pt-4">
          <h2 className="mb-1 text-sm font-semibold text-slate-700">
            Efetivados <span className="font-normal text-slate-400">({efetivados.length})</span>
          </h2>
          {efetivados.length === 0 ? (
            <p className="py-6 text-center text-sm text-slate-500">
              Nenhum lançamento efetivado com esses filtros.
            </p>
          ) : (
            <ul role="list" className="divide-y divide-slate-100">
              {efetivados.map((l) => (
                <LinhaLancamento
                  key={l.id}
                  l={l}
                  categorias={categorias}
                  contas={contas}
                  cartoes={cartoes}
                  onEditar={(x) => {
                    setEditando(x)
                    setModal(true)
                  }}
                  onExcluir={setExcluir}
                />
              ))}
            </ul>
          )}

          <h2 className="mb-1 mt-6 text-sm font-semibold text-slate-700">
            Previstos / futuros{' '}
            <span className="font-normal text-slate-400">({previstos.length})</span>
          </h2>
          {previstos.length === 0 ? (
            <p className="py-4 text-center text-sm text-slate-500">Nenhum lançamento previsto.</p>
          ) : (
            <ul role="list" className="divide-y divide-slate-100">
              {previstos.map((l) => (
                <LinhaLancamento
                  key={l.id}
                  l={l}
                  categorias={categorias}
                  contas={contas}
                  cartoes={cartoes}
                  onEditar={(x) => {
                    setEditando(x)
                    setModal(true)
                  }}
                  onExcluir={setExcluir}
                />
              ))}
            </ul>
          )}
        </CardContent>
      </Card>

      <FabNovo onClick={abrirNovo} />

      <ModalLancamento
        aberto={modal}
        onAberto={setModal}
        categorias={categorias}
        contas={contas}
        cartoes={cartoes}
        original={editando}
        onSalvo={recarregar}
      />

      <AlertDialog open={Boolean(excluir)} onOpenChange={(v) => !v && setExcluir(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Excluir lançamento?</AlertDialogTitle>
            <AlertDialogDescription>
              {excluir
                ? `"${excluir.descricao || 'Sem descrição'}" (${moeda(excluir.valor)}) será removido definitivamente.`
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
