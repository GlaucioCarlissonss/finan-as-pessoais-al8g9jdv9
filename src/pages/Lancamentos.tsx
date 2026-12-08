/* Lançamentos: tabela filtrável por mês, tipo, categoria, conta/cartão e busca,
   separando efetivados de previstos (futuros).

   Pedido do dono (08/12/2026): a lista não mostrava o dia da compra, qual
   parcela era aquela nem o valor cheio da compra. Agora são colunas:

     Data do consumo | Descrição | Categoria | Destino | Parcela | Valor total | Valor

   No celular a tabela continua sendo tabela, com rolagem horizontal: esconder
   a coluna de parcela era justamente o defeito reclamado. */
import { useMemo, useState } from 'react'
import { type DadosApp } from '@/hooks/useDados'
import { remover, type Lancamento } from '@/lib/dados'
import { moeda, rotuloData, rotuloMes } from '@/lib/format'
import { diaDoConsumo, textoParcela, valorTotalCompra } from '@/lib/competencia'
import { mesFatura } from '@/lib/fatura'
import { FabNovo, Kpi, nomeCategoria, nomeDestino } from '@/components/pecas'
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
import { cn } from '@/lib/utils'
import { Pencil, Plus, Trash2 } from 'lucide-react'

type Props = { dados: DadosApp; mes: string; onMes: (m: string) => void }

type LinhaProps = {
  l: Lancamento
  dados: DadosApp
  onEditar: (l: Lancamento) => void
  onExcluir: (l: Lancamento) => void
}

function LinhaTabela({ l, dados, onEditar, onExcluir }: LinhaProps) {
  const cat = nomeCategoria(l, dados.categorias)
  const parcela = textoParcela(l.parcela_num, l.parcela_total)
  const totalCompra = valorTotalCompra(l)
  return (
    <tr className="border-t border-slate-100 align-top">
      <td className="whitespace-nowrap py-2.5 pr-3 tabular-nums text-slate-600">
        {rotuloData(diaDoConsumo(l))}
      </td>
      <td className="min-w-[12rem] py-2.5 pr-3">
        <span className="text-sm font-medium text-slate-900">{l.descricao || cat.nome}</span>
        {!l.pago && (
          <span className="ml-2 rounded bg-amber-100 px-1.5 py-0.5 text-[10px] font-semibold text-amber-700">
            previsto
          </span>
        )}
        {l.tags && (
          <span className="block truncate text-xs text-slate-400">
            {l.tags
              .split(',')
              .map((t) => '#' + t.trim())
              .join(' ')}
          </span>
        )}
      </td>
      <td className="whitespace-nowrap py-2.5 pr-3 text-sm text-slate-600">
        <span aria-hidden="true" className="mr-1">
          {cat.icone}
        </span>
        {cat.nome}
      </td>
      <td className="whitespace-nowrap py-2.5 pr-3 text-sm text-slate-600">
        {nomeDestino(l, dados.contas, dados.cartoes)}
        {l.cartao_id && (
          <span className="block text-xs text-slate-400">fatura {rotuloMes(mesFatura(l))}</span>
        )}
      </td>
      <td className="whitespace-nowrap py-2.5 pr-3 text-sm tabular-nums text-slate-600">
        {parcela ? (
          parcela
        ) : (
          <span className="text-slate-300" aria-label="compra à vista">
            —
          </span>
        )}
      </td>
      <td className="whitespace-nowrap py-2.5 pr-3 text-right text-sm tabular-nums text-slate-600">
        {totalCompra > 0 ? (
          moeda(totalCompra)
        ) : (
          <span className="text-slate-300" aria-label="sem valor total">
            —
          </span>
        )}
      </td>
      <td
        className={cn(
          'whitespace-nowrap py-2.5 pr-1 text-right text-sm font-semibold tabular-nums',
          l.tipo === 'receita' ? 'text-emerald-600' : 'text-rose-600',
        )}
      >
        {l.tipo === 'receita' ? '+' : '−'} {moeda(l.valor)}
      </td>
      <td className="whitespace-nowrap py-1.5 pl-1">
        <div className="flex justify-end gap-0.5">
          <Button
            variant="ghost"
            size="icon"
            className="size-8"
            aria-label={`Editar ${l.descricao || cat.nome}`}
            onClick={() => onEditar(l)}
          >
            <Pencil aria-hidden="true" className="size-4 text-slate-400" />
          </Button>
          <Button
            variant="ghost"
            size="icon"
            className="size-8"
            aria-label={`Excluir ${l.descricao || cat.nome}`}
            onClick={() => onExcluir(l)}
          >
            <Trash2 aria-hidden="true" className="size-4 text-slate-400" />
          </Button>
        </div>
      </td>
    </tr>
  )
}

function Tabela({
  lista,
  vazio,
  dados,
  onEditar,
  onExcluir,
}: {
  lista: Lancamento[]
  vazio: string
  dados: DadosApp
  onEditar: (l: Lancamento) => void
  onExcluir: (l: Lancamento) => void
}) {
  if (lista.length === 0) {
    return <p className="py-6 text-center text-sm text-slate-500">{vazio}</p>
  }
  return (
    <div className="-mx-4 overflow-x-auto px-4 sm:mx-0 sm:px-0">
      <table className="w-full min-w-[52rem] border-collapse text-left">
        <thead>
          <tr className="text-xs font-medium text-slate-500">
            <th scope="col" className="py-1.5 pr-3 font-medium">
              Data do consumo
            </th>
            <th scope="col" className="py-1.5 pr-3 font-medium">
              Descrição
            </th>
            <th scope="col" className="py-1.5 pr-3 font-medium">
              Categoria
            </th>
            <th scope="col" className="py-1.5 pr-3 font-medium">
              Conta ou cartão
            </th>
            <th scope="col" className="py-1.5 pr-3 font-medium">
              Parcela
            </th>
            <th scope="col" className="py-1.5 pr-3 text-right font-medium">
              Valor total
            </th>
            <th scope="col" className="py-1.5 pr-1 text-right font-medium">
              Valor
            </th>
            <th scope="col" className="py-1.5 pl-1 text-right font-medium">
              <span className="sr-only">Ações</span>
            </th>
          </tr>
        </thead>
        <tbody>
          {lista.map((l) => (
            <LinhaTabela key={l.id} l={l} dados={dados} onEditar={onEditar} onExcluir={onExcluir} />
          ))}
        </tbody>
      </table>
    </div>
  )
}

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
            <Label htmlFor="f-mes">Mês (competência)</Label>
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
                <SelectTrigger id="f-mes" aria-label="Filtrar por mês de competência">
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
        <p className="mt-3 text-xs text-slate-500">
          O mês do filtro é o da <strong>competência</strong> (a fatura em que o lançamento cai). O
          dia real da compra aparece na coluna “Data do consumo”.
        </p>
      </Card>

      <Card>
        <CardContent className="pt-4">
          <h2 className="mb-1 text-sm font-semibold text-slate-700">
            Efetivados <span className="font-normal text-slate-400">({efetivados.length})</span>
          </h2>
          <Tabela
            lista={efetivados}
            vazio="Nenhum lançamento efetivado com esses filtros."
            dados={dados}
            onEditar={(x) => {
              setEditando(x)
              setModal(true)
            }}
            onExcluir={setExcluir}
          />

          <h2 className="mb-1 mt-6 text-sm font-semibold text-slate-700">
            Previstos / futuros{' '}
            <span className="font-normal text-slate-400">({previstos.length})</span>
          </h2>
          <Tabela
            lista={previstos}
            vazio="Nenhum lançamento previsto."
            dados={dados}
            onEditar={(x) => {
              setEditando(x)
              setModal(true)
            }}
            onExcluir={setExcluir}
          />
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
        lancamentos={lancamentos}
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
