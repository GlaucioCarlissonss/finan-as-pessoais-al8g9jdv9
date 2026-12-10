/* Peças compartilhadas das telas: KPIs, linha de lançamento e botão flutuante.
 *
 * LINHA DE LANÇAMENTO (ordem do dono, 08/12/2026): o print dele tinha 5 cartões
 * idênticos "[Estorno] CANC PARCELA S", R$ 273,00 cada, todos mostrando só
 * "Sem categoria / Cartão Itaú / 01 dez 26 / Anexo -". A descrição original
 * estava truncada e a parcela não aparecia. Agora a descrição quebra linha
 * (não é cortada) e o rodapé traz "parcela N de M" quando é parcelada.
 */
import { NavLink } from 'react-router-dom'
import type { Categoria, Conta, Cartao, Lancamento } from '@/lib/dados'
import { moeda, rotuloData, rotuloMes } from '@/lib/format'
import { mesFatura, nomeDoCartao } from '@/lib/fatura'
import { diaDoConsumo, textoParcela, valorTotalCompra } from '@/lib/competencia'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { cn } from '@/lib/utils'
import { Plus, Pencil, Trash2 } from 'lucide-react'

export function Kpi({
  titulo,
  valor,
  destaque,
  sub,
}: {
  titulo: string
  valor: string
  destaque?: 'verde' | 'vermelho' | 'neutro'
  sub?: string
}) {
  return (
    <Card className="p-4">
      <p className="text-xs font-medium text-slate-500">{titulo}</p>
      <p
        className={cn(
          'mt-1 text-xl font-bold tabular-nums',
          destaque === 'verde' && 'text-emerald-600',
          destaque === 'vermelho' && 'text-rose-600',
          (!destaque || destaque === 'neutro') && 'text-slate-900',
        )}
      >
        {valor}
      </p>
      {sub && <p className="mt-0.5 text-xs text-slate-500">{sub}</p>}
    </Card>
  )
}

/*
 * "Forma de pagamento" de um lançamento.
 *
 * DEFEITO MEDIDO (09/12/2026, print do dono: "QUAL CARTÃO???"): a coluna
 * mostrava só "Cartão". Duas causas:
 *   1) o nome do cartão era devolvido sozinho, sem o final — e nesta carteira
 *      existem dois "Cartão Nubank" (o dele e o da esposa). Sem o final o
 *      dono não sabe qual dos dois pagou;
 *   2) quando o `cartao_id` não estava na lista do usuário (RLS, cartão de
 *      outra conta), o texto virava o literal "Cartão", que parece dado e é
 *      ausência de dado.
 * Agora sai "Cartão Itaú · 9687" e, quando o cartão não é do usuário, sai
 * "Cartão não cadastrado · <id>" — visível como problema, não como nome.
 */
export function nomeDestino(l: Lancamento, contas: Conta[], cartoes: Cartao[]): string {
  if (l.cartao_id) {
    const c = cartoes.find((x) => x.id === l.cartao_id)
    if (!c) return `Cartão não cadastrado · ${l.cartao_id.slice(0, 6)}…`
    return nomeDoCartao(c)
  }
  if (l.conta_id) return contas.find((c) => c.id === l.conta_id)?.nome || 'Conta não cadastrada'
  return '—'
}

export function nomeCategoria(
  l: Lancamento,
  categorias: Categoria[],
): { nome: string; cor: string; icone: string } {
  const c = categorias.find((x) => x.id === l.categoria_id)
  return { nome: c?.nome || 'Sem categoria', cor: c?.cor || '#94a3b8', icone: c?.icone || '❓' }
}

type LinhaProps = {
  l: Lancamento
  categorias: Categoria[]
  contas: Conta[]
  cartoes: Cartao[]
  onEditar?: (l: Lancamento) => void
  onExcluir?: (l: Lancamento) => void
}

export function LinhaLancamento({
  l,
  categorias,
  contas,
  cartoes,
  onEditar,
  onExcluir,
}: LinhaProps) {
  const cat = nomeCategoria(l, categorias)
  const parcela = textoParcela(l.parcela_num, l.parcela_total)
  const totalCompra = valorTotalCompra(l)
  return (
    <li className="flex items-center gap-3 py-2.5">
      <span
        aria-hidden="true"
        className="flex size-9 shrink-0 items-center justify-center rounded-full text-base"
        style={{ backgroundColor: cat.cor + '22' }}
      >
        {cat.icone}
      </span>
      <div className="min-w-0 flex-1">
        {/* Sem `truncate`: a descrição faz parte da informação. */}
        <p className="break-words text-sm font-medium text-slate-900">
          {l.descricao || cat.nome}
          {!l.pago && (
            <span className="ml-2 whitespace-nowrap rounded bg-amber-100 px-1.5 py-0.5 text-[10px] font-semibold text-amber-700">
              previsto
            </span>
          )}
        </p>
        <p className="text-xs text-slate-500">
          {rotuloData(diaDoConsumo(l))} · {cat.nome} · {nomeDestino(l, contas, cartoes)}
          {l.cartao_id && ` · fatura ${rotuloMes(mesFatura(l))}`}
          {parcela ? ` · parcela ${parcela}` : ''}
          {parcela && totalCompra > 0 ? ` (total ${moeda(totalCompra)})` : ''}
          {l.tags
            ? ` · ${l.tags
                .split(',')
                .map((t) => '#' + t.trim())
                .join(' ')}`
            : ''}
        </p>
      </div>
      <span
        className={cn(
          'shrink-0 text-sm font-semibold tabular-nums',
          l.tipo === 'receita' ? 'text-emerald-600' : 'text-rose-600',
        )}
      >
        {l.tipo === 'receita' ? '+' : '−'}{' '}
        {new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(l.valor)}
      </span>
      {(onEditar || onExcluir) && (
        <div className="flex shrink-0 gap-0.5">
          {onEditar && (
            <Button
              variant="ghost"
              size="icon"
              className="size-8"
              aria-label={`Editar ${l.descricao || cat.nome}`}
              onClick={() => onEditar(l)}
            >
              <Pencil aria-hidden="true" className="size-4 text-slate-400" />
            </Button>
          )}
          {onExcluir && (
            <Button
              variant="ghost"
              size="icon"
              className="size-8"
              aria-label={`Excluir ${l.descricao || cat.nome}`}
              onClick={() => onExcluir(l)}
            >
              <Trash2 aria-hidden="true" className="size-4 text-slate-400" />
            </Button>
          )}
        </div>
      )}
    </li>
  )
}

/** Botão flutuante "novo lançamento" (mobile); no desktop fica no cabeçalho da tela. */
export function FabNovo({ onClick }: { onClick: () => void }) {
  return (
    <Button
      onClick={onClick}
      size="lg"
      className="fixed bottom-20 right-4 z-30 size-14 rounded-full bg-emerald-500 p-0 text-white shadow-lg shadow-emerald-500/30 hover:bg-emerald-600 md:hidden"
      aria-label="Novo lançamento"
    >
      <Plus aria-hidden="true" className="size-6" />
    </Button>
  )
}

/** Atalho usado nas telas para levar ao app principal com o modal aberto. */
export function LinkNovoLancamento() {
  return (
    <NavLink
      to="/?novo=1"
      className="rounded-lg bg-emerald-500 px-3 py-2 text-sm font-semibold text-white hover:bg-emerald-600 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
    >
      + Lançamento
    </NavLink>
  )
}
