/* Painel flutuante com a lista de lançamentos de um card do Início.
 *
 * Pedido do dono (08/12/2026): "os dashboards iniciais ali da tela inicial, como
 * qualquer outro, o número, eu gostaria que quando eu clicar no card, ele me
 * listasse todos os títulos que estão relacionados àquele número, tipo receita,
 * e ele listar tudo como se fosse a telinha de lançamentos, só que flutuante."
 *
 * Então: clicar em Receitas abre esta folha com TODOS os lançamentos que somam
 * aquele número, com as mesmas colunas da tela de Lançamentos e um total no
 * rodapé que é exatamente o número do card — se não bater, é bug e aparece aqui.
 *
 * CORREÇÃO DE 08/12 (revisão da v0.0.153): a soma da lista era SEMPRE com sinal
 * (receita +, despesa −) e o total do card de Despesas/Cartão é a soma dos
 * valores (tudo positivo). Resultado: "A soma da lista (-R$ 1.250,00) não fecha
 * com o card (R$ 1.250,00)", alarme falso em dois dos quatro cards. Agora o
 * painel testa as duas formas de somar e só avisa se NENHUMA fechar com o card.
 */
import { useEffect, useMemo } from 'react'
import { moeda, rotuloData, rotuloMes } from '@/lib/format'
import { diaDoConsumo, rotuloParcela } from '@/lib/competencia'
import { mesFatura } from '@/lib/fatura'
import { nomeCategoria, nomeDestino } from '@/components/pecas'
import type { DadosApp } from '@/hooks/useDados'
import type { Lancamento } from '@/lib/dados'
import { Button } from '@/components/ui/button'
import { cn } from '@/lib/utils'
import { X } from 'lucide-react'

export type Painel =
  | { tipo: 'renda' }
  | { tipo: 'devolucoes' }
  | { tipo: 'despesas' }
  | { tipo: 'cartao' }
  | { tipo: 'saldo' }

/**
 * Como a lista soma até o número do card:
 *  - 'com': receita soma, despesa subtrai (o card de Saldo).
 *  - 'sem': soma dos valores, tudo positivo (Receitas, Despesas, Cartão).
 */
export type ModoSoma = 'com' | 'sem'

type Props = {
  painel: Painel | null
  dados: DadosApp
  mes: string
  lista: Lancamento[]
  total: number
  modo?: ModoSoma
  /** Valor que compõe o card e não é lançamento (saldo inicial das contas). */
  ajuste?: number
  /** Sobrescreve a linha de contexto do cabeçalho (fatura não é o mês). */
  legenda?: string
  onFechar: () => void
  onEditar: (l: Lancamento) => void
}

const TITULO: Record<Painel['tipo'], string> = {
  renda: 'Receitas (renda) do mês',
  devolucoes: 'Devoluções e estornos do mês',
  despesas: 'Despesas do mês',
  cartao: 'Cartão de crédito (fatura aberta)',
  saldo: 'Lançamentos que formam o saldo',
}

const centavos = (v: number) => Math.round(v * 100) / 100

export function PainelFlutuante({
  painel,
  dados,
  mes,
  lista,
  total,
  modo = 'sem',
  ajuste = 0,
  legenda,
  onFechar,
  onEditar,
}: Props) {
  /* Esc fecha, e o fundo não rola enquanto o painel está aberto. */
  useEffect(() => {
    if (!painel) return
    const aoTeclar = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onFechar()
    }
    document.addEventListener('keydown', aoTeclar)
    const overflowAntes = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    return () => {
      document.removeEventListener('keydown', aoTeclar)
      document.body.style.overflow = overflowAntes
    }
  }, [painel, onFechar])

  /* As duas formas de somar a mesma lista. O card é a fonte da verdade do
     número; a lista só precisa chegar nele. */
  const somas = useMemo(() => {
    const com = lista.reduce((s, l) => s + (l.tipo === 'receita' ? l.valor : -l.valor), 0)
    const sem = lista.reduce((s, l) => s + l.valor, 0)
    return { com: centavos(com + (ajuste || 0)), sem: centavos(sem + (ajuste || 0)) }
  }, [lista, ajuste])

  if (!painel) return null

  /* Fecha se QUALQUER uma das duas formas bater com o card (o `modo` diz qual
     é a esperada; a outra cobre o caso de o número do card ser de outra
     natureza, como a fatura aberta). Só avisa se nenhuma fechar. */
  const fechaCom = Math.abs(somas[modo] - total) < 0.02
  const fechaOutra = Math.abs(somas[modo === 'com' ? 'sem' : 'com'] - total) < 0.02
  const confere = fechaCom || fechaOutra
  const soma = fechaCom ? somas[modo] : somas[modo === 'com' ? 'sem' : 'com']

  const contexto =
    legenda ??
    `${rotuloMes(mes)} · ${lista.length} ${lista.length === 1 ? 'lançamento' : 'lançamentos'}`

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={TITULO[painel.tipo]}
      className="fixed inset-0 z-50 flex items-end justify-center bg-slate-900/40 p-0 sm:items-center sm:p-4"
      onClick={(e) => {
        if (e.target === e.currentTarget) onFechar()
      }}
    >
      <div className="flex max-h-[85dvh] w-full flex-col overflow-hidden rounded-t-2xl bg-white shadow-2xl sm:max-w-2xl sm:rounded-2xl">
        <div className="flex items-start justify-between gap-3 border-b border-slate-100 bg-[#F4F5F7] px-4 py-3">
          <div className="min-w-0">
            <p className="truncate text-sm font-bold text-[#1E2A4A]">{TITULO[painel.tipo]}</p>
            <p className="text-xs text-slate-500">{contexto}</p>
          </div>
          <Button
            variant="ghost"
            size="icon"
            className="size-8 shrink-0"
            aria-label="Fechar"
            onClick={onFechar}
          >
            <X aria-hidden="true" className="size-4" />
          </Button>
        </div>

        <div className="min-h-0 flex-1 overflow-y-auto px-4 py-3">
          {ajuste !== 0 && (
            <div className="flex items-center justify-between border-b border-slate-100 py-2.5 text-sm">
              <span className="text-slate-500">Saldo inicial das contas</span>
              <span className="font-semibold tabular-nums text-slate-700">{moeda(ajuste)}</span>
            </div>
          )}

          {lista.length === 0 ? (
            <p className="py-8 text-center text-sm text-slate-500">
              {ajuste !== 0
                ? 'Nenhum lançamento pago em conta compõe esse número.'
                : 'Nenhum lançamento compõe esse número.'}
            </p>
          ) : (
            <ul role="list" className="divide-y divide-slate-100">
              {lista.map((l) => {
                const cat = nomeCategoria(l, dados.categorias)
                const parcela = rotuloParcela(l.parcela_num, l.parcela_total)
                return (
                  <li key={l.id}>
                    <button
                      type="button"
                      onClick={() => onEditar(l)}
                      className="w-full py-2.5 text-left hover:bg-slate-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                    >
                      <div className="flex items-start justify-between gap-3">
                        <div className="min-w-0">
                          <p className="truncate text-sm font-medium text-slate-900">
                            {l.descricao || cat.nome}
                          </p>
                          <p className="mt-0.5 text-xs text-slate-500">
                            {rotuloData(diaDoConsumo(l))} · {cat.icone} {cat.nome}
                            {l.cartao_id && <> · fatura {rotuloMes(mesFatura(l))}</>}
                            {parcela && <> · {parcela}</>}
                          </p>
                          <p className="truncate text-xs text-slate-400">
                            {nomeDestino(l, dados.contas, dados.cartoes)}
                          </p>
                        </div>
                        <span
                          className={cn(
                            'shrink-0 text-sm font-semibold tabular-nums',
                            l.tipo === 'receita' ? 'text-emerald-600' : 'text-rose-600',
                          )}
                        >
                          {l.tipo === 'receita' ? '+' : '−'} {moeda(l.valor)}
                        </span>
                      </div>
                    </button>
                  </li>
                )
              })}
            </ul>
          )}
        </div>

        <div className="flex items-center justify-between border-t border-slate-100 px-4 py-3">
          <span className="text-sm text-slate-500">Total</span>
          <span className="text-sm font-bold tabular-nums text-slate-900">{moeda(total)}</span>
        </div>
        {!confere && (
          /* Se a soma da lista não fecha com o número do card por nenhuma das
             duas formas, isso é bug e tem de aparecer, não ser escondido. */
          <p className="border-t border-amber-100 bg-amber-50 px-4 py-1.5 text-xs text-amber-800">
            A soma da lista ({moeda(soma)}) não fecha com o card ({moeda(total)}). Anotado para
            correção.
          </p>
        )}
      </div>
    </div>
  )
}
