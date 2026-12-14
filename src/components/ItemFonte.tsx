/* Item de sanfona do Dashboard Financeiro: uma linha por fonte (cartão ou
   conta), que expande com animação e mostra a tabela de lançamentos (cards no
   mobile).

 * PILHA DE PAINÉIS (ordem do dono, 09/12/2026): o TOTAL da fonte e cada
 * lançamento da tabela também são clicáveis e abrem o detalhamento por cima,
 * sem perder a sanfona aberta atrás. Antes só a expansão existia — número
 * nenhum abria a tela flutuante.
 *
 * LARGURA (pedido do dono, 09/12/2026): a tabela era `table-layout: auto` dentro
 * de um `<button>` com `grid` de 5 colunas e uma sexta célula de valor fora do
 * grid. O resultado é que a coluna "Forma de pagamento" crescia com o texto mais
 * longo e empurrava Data, Anexo e Valor para a direita. Agora a tabela tem
 * larguras DECIDIDAS (`table-fixed` + `<colgroup>`): descrição absorve a sobra,
 * categoria/forma/data/anexo têm largura fixa, e o valor fica ancorado à direita,
 * como em Lançamentos.
 *
 * FONTE CARTÃO LÍQUIDA (ordem do dono, 12/12/2026): na sanfona de DESPESAS o
 * cartão mostra o VALOR FINAL A PAGAR. A lista traz as despesas e, junto delas,
 * os créditos do MESMO cartão no mês como linha de crédito ("− R$ 4.802,60" em
 * verde). Assim a soma das linhas fecha com o total do grupo, e o cabeçalho
 * mostra a conta ("12.895,69 − 4.802,60 de devoluções"). Fonte conta não tem
 * crédito de fatura: segue bruta.
 *
 * SWITCH PAGO/RECEBIDO EM CADA LINHA (ordem do dono, 14/12/2026: "Em todas as
 * telas... coloque o botão conforme a da tela de editar lançamento ativando ou
 * desativando o recebimento/pagamento do lançamento em questão"). É a última
 * peça que faltava do pedido: a lista que abre ao clicar no valor já tinha o
 * switch; as LINHAS da sanfona não tinham. Cada passagem grava a trilha em
 * `logs_financeiro` com a tela de origem.
 * No cartão do celular o switch fica FORA do botão que abre o detalhe — switch
 * dentro de botão não recebe o toque.
 */
import { useState } from 'react'
import type { GrupoFonte, LancamentoGrid } from '@/types/financeiro'
import { marcarPago } from '@/lib/dados'
import type { OrigemLog } from '@/lib/logs'
import { moeda, rotuloData } from '@/lib/format'
import { Colunas, TABELA_LARGA, CELULA_NUMERO } from '@/components/Tabela'
import { cn } from '@/lib/utils'
import { Switch } from '@/components/ui/switch'
import { ChevronDown, Paperclip } from 'lucide-react'

type Props = {
  grupo: GrupoFonte
  tipo: 'receita' | 'despesa'
  /** Abre a pilha com a lista que forma o total da fonte. */
  onAbrirValor?: () => void
  /** Abre a ficha de um lançamento da tabela. */
  onAbrirLancamento?: (id: string) => void
  /** Tela de origem gravada na trilha de cada marcação. */
  origem?: OrigemLog
  /** Recarrega os números depois de uma marcação. */
  onSalvo?: () => void
}

/** Crédito de fatura dentro de uma fonte de despesa: abate, não soma. */
function ehCreditoNaLista(l: LancamentoGrid, tipo: 'receita' | 'despesa'): boolean {
  return tipo === 'despesa' && l.creditoFatura
}

/** Valor como aparece na linha: crédito entra com "−" e em verde (abatimento). */
function valorNaLinha(l: LancamentoGrid, tipo: 'receita' | 'despesa'): string {
  if (ehCreditoNaLista(l, tipo)) return `− ${moeda(l.valor)}`
  return moeda(l.valor)
}

function corNaLinha(l: LancamentoGrid, tipo: 'receita' | 'despesa'): string {
  if (ehCreditoNaLista(l, tipo)) return 'text-emerald-600'
  return tipo === 'receita' ? 'text-emerald-600' : 'text-rose-600'
}

export function ItemFonte({
  grupo,
  tipo,
  onAbrirValor,
  onAbrirLancamento,
  origem = 'dashboard_financeiro',
  onSalvo,
}: Props) {
  const [aberto, setAberto] = useState(false)
  const [aviso, setAviso] = useState('')
  const positivo = tipo === 'receita'
  const abatido = grupo.total_devolucoes || 0
  const bruto = grupo.total_bruto ?? grupo.total

  /* Liga/desliga o pago/recebido de UMA linha da sanfona e grava a trilha.
     A falha aparece aqui dentro, não em silêncio. */
  async function alternar(l: LancamentoGrid, pago: boolean) {
    setAviso('')
    const r = await marcarPago(
      [{ id: l.id, descricao: l.descricao, valor: l.valor, data: l.data, tipo: l.tipo }],
      pago,
      origem,
    )
    if (r.falhas.length > 0) setAviso(`Não foi possível gravar: ${r.falhas[0]}`)
    else if (r.logFalhas.length > 0) setAviso('Gravado, mas a trilha não registrou.')
    else
      setAviso(
        `"${l.descricao || 'Lançamento'}" ${
          pago
            ? `marcado como ${l.tipo === 'receita' ? 'recebido' : 'pago'}`
            : 'voltou para previsto'
        }.`,
      )
    onSalvo?.()
  }

  return (
    <div className="overflow-hidden rounded-lg border border-slate-200 bg-white">
      <div
        className={cn(
          'flex min-h-[44px] w-full items-center gap-1 px-3 py-2.5 transition-colors',
          positivo ? 'hover:bg-emerald-50/50' : 'hover:bg-rose-50/50',
        )}
      >
        <button
          type="button"
          aria-expanded={aberto}
          onClick={() => setAberto((a) => !a)}
          className="flex min-w-0 flex-1 items-center gap-3 rounded text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          <ChevronDown
            aria-hidden="true"
            className={cn(
              'size-4 shrink-0 text-slate-400 transition-transform duration-200 motion-reduce:transition-none',
              aberto && 'rotate-180',
            )}
          />
          <span className="min-w-0 flex-1">
            <span className="block truncate text-sm font-semibold text-slate-800">
              {grupo.nome}
            </span>
            {positivo === false && abatido > 0 && (
              <span className="block truncate text-xs text-slate-500">
                {moeda(bruto)} − {moeda(abatido)} de devoluções
              </span>
            )}
          </span>
          <span className="shrink-0 rounded-full bg-slate-100 px-2 py-0.5 text-xs font-medium text-slate-500 tabular-nums">
            {grupo.quantidade} lanc.
          </span>
        </button>
        {onAbrirValor ? (
          <button
            type="button"
            onClick={onAbrirValor}
            aria-label={`Ver os lançamentos de ${grupo.nome} (${moeda(grupo.total)})`}
            aria-haspopup="dialog"
            className={cn(
              'shrink-0 rounded px-1 text-sm font-bold tabular-nums underline-offset-2 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
              positivo ? 'text-emerald-600' : 'text-rose-600',
            )}
          >
            {moeda(grupo.total)}
          </button>
        ) : (
          <span
            className={cn(
              'shrink-0 text-sm font-bold tabular-nums',
              positivo ? 'text-emerald-600' : 'text-rose-600',
            )}
          >
            {moeda(grupo.total)}
          </span>
        )}
      </div>

      <div
        role="region"
        aria-label={`Lançamentos de ${grupo.nome}`}
        className={cn(
          'grid transition-[grid-template-rows] duration-200 ease-out motion-reduce:transition-none',
          aberto ? 'grid-rows-[1fr]' : 'grid-rows-[0fr]',
        )}
      >
        <div className="overflow-hidden">
          <div className="border-t border-slate-100 px-3 py-2">
            {aviso && (
              <p
                role="status"
                className="mb-2 rounded bg-slate-50 px-2 py-1 text-xs text-slate-700"
              >
                {aviso}
              </p>
            )}
            {/* Desktop: tabela com larguras decididas. */}
            <table className={cn('hidden text-sm md:table', TABELA_LARGA)}>
              <Colunas
                larguras={[
                  undefined,
                  { width: '15%', oculta: 'hidden xl:table-column' },
                  { width: '18%' },
                  { width: '9%', oculta: 'hidden lg:table-column' },
                  { width: '12%', oculta: 'hidden xl:table-column' },
                  '12%',
                  '7%',
                ]}
              />
              <thead>
                <tr className="text-left text-xs uppercase tracking-wide text-slate-400">
                  <th scope="col" className="py-1.5 pr-2 font-medium">
                    Descrição
                  </th>
                  <th scope="col" className="hidden py-1.5 pr-2 font-medium xl:table-cell">
                    Categoria
                  </th>
                  <th scope="col" className="py-1.5 pr-2 font-medium">
                    Forma de pagamento
                  </th>
                  <th scope="col" className="hidden py-1.5 pr-2 font-medium lg:table-cell">
                    Data
                  </th>
                  <th scope="col" className="hidden py-1.5 pr-2 font-medium xl:table-cell">
                    Anexo
                  </th>
                  <th scope="col" className="py-1.5 text-right font-medium">
                    Valor
                  </th>
                  <th scope="col" className="py-1.5 pl-1 text-right font-medium">
                    <span className="sr-only">Pago</span>
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {grupo.lancamentos.map((l) => (
                  <tr key={l.id} className="hover:bg-slate-50/60">
                    <td className="min-w-0 py-1.5 pr-2">
                      <button
                        type="button"
                        onClick={() => onAbrirLancamento?.(l.id)}
                        aria-label={`Ver os detalhes de ${l.descricao || 'lançamento'}`}
                        aria-haspopup="dialog"
                        title={l.descricao || '—'}
                        className="block w-full truncate text-left text-sm text-slate-800 hover:text-emerald-700 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                      >
                        {l.descricao || '—'}
                      </button>
                    </td>
                    <td className="hidden min-w-0 truncate py-1.5 pr-2 text-slate-600 xl:table-cell">
                      {l.categoria}
                    </td>
                    <td className="min-w-0 truncate py-1.5 pr-2 text-slate-600" title={l.destino}>
                      {l.destino}
                    </td>
                    <td className="hidden whitespace-nowrap py-1.5 pr-2 text-slate-600 lg:table-cell">
                      {rotuloData(l.data)}
                    </td>
                    <td className="hidden min-w-0 truncate py-1.5 pr-2 xl:table-cell">
                      {l.anexo && l.anexoNome ? (
                        <span className="inline-flex max-w-full items-center gap-1 text-blue-600">
                          <Paperclip aria-hidden="true" className="size-3.5 shrink-0" />
                          <span className="truncate">{l.anexoNome}</span>
                        </span>
                      ) : (
                        <span className="text-slate-300">—</span>
                      )}
                    </td>
                    <td className={cn(CELULA_NUMERO, 'py-1.5 font-semibold', corNaLinha(l, tipo))}>
                      {valorNaLinha(l, tipo)}
                    </td>
                    {/* SWITCH por linha: crédito de fatura não se marca. */}
                    <td className="py-1.5 pl-1 text-right">
                      {!ehCreditoNaLista(l, tipo) && (
                        <Switch
                          checked={Boolean(l.pago)}
                          onCheckedChange={(v) => void alternar(l, v)}
                          aria-label={`${l.tipo === 'receita' ? 'Recebido' : 'Pago'} de ${
                            l.descricao || 'lançamento'
                          }`}
                        />
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>

            {/* Mobile: cards empilhados por lançamento */}
            <ul role="list" className="space-y-2 md:hidden">
              {grupo.lancamentos.map((l) => (
                <li key={l.id} className="rounded-lg border border-slate-100 bg-slate-50/60 p-3">
                  <button
                    type="button"
                    onClick={() => onAbrirLancamento?.(l.id)}
                    aria-label={`Ver os detalhes de ${l.descricao || 'lançamento'}`}
                    aria-haspopup="dialog"
                    className="w-full text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <p className="min-w-0 break-words text-sm font-medium text-slate-800">
                        {l.descricao || '—'}
                      </p>
                      <span
                        className={cn(
                          'shrink-0 text-sm font-bold tabular-nums',
                          corNaLinha(l, tipo),
                        )}
                      >
                        {valorNaLinha(l, tipo)}
                      </span>
                    </div>
                    <dl className="mt-1.5 grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 text-xs text-slate-500">
                      <dt className="font-medium text-slate-400">Categoria</dt>
                      <dd className="min-w-0 truncate">{l.categoria}</dd>
                      <dt className="font-medium text-slate-400">Forma de pagamento</dt>
                      <dd className="min-w-0 truncate">{l.destino}</dd>
                      <dt className="font-medium text-slate-400">Data</dt>
                      <dd>{rotuloData(l.data)}</dd>
                    </dl>
                  </button>
                  {/* Switch FORA do botão: dentro dele o toque não chega. */}
                  {!ehCreditoNaLista(l, tipo) && (
                    <div className="mt-2 flex items-center justify-between rounded border border-slate-200 bg-white px-2 py-1.5">
                      <span className="text-xs font-medium text-slate-700">
                        {l.tipo === 'receita' ? 'Recebido' : 'Pago'}
                        <span className="block text-[11px] font-normal text-slate-500">
                          {l.pago ? 'efetivado' : 'previsto'}
                        </span>
                      </span>
                      <Switch
                        checked={Boolean(l.pago)}
                        onCheckedChange={(v) => void alternar(l, v)}
                        aria-label={`${l.tipo === 'receita' ? 'Recebido' : 'Pago'} de ${
                          l.descricao || 'lançamento'
                        }`}
                      />
                    </div>
                  )}
                </li>
              ))}
            </ul>
          </div>
        </div>
      </div>
    </div>
  )
}

export default ItemFonte
