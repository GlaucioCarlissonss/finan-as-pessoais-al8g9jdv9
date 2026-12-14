/* Lançamentos: tabela filtrável por mês, tipo, categoria, conta/cartão e busca,
   separando efetivados de previstos (futuros).

   Pedido do dono (08/12/2026), primeira rodada: a lista não mostrava o dia da
   compra, qual parcela era aquela nem o valor cheio da compra. Passou a ter as
   colunas: Data do consumo | Descrição | Categoria | Destino | Parcela | Valor
   total | Valor.

   Segunda rodada (mesmo dia): "no mobile fica muito distante, eu tenho que
   ficar puxando" -> no celular é LISTA DE CARTÕES (nada de rolagem lateral) e
   cada cabeçalho ordena.

   Terceira rodada (o print dele com 5 cartões idênticos de R$ 273,00 todos
   mostrando só "Sem categoria / Cartão Itaú / 01 dez 26 / Anexo -"):
   a lista mobile ESCONDIA a compra. Agora, no celular, a descrição original
   aparece INTEIRA (sem `truncate`, quebrando linha) e a parcela vem escrita
   "N de M" com a barra de pontos. Cinco parcelas iguais deixam de ser
   indistinguíveis.

   TELA FLUTUANTE EMPILHADA (pedido do dono): clicar na linha abre o detalhe
   POR CIMA da lista (nível 2), e de lá "Editar" abre o modal por cima do
   detalhe (nível 3). Fechar volta um nível, nunca para a tela inicial.
   Os botões de editar/excluir de cada linha continuam existindo e fazem o que
   faziam antes (não são mais o único caminho para o detalhe).

   CORREÇÃO DE 13/12/2026 (tela em BRANCO): `listaSelecionada`,
   `doDestinoEmAberto` e `rotuloDestino` liam `filtrados` ANTES de ele ser
   declarado (const, TDZ) — ReferenceError e a árvore do React desmontava:
   div#root vazio, 17 caracteres no body. Não aparecia no build porque build
   verde não executa a página. Os três blocos desceram para depois de
   `filtrados`. Na mesma revisão foram declarados `saldoRealizado`, `criterio`
   e `efeitoPrevisto`, que os cards usavam e nunca existiam.

   MARCAÇÃO PAGA/RECEBIDA (pedido do dono, 14/12/2026): "o botão conforme a da
   tela de editar lançamento ativando ou desativando o recebimento/pagamento do
   lançamento em questão, e também no topo de cada lista apresentar múltiplas
   seleção para ativar e desativar o recebimento e grava a data e hora na tela
   de logs".
     · cada linha (cartão do celular e tabela larga) tem o MESMO `Switch` da
       tela de edição: ligado = efetivado, desligado = previsto;
     · o topo da lista tem a seleção múltipla, que marca E desmarca em massa;
     · toda marcação passa por `marcarPago()`, que grava o lançamento e a trilha
       em `logs_financeiro` (usuário, lançamento, ação, data e hora).

   O cartão do celular também ganhou checkbox: até 14/12/2026 ele tinha ZERO,
   porque a seleção só existia na tabela larga, escondida no telefone.
*/
import { useMemo, useState } from 'react'
import { type DadosApp } from '@/hooks/useDados'
import { remover, marcarPago, type Lancamento } from '@/lib/dados'
import { moeda, rotuloData, rotuloMes } from '@/lib/format'
import { diaDoConsumo, textoParcela, valorTotalCompra } from '@/lib/competencia'
import { mesFatura } from '@/lib/fatura'
import { FabNovo, Kpi, nomeCategoria, nomeDestino } from '@/components/pecas'
/* Tabela de tela larga (pedido do dono, 09/12/2026): largura de coluna
   decidida por <colgroup>, dinheiro e ações ancorados à direita, descrição
   absorvendo a sobra. Sem isso a coluna "Conta ou cartão" alargava pelo texto
   mais longo e empurrava Valor/Ações, sobrando branco à esquerda. */
import { Colunas, TABELA_LARGA, CELULA_NUMERO } from '@/components/Tabela'
import { resumoPeriodo, rotuloCriterio, despesasLiquidas } from '@/lib/ajustes'
import { ModalLancamento } from '@/components/ModalLancamento'
import { DetalheLancamento } from '@/components/DetalheLancamento'
import { BarraParcela } from '@/components/BarraParcela'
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
import {
  ArrowDown,
  ArrowUp,
  ChevronsUpDown,
  Download,
  FileSpreadsheet,
  Pencil,
  Plus,
  Trash2,
  Upload,
  X,
} from 'lucide-react'
import { baixarPlanilha, planilhaExportacao } from '@/lib/planilha'
import { DialogoImportacao } from '@/components/DialogoImportacao'
import { SwitchPago } from '@/components/MarcacaoPago'
import { Switch } from '@/components/ui/switch'

type Props = { dados: DadosApp; mes: string; onMes: (m: string) => void; podeEditar?: boolean }

type Coluna = 'consumo' | 'descricao' | 'categoria' | 'destino' | 'parcela' | 'total' | 'valor'
type Ordem = { coluna: Coluna; desc: boolean }

type LinhaProps = {
  l: Lancamento
  dados: DadosApp
  onEditar: (l: Lancamento) => void
  onExcluir: (l: Lancamento) => void
  onAbrir: (l: Lancamento) => void
  podeEditar: boolean
  /* Marcação em lote (pedido do dono, 13/12/2026): "recebido, selecionar várias
     ou marcar como pago de todos de um determinado cartão". */
  selecionado?: boolean
  onSelecionar?: (id: string) => void
  /* Liga/desliga o pago/recebido com o MESMO controle da tela de edição
     (pedido do dono, 14/12/2026: "o botão conforme a da tela de editar
     lançamento ativando ou desativando o recebimento/pagamento"). */
  onAlternarPago?: (l: Lancamento, pago: boolean) => void
}

/** Valor de ordenação de cada coluna. Texto vai em minúsculo sem acento. */
function chaveOrdenacao(l: Lancamento, coluna: Coluna, dados: DadosApp): string | number {
  const semAcento = (s: string) =>
    s
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
  switch (coluna) {
    case 'consumo':
      return diaDoConsumo(l) || '0000-00-00'
    case 'descricao':
      return semAcento(l.descricao || '')
    case 'categoria':
      return semAcento(nomeCategoria(l, dados.categorias).nome)
    case 'destino':
      return semAcento(nomeDestino(l, dados.contas, dados.cartoes))
    case 'parcela':
      return l.parcela_num ?? 9999
    case 'total':
      return valorTotalCompra(l)
    case 'valor':
      /* Revisão de 08/12: era `receita ? -valor : valor`, e a receita de
         R$ 100 vinha antes da despesa de R$ 900 na crescente. Agora a chave é o
         valor COM sinal: despesa negativa, receita positiva. */
      return l.tipo === 'receita' ? l.valor : -l.valor
    default:
      return 0
  }
}

function CelulaAcoes({
  l,
  cat,
  onEditar,
  onExcluir,
  podeEditar,
}: {
  l: Lancamento
  cat: { nome: string }
  onEditar: (l: Lancamento) => void
  onExcluir: (l: Lancamento) => void
  podeEditar: boolean
}) {
  if (!podeEditar) return null
  return (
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
  )
}

/** Celular: um cartão por lançamento. Nada de rolagem lateral, nada truncado. */
function CartaoLinha({
  l,
  dados,
  onEditar,
  onExcluir,
  onAbrir,
  podeEditar,
  selecionado = false,
  onSelecionar,
  onAlternarPago,
}: LinhaProps) {
  const cat = nomeCategoria(l, dados.categorias)
  const parcela = textoParcela(l.parcela_num, l.parcela_total)
  const totalCompra = valorTotalCompra(l)
  return (
    <li
      className={cn(
        'rounded-xl border bg-white p-3',
        selecionado ? 'border-emerald-300 bg-emerald-50/40' : 'border-slate-200',
      )}
    >
      {/* A linha inteira abre o detalhe empilhado; os botões de ação ficam
          fora do botão (botão dentro de botão não é clicável). */}
      <button
        type="button"
        onClick={() => onAbrir(l)}
        aria-label={`Ver detalhes de ${l.descricao || cat.nome}`}
        aria-haspopup="dialog"
        className="w-full text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
      >
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0">
            {/* Descrição original INTEIRA: o print do dono mostrava a compra
                escondida atrás de um texto truncado. */}
            <p className="break-words text-sm font-medium text-slate-900">
              {l.descricao || cat.nome}
            </p>
            <p className="mt-0.5 text-xs text-slate-500">
              {rotuloData(diaDoConsumo(l))} · {cat.icone} {cat.nome}
            </p>
          </div>
          <p
            className={cn(
              'shrink-0 text-sm font-semibold tabular-nums',
              l.tipo === 'receita' ? 'text-emerald-600' : 'text-rose-600',
            )}
          >
            {l.tipo === 'receita' ? '+' : '−'} {moeda(l.valor)}
          </p>
        </div>

        <dl className="mt-2 grid grid-cols-2 gap-x-3 gap-y-1 text-xs">
          <div className="col-span-2 flex items-baseline gap-1">
            <dt className="text-slate-400">Destino</dt>
            <dd className="min-w-0 truncate text-slate-600">
              {nomeDestino(l, dados.contas, dados.cartoes)}
              {l.cartao_id && (
                <span className="text-slate-400"> · fatura {rotuloMes(mesFatura(l))}</span>
              )}
            </dd>
          </div>
          <div className="flex items-baseline gap-1">
            <dt className="text-slate-400">Parcela</dt>
            <dd className="tabular-nums text-slate-600">
              {parcela ? (
                <span className="inline-flex flex-col gap-1">
                  <span>{parcela}</span>
                  <BarraParcela num={l.parcela_num} total={l.parcela_total} />
                </span>
              ) : (
                'à vista'
              )}
            </dd>
          </div>
          <div className="flex items-baseline gap-1">
            <dt className="text-slate-400">Total</dt>
            <dd className="tabular-nums text-slate-600">
              {totalCompra > 0 ? moeda(totalCompra) : '—'}
            </dd>
          </div>
        </dl>
      </button>

      <div className="mt-2 flex items-center justify-between gap-2">
        <div className="min-w-0">
          {!l.pago && (
            <span className="rounded bg-amber-100 px-1.5 py-0.5 text-[10px] font-semibold text-amber-700">
              previsto
            </span>
          )}
          {l.tags && (
            <span className="ml-1 truncate text-[10px] text-slate-400">
              {l.tags
                .split(',')
                .map((t) => '#' + t.trim())
                .join(' ')}
            </span>
          )}
        </div>
        <div className="flex shrink-0 items-center gap-1">
          {/* MARCAÇÃO NO CELULAR (defeito medido 14/12/2026): o cartão tinha
              ZERO checkboxes — a seleção múltipla e a barra de lote só existiam
              na tabela de tela larga, que fica escondida no telefone. Quem usa
              o app no celular (o dono) não conseguia marcar nada. */}
          {onSelecionar && (
            <input
              type="checkbox"
              className="size-5 accent-emerald-600"
              checked={selecionado}
              onChange={() => onSelecionar(l.id)}
              aria-label={`Selecionar ${l.descricao || cat.nome} para marcar como ${
                l.tipo === 'receita' ? 'recebido' : 'pago'
              }`}
            />
          )}
          {/* O MESMO switch da tela de edição: ligado = efetivado,
              desligado = previsto. Sempre com o rótulo do tipo. */}
          {onAlternarPago && (
            <label className="flex items-center gap-1.5 text-xs text-slate-600">
              <span className="font-medium">{l.tipo === 'receita' ? 'Recebido' : 'Pago'}</span>
              <Switch
                checked={Boolean(l.pago)}
                onCheckedChange={(v) => onAlternarPago(l, v)}
                aria-label={`${l.tipo === 'receita' ? 'Recebido' : 'Pago'} de ${
                  l.descricao || cat.nome
                }`}
              />
            </label>
          )}
          <CelulaAcoes
            l={l}
            cat={cat}
            onEditar={onEditar}
            onExcluir={onExcluir}
            podeEditar={podeEditar}
          />
        </div>
      </div>
    </li>
  )
}

function BotaoColuna({
  coluna,
  rotulo,
  ordem,
  onOrdenar,
  alinharDireita,
  className,
}: {
  coluna: Coluna
  rotulo: string
  ordem: Ordem
  onOrdenar: (c: Coluna) => void
  alinharDireita?: boolean
  className?: string
}) {
  const ativa = ordem.coluna === coluna
  const Icone = !ativa ? ChevronsUpDown : ordem.desc ? ArrowDown : ArrowUp
  return (
    <th
      scope="col"
      className={cn('py-1.5 pr-3 font-medium', alinharDireita && 'text-right', className)}
      aria-sort={ativa ? (ordem.desc ? 'descending' : 'ascending') : 'none'}
    >
      <button
        type="button"
        onClick={() => onOrdenar(coluna)}
        className={cn(
          'inline-flex max-w-full items-center gap-1 rounded px-1 py-0.5 hover:text-[#1E2A4A] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
          ativa && 'text-[#1E2A4A]',
          alinharDireita && 'flex-row-reverse',
        )}
        title={`Ordenar por ${rotulo}`}
      >
        <span className="truncate">{rotulo}</span>
        <Icone aria-hidden="true" className={cn('size-3', ativa ? 'opacity-100' : 'opacity-40')} />
      </button>
    </th>
  )
}

function LinhaTabela({
  l,
  dados,
  onEditar,
  onExcluir,
  onAbrir,
  podeEditar,
  selecionado = false,
  onSelecionar,
  onAlternarPago,
}: LinhaProps) {
  const cat = nomeCategoria(l, dados.categorias)
  const parcela = textoParcela(l.parcela_num, l.parcela_total)
  const totalCompra = valorTotalCompra(l)
  const destino = nomeDestino(l, dados.contas, dados.cartoes)
  return (
    <tr className={cn('border-t border-slate-100 align-top', selecionado && 'bg-emerald-50/60')}>
      {onSelecionar && (
        <td className="py-2.5 pl-1 pr-1">
          <input
            type="checkbox"
            className="size-4 accent-emerald-600"
            checked={selecionado}
            onChange={() => onSelecionar(l.id)}
            aria-label={`Selecionar ${l.descricao || cat.nome} para marcar como ${
              l.tipo === 'receita' ? 'recebido' : 'pago'
            }`}
          />
        </td>
      )}
      <td className="hidden lg:table-cell whitespace-nowrap py-2.5 pr-3 tabular-nums text-slate-600">
        {rotuloData(diaDoConsumo(l))}
      </td>
      {/* Descrição absorve a sobra da largura: é a única coluna sem largura
          declarada no <colgroup>. Corta com reticências e mostra o texto
          inteiro no title — antes ela empurrava as colunas de dinheiro. */}
      <td className="min-w-0 py-2.5 pr-3">
        <button
          type="button"
          onClick={() => onAbrir(l)}
          aria-label={`Ver detalhes de ${l.descricao || cat.nome}`}
          aria-haspopup="dialog"
          title={l.descricao || cat.nome}
          className="block w-full truncate text-left text-sm font-medium text-slate-900 hover:text-emerald-700 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          {l.descricao || cat.nome}
        </button>
        {!l.pago && (
          <span className="mr-1 rounded bg-amber-100 px-1.5 py-0.5 text-[10px] font-semibold text-amber-700">
            previsto
          </span>
        )}
        {l.tags && (
          <span className="block truncate text-xs text-slate-400" title={l.tags}>
            {l.tags
              .split(',')
              .map((t) => '#' + t.trim())
              .join(' ')}
          </span>
        )}
      </td>
      <td className="hidden lg:table-cell py-2.5 pr-3 text-sm text-slate-600">
        <span className="flex min-w-0 items-center gap-1" title={cat.nome}>
          <span aria-hidden="true" className="shrink-0">
            {cat.icone}
          </span>
          <span className="min-w-0 truncate">{cat.nome}</span>
        </span>
      </td>
      <td className="min-w-0 py-2.5 pr-3 text-sm text-slate-600">
        <span className="block truncate" title={destino}>
          {destino}
        </span>
        {l.cartao_id && (
          <span className="block truncate text-xs text-slate-400">
            fatura {rotuloMes(mesFatura(l))}
          </span>
        )}
      </td>
      <td className="hidden lg:table-cell whitespace-nowrap py-2.5 pr-3 text-sm tabular-nums text-slate-600">
        {parcela ? (
          parcela
        ) : (
          <span className="text-slate-300" aria-label="compra à vista">
            —
          </span>
        )}
      </td>
      <td className={`${CELULA_NUMERO} hidden xl:table-cell py-2.5 pr-3 text-sm text-slate-600`}>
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
          `${CELULA_NUMERO} py-2.5 pr-1 text-sm font-semibold`,
          l.tipo === 'receita' ? 'text-emerald-600' : 'text-rose-600',
        )}
      >
        {l.tipo === 'receita' ? '+' : '−'} {moeda(l.valor)}
      </td>
      <td className="whitespace-nowrap py-1.5 pl-1 text-right">
        <div className="flex items-center justify-end gap-1">
          {onAlternarPago && (
            <Switch
              checked={Boolean(l.pago)}
              onCheckedChange={(v) => onAlternarPago(l, v)}
              aria-label={`${l.tipo === 'receita' ? 'Recebido' : 'Pago'} de ${
                l.descricao || cat.nome
              }`}
            />
          )}
          <CelulaAcoes
            l={l}
            cat={cat}
            onEditar={onEditar}
            onExcluir={onExcluir}
            podeEditar={podeEditar}
          />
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
  onAbrir,
  podeEditar,
  selecionados,
  onSelecionar,
  onAlternarPago,
}: {
  lista: Lancamento[]
  vazio: string
  dados: DadosApp
  onEditar: (l: Lancamento) => void
  onExcluir: (l: Lancamento) => void
  onAbrir: (l: Lancamento) => void
  podeEditar: boolean
  selecionados?: Set<string>
  onSelecionar?: (id: string) => void
  onAlternarPago?: (l: Lancamento, pago: boolean) => void
}) {
  const [ordem, setOrdem] = useState<Ordem>({ coluna: 'consumo', desc: false })

  const ordenada = useMemo(() => {
    const copia = [...lista]
    copia.sort((a, b) => {
      const ka = chaveOrdenacao(a, ordem.coluna, dados)
      const kb = chaveOrdenacao(b, ordem.coluna, dados)
      let r: number
      if (typeof ka === 'number' && typeof kb === 'number') r = ka - kb
      else r = String(ka).localeCompare(String(kb), 'pt-BR')
      return ordem.desc ? -r : r
    })
    return copia
  }, [lista, ordem, dados])

  function ordenar(c: Coluna) {
    setOrdem((o) => (o.coluna === c ? { coluna: c, desc: !o.desc } : { coluna: c, desc: false }))
  }

  if (lista.length === 0) {
    return <p className="py-6 text-center text-sm text-slate-500">{vazio}</p>
  }

  return (
    <>
      <ul role="list" className="space-y-2 md:hidden">
        {ordenada.map((l) => (
          <CartaoLinha
            key={l.id}
            l={l}
            dados={dados}
            onEditar={onEditar}
            onExcluir={onExcluir}
            onAbrir={onAbrir}
            podeEditar={podeEditar}
            selecionado={selecionados?.has(l.id) ?? false}
            onSelecionar={onSelecionar}
            onAlternarPago={onAlternarPago}
          />
        ))}
      </ul>

      <div className="hidden md:block">
        {/* Larguras DECIDIDAS (table-layout: fixed). A descrição é a única sem
            largura: absorve a sobra. Dinheiro e ações sempre à direita. */}
        <table className={TABELA_LARGA}>
          <Colunas
            larguras={[
              onSelecionar ? '3%' : undefined,
              { width: '9%', oculta: 'hidden lg:table-column' },
              undefined,
              { width: '13%', oculta: 'hidden lg:table-column' },
              { width: '15%' },
              { width: '8%', oculta: 'hidden lg:table-column' },
              { width: '11%', oculta: 'hidden xl:table-column' },
              '12%',
              '8%',
            ]}
          />
          <thead>
            <tr className="text-xs font-medium text-slate-500">
              {onSelecionar && (
                <th scope="col" className="py-1.5 pl-1">
                  <span className="sr-only">Selecionar</span>
                </th>
              )}
              <BotaoColuna
                coluna="consumo"
                rotulo="Data do consumo"
                ordem={ordem}
                onOrdenar={ordenar}
                className="hidden lg:table-cell"
              />
              <BotaoColuna
                coluna="descricao"
                rotulo="Descrição"
                ordem={ordem}
                onOrdenar={ordenar}
              />
              <BotaoColuna
                coluna="categoria"
                rotulo="Categoria"
                ordem={ordem}
                onOrdenar={ordenar}
                className="hidden lg:table-cell"
              />
              <BotaoColuna
                coluna="destino"
                rotulo="Conta ou cartão"
                ordem={ordem}
                onOrdenar={ordenar}
              />
              <BotaoColuna
                coluna="parcela"
                rotulo="Parcela"
                ordem={ordem}
                onOrdenar={ordenar}
                className="hidden lg:table-cell"
              />
              <BotaoColuna
                coluna="total"
                rotulo="Valor total"
                ordem={ordem}
                onOrdenar={ordenar}
                alinharDireita
                className="hidden xl:table-cell"
              />
              <BotaoColuna
                coluna="valor"
                rotulo="Valor"
                ordem={ordem}
                onOrdenar={ordenar}
                alinharDireita
              />
              <th scope="col" className="py-1.5 pl-1 text-right font-medium">
                <span className="sr-only">Ações</span>
              </th>
            </tr>
          </thead>
          <tbody>
            {ordenada.map((l) => (
              <LinhaTabela
                key={l.id}
                l={l}
                dados={dados}
                onEditar={onEditar}
                onExcluir={onExcluir}
                onAbrir={onAbrir}
                podeEditar={podeEditar}
                selecionado={selecionados?.has(l.id) ?? false}
                onSelecionar={onSelecionar}
                onAlternarPago={onAlternarPago}
              />
            ))}
          </tbody>
        </table>
      </div>
    </>
  )
}

export default function Lancamentos({ dados, mes, onMes, podeEditar = true }: Props) {
  const { lancamentos, categorias, contas, cartoes, recarregar } = dados
  const [tipo, setTipo] = useState<'todos' | 'receita' | 'despesa'>('todos')
  const [categoria, setCategoria] = useState('todas')
  const [destino, setDestino] = useState('todos')
  const [busca, setBusca] = useState('')
  const [modal, setModal] = useState(false)
  const [editando, setEditando] = useState<Lancamento | null>(null)
  const [excluir, setExcluir] = useState<Lancamento | null>(null)
  const [somenteMes, setSomenteMes] = useState(true)
  /* Detalhe empilhado (nível 2) por cima da lista desta tela. */
  const [detalhe, setDetalhe] = useState<Lancamento | null>(null)
  /* Exportar/Importar (pedido do dono, 11/12/2026). */
  const [importacao, setImportacao] = useState(false)
  const [menuMobile, setMenuMobile] = useState(false)

  /* MARCAÇÃO EM LOTE (pedido do dono, 13/12/2026): "opção de recebido,
     selecionar várias ou marcar como pago de todos de um determinado cartão,
     pra não ir lançamento por lançamento". */
  const [selecionados, setSelecionados] = useState<Set<string>>(new Set())
  const [confirmarLote, setConfirmarLote] = useState<null | {
    lista: Lancamento[]
    rotulo: string
  }>(null)
  const [aplicando, setAplicando] = useState(false)
  const [avisoLote, setAvisoLote] = useState('')

  function alternarSelecao(id: string) {
    setSelecionados((atual) => {
      const novo = new Set(atual)
      if (novo.has(id)) novo.delete(id)
      else novo.add(id)
      return novo
    })
  }

  /* MARCAÇÃO INDIVIDUAL pelo switch (pedido do dono, 14/12/2026): liga e
     desliga o pago/recebido, igual à tela de edição, e grava a trilha nos dois
     sentidos. A falha aparece na tela, nunca em silêncio. */
  async function alternarPagoUm(l: Lancamento, pago: boolean) {
    const r = await marcarPago(
      [{ id: l.id, descricao: l.descricao, valor: l.valor, data: l.data, tipo: l.tipo }],
      pago,
      'lancamentos',
    )
    if (r.falhas.length === 0) {
      setAvisoLote(
        `"${l.descricao || 'Lançamento'}" ${pago ? `marcado como ${l.tipo === 'receita' ? 'recebido' : 'pago'}` : 'voltou para previsto'}.`,
      )
    } else {
      setAvisoLote(
        `Não foi possível gravar "${l.descricao || 'lançamento'}": ${r.falhas[0] || 'erro desconhecido'}`,
      )
    }
    if (r.logFalhas.length > 0) {
      setAvisoLote(`Gravado, mas a trilha não registrou: ${r.logFalhas[0]}`)
    }
    await recarregar()
  }

  /* CONFIRMAÇÃO com quantidade e valor; nada é gravado antes do "Marcar". */
  async function aplicarLote() {
    if (!confirmarLote) return
    setAplicando(true)
    const r = await marcarPago(
      confirmarLote.lista.map((l) => ({
        id: l.id,
        descricao: l.descricao,
        valor: l.valor,
        data: l.data,
        tipo: l.tipo,
      })),
      true,
      'lancamentos',
    )
    setAplicando(false)
    setConfirmarLote(null)
    setSelecionados(new Set())
    setAvisoLote(
      r.falhas.length === 0
        ? `${r.gravadas} lançamento(s) marcado(s) como pagos/recebidos e registrados em Logs.`
        : `${r.gravadas} marcado(s); ${r.falhas.length} falhou(ram).`,
    )
    await recarregar()
  }

  /* ORDEM OBRIGATÓRIA: `filtrados` PRIMEIRO. Todo bloco abaixo que filtre
     `filtrados` tem de vir depois daqui — foi a inversão disso que deixou a
     tela em branco (13/12/2026). */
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

  const listaSelecionada = useMemo(
    () => filtrados.filter((l) => selecionados.has(l.id)),
    [filtrados, selecionados],
  )
  /* TODOS deste cartão/conta: o filtro de destino da tela, com o mesmo recorte
     de mês, e só o que ainda está em aberto. */
  const doDestinoEmAberto = useMemo(() => filtrados.filter((l) => !l.pago), [filtrados])
  const rotuloDestino = useMemo(() => {
    if (destino === 'todos') return ''
    if (destino.startsWith('cartao:')) {
      const c = cartoes.find((x) => x.id === destino.slice(7))
      return c ? c.nome + (c.final ? ` · ${c.final}` : '') : 'cartão'
    }
    return contas.find((x) => x.id === destino.slice(6))?.nome || 'conta'
  }, [destino, cartoes, contas])

  const efetivados = filtrados.filter((l) => l.pago)
  const previstos = filtrados.filter((l) => !l.pago)
  /* CÁLCULO ÚNICO (ordem do dono, 08/12/2026). Esta tela conta SÓ os pagos —
     é o que ela sempre fez — e agora DIZ isso: o Início conta o mês inteiro e
     as duas usavam o mesmo rótulo "Saldo do período". A soma sai de
     resumoPeriodo(), a mesma função do Início e do Dashboard Financeiro.
     `filtrados` já está restrito ao mês escolhido na própria tela. */
  const resumo = useMemo(() => resumoPeriodo(filtrados), [filtrados])
  const totalRec = resumo.todos.renda
  /* Despesas LÍQUIDAS (13/12/2026): o crédito de fatura já abatido, para a conta
     escrita na tela (renda − despesas = resultado) ser verdadeira. */
  const totalDesp = despesasLiquidas(resumo.todos)
  /* DEFEITO MEDIDO E CORRIGIDO (09/12/2026, revisão da DONA): esta tela somava
     `totalRec - totalDesp` na mão e ESQUECIA as devoluções. Em dez/2026 dava
     −R$ 6.987,63 (10.000 − 16.987,63) em vez de −R$ 1.640,41
     (−6.987,63 + 5.347,22). A Início nunca errou porque usava
     `resumo.todos.resultado`, que já soma as devoluções. Agora as duas leem o
     MESMO campo — só muda o filtro (`pagos` aqui, `todos` lá). Não existe mais
     conta feita à mão nesta tela. */
  const saldoPago = resumo.pagos.resultado
  /* NÚMERO PRINCIPAL: o mês INTEIRO (pagos + previstos), igual ao Início e ao
     Dashboard Financeiro — um número só em toda a aplicação (08/12/2026).
     `saldoPago` fica na frase de apoio, para quem quer ver só o efetivado.
     Faltavam estas três declarações: `saldoRealizado`, `criterio` e
     `efeitoPrevisto` eram USADAS nos cards e no texto abaixo deles e nunca
     definidas — o mesmo defeito que derrubava a tela inteira (13/12/2026). */
  const saldoRealizado = resumo.todos.resultado
  const criterio = rotuloCriterio('todos', resumo)
  const efeitoPrevisto = resumo.previstos.efeito

  function abrirNovo() {
    if (!podeEditar) return
    setEditando(null)
    setModal(true)
  }

  /* EXPORTAR (pedido do dono, 11/12/2026): baixa TODOS os lançamentos do
     usuário (não só os do filtro da tela) — a planilha é a cópia de segurança. */
  function exportar() {
    baixarPlanilha(
      planilhaExportacao(lancamentos, categorias, contas, cartoes),
      'lancamentos-exportacao.xlsx',
    )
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

  /* O detalhe acha a versão nova do registro depois de salvar (o estado local
     guardado é só o id, via objeto — aqui basta reencontrar por id). */
  const detalheAtual = detalhe ? lancamentos.find((l) => l.id === detalhe.id) || detalhe : null

  return (
    <div className="space-y-4 p-4">
      <div className="flex items-center justify-between gap-2">
        <h1 className="text-xl font-bold text-slate-900">Lançamentos</h1>
        {podeEditar && (
          <div className="flex items-center gap-2">
            {/* Exportar/Importar: só no desktop (md+); no celular entram no
                menu do FAB, onde há espaço para o rótulo completo. */}
            <Button
              variant="outline"
              size="sm"
              className="hidden md:inline-flex"
              aria-label="Exportar lançamentos para planilha"
              onClick={exportar}
            >
              <Download aria-hidden="true" /> Exportar
            </Button>
            <Button
              variant="outline"
              size="sm"
              className="hidden md:inline-flex"
              aria-label="Importar lançamentos de planilha"
              onClick={() => setImportacao(true)}
            >
              <Upload aria-hidden="true" /> Importar
            </Button>
            <Button
              onClick={abrirNovo}
              className="hidden bg-emerald-500 hover:bg-emerald-600 md:inline-flex"
            >
              <Plus aria-hidden="true" /> Novo lançamento
            </Button>
          </div>
        )}
      </div>

      <div className="grid grid-cols-2 gap-3 md:grid-cols-3">
        <Kpi
          titulo="Receitas (renda)"
          valor={moeda(totalRec)}
          destaque="verde"
          sub="pagos + previstos"
        />
        <Kpi
          titulo="Despesas"
          valor={moeda(totalDesp)}
          destaque="vermelho"
          sub="pagos + previstos · já com o abatimento da fatura"
        />
        <Kpi
          titulo="Resultado"
          valor={moeda(saldoRealizado)}
          destaque={saldoRealizado >= 0 ? 'verde' : 'vermelho'}
          sub={criterio}
        />
      </div>
      <p className="rounded-lg border border-sky-100 bg-sky-50 px-3 py-2 text-xs text-sky-900">
        Esta tela conta o <strong>mês inteiro</strong> (pagos e previstos), igual ao Início e ao
        Dashboard Financeiro: <strong>um número só</strong> em toda a aplicação.
        <span className="mt-1 block tabular-nums">
          Renda {moeda(totalRec)} − despesas {moeda(totalDesp)} ={' '}
          <strong>{moeda(saldoRealizado)}</strong>
        </span>{' '}
        <span className="mt-1 block">
          As despesas já vêm com o crédito de fatura abatido: é o valor final a pagar.
        </span>
        {previstos.length > 0 && (
          <>
            {' '}
            <span className="mt-1 block">
              Inclui <strong>{previstos.length}</strong>{' '}
              {previstos.length === 1 ? 'lançamento previsto' : 'lançamentos previstos'} (efeito de{' '}
              {moeda(efeitoPrevisto)} no resultado). Só os pagos, o resultado seria{' '}
              <strong>{moeda(saldoPago)}</strong>.
            </span>
          </>
        )}
      </p>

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

      {/* TOPO DA LISTA: seleção múltipla + marcar/desmarcar em massa.
          Componente ÚNICO (`SwitchPago modo="lote"`), o mesmo do Dashboard
          Financeiro e do Início: toda marcação passa por ele e grava a trilha. */}
      {podeEditar && (
        <SwitchPago
          modo="lote"
          selecionados={listaSelecionada}
          origem="lancamentos"
          onFeito={recarregar}
          onLimpar={() => setSelecionados(new Set())}
        />
      )}

      {/* Ainda dá para disparar TODOS os em aberto de um cartão/conta de uma
          vez, mesmo sem marcar um a um: só aparece com o filtro de destino. */}
      {podeEditar && destino !== 'todos' && doDestinoEmAberto.length > 0 && (
        <Card className="border-sky-200 bg-sky-50/50">
          <CardContent className="flex flex-wrap items-center gap-2 py-3 text-sm">
            <span className="font-semibold text-slate-800">
              {doDestinoEmAberto.length} em aberto em {rotuloDestino} ·{' '}
              {moeda(doDestinoEmAberto.reduce((s, l) => s + l.valor, 0))}
            </span>
            <div className="ml-auto flex flex-wrap gap-2">
              <Button
                variant="outline"
                onClick={() =>
                  setConfirmarLote({
                    lista: doDestinoEmAberto,
                    rotulo: `todos de ${rotuloDestino}`,
                  })
                }
              >
                Marcar TODOS de {rotuloDestino} ({doDestinoEmAberto.length})
              </Button>
              <Button
                variant="ghost"
                onClick={() => setSelecionados(new Set(doDestinoEmAberto.map((l) => l.id)))}
              >
                Selecionar esses {doDestinoEmAberto.length}
              </Button>
            </div>
          </CardContent>
        </Card>
      )}

      {avisoLote && (
        <p
          role="status"
          className={cn(
            'rounded-lg border px-3 py-2 text-xs',
            avisoLote.startsWith('Não foi possível')
              ? 'border-rose-200 bg-rose-50 text-rose-900'
              : 'border-emerald-200 bg-emerald-50 text-emerald-900',
          )}
        >
          {avisoLote}{' '}
          <button type="button" className="underline" onClick={() => setAvisoLote('')}>
            fechar
          </button>
        </p>
      )}

      <Card>
        <CardContent className="pt-4">
          <h2 className="mb-1 text-sm font-semibold text-slate-700">
            Efetivados <span className="font-normal text-slate-400">({efetivados.length})</span>
          </h2>
          <Tabela
            lista={efetivados}
            vazio="Nenhum lançamento efetivado com esses filtros."
            dados={dados}
            onAbrir={setDetalhe}
            podeEditar={podeEditar}
            onEditar={(x) => {
              setEditando(x)
              setModal(true)
            }}
            onExcluir={setExcluir}
            selecionados={selecionados}
            onSelecionar={alternarSelecao}
            onAlternarPago={alternarPagoUm}
          />

          <h2 className="mb-1 mt-6 text-sm font-semibold text-slate-700">
            Previstos / futuros{' '}
            <span className="font-normal text-slate-400">({previstos.length})</span>
          </h2>
          <Tabela
            lista={previstos}
            vazio="Nenhum lançamento previsto com esses filtros."
            dados={dados}
            onAbrir={setDetalhe}
            podeEditar={podeEditar}
            onEditar={(x) => {
              setEditando(x)
              setModal(true)
            }}
            onExcluir={setExcluir}
            selecionados={selecionados}
            onSelecionar={alternarSelecao}
            onAlternarPago={alternarPagoUm}
          />
        </CardContent>
      </Card>

      {/* Celular: menu flutuante com Novo / Exportar / Importar (pedido do
          dono, 11/12/2026 — "no mobile também"). O FAB de novo continua
          em pecas.tsx; este bloco só existe em telas pequenas. */}
      {podeEditar && (
        <div className="fixed bottom-20 right-4 z-30 flex flex-col items-end gap-2 md:hidden">
          <div
            className={cn(
              'flex flex-col items-end gap-1 rounded-xl border border-slate-200 bg-white p-1 shadow-lg transition-all',
              menuMobile ? 'scale-100 opacity-100' : 'pointer-events-none scale-95 opacity-0',
            )}
          >
            <button
              type="button"
              className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-sm text-slate-700 hover:bg-slate-100"
              onClick={() => {
                setMenuMobile(false)
                exportar()
              }}
            >
              <Download aria-hidden="true" className="size-4" /> Exportar planilha
            </button>
            <button
              type="button"
              className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-sm text-slate-700 hover:bg-slate-100"
              onClick={() => {
                setMenuMobile(false)
                setImportacao(true)
              }}
            >
              <Upload aria-hidden="true" className="size-4" /> Importar planilha
            </button>
          </div>
          <div className="flex gap-2">
            <Button
              size="icon"
              className="size-14 rounded-full bg-white p-0 text-slate-600 shadow-lg hover:bg-slate-100"
              aria-label="Exportar ou importar lançamentos"
              aria-expanded={menuMobile}
              onClick={() => setMenuMobile((v) => !v)}
            >
              {menuMobile ? (
                <X aria-hidden="true" className="size-6" />
              ) : (
                <FileSpreadsheet aria-hidden="true" className="size-6" />
              )}
            </Button>
            <FabNovo onClick={abrirNovo} />
          </div>
        </div>
      )}

      {/* Nível 2: por cima da lista desta tela. */}
      <DetalheLancamento
        lancamento={detalheAtual}
        categorias={categorias}
        contas={contas}
        cartoes={cartoes}
        profundidade={1}
        podeEditar={podeEditar}
        onFechar={() => setDetalhe(null)}
        onEditar={(l) => {
          setEditando(l)
          setModal(true)
        }}
      />

      <DialogoImportacao
        aberto={importacao}
        onAberto={setImportacao}
        categorias={categorias}
        contas={contas}
        cartoes={cartoes}
        onRecarregar={recarregar}
      />

      {/* Nível 3 (edição) — acima do detalhe quando os dois estão abertos. */}
      {podeEditar && (
        <ModalLancamento
          aberto={modal}
          onAberto={setModal}
          categorias={categorias}
          contas={contas}
          cartoes={cartoes}
          original={editando}
          lancamentos={lancamentos}
          onSalvo={recarregar}
          nivel={detalhe ? 40 : 0}
        />
      )}

      {/* CONFIRMAÇÃO DO LOTE: mostra quantos e quanto antes de gravar. Cancelar
          fecha sem tocar em nada. */}
      <AlertDialog open={Boolean(confirmarLote)} onOpenChange={(v) => !v && setConfirmarLote(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Marcar como pagos/recebidos?</AlertDialogTitle>
            <AlertDialogDescription>
              {confirmarLote
                ? `${confirmarLote.lista.length} lançamento(s) de ${confirmarLote.rotulo}, total ${moeda(
                    confirmarLote.lista.reduce((s, l) => s + l.valor, 0),
                  )}, passam de previsto para efetivado. ${
                    confirmarLote.lista.filter((l) => l.tipo === 'receita').length
                  } receita(s) ficam como recebidas e ${
                    confirmarLote.lista.filter((l) => l.tipo === 'despesa').length
                  } despesa(s) como pagas.`
                : ''}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={aplicando}>Cancelar</AlertDialogCancel>
            <AlertDialogAction
              className="bg-emerald-600 hover:bg-emerald-700"
              disabled={aplicando}
              onClick={(ev) => {
                ev.preventDefault()
                void aplicarLote()
              }}
            >
              {aplicando ? 'Marcando…' : 'Marcar como pagos'}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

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
