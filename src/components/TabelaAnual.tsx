/* Visão anual do Dashboard Financeiro: matriz tipo planilha (uma coluna por mês,
   uma linha por fonte), com sanfona por fonte, totais e resultado por mês.

   CORREÇÃO DE DINHEIRO (08/12/2026): a matriz somava estorno/desconto de fatura
   como receita. Agora há três seções — Renda, Devoluções e estornos, Despesas —
   e a linha de resultado é renda − despesas + devoluções (a conta ficou LÍQUIDA
   em 12/12/2026: o que interessa é o valor final a pagar).

   PILHA DE PAINÉIS (ordem do dono, 09/12/2026): "todo número, seja clicável e
   abra a tela flutuante com o detalhamento". Nesta matriz isso vale para CADA
   célula de mês, a célula de TOTAL de cada fonte e de cada linha de total, e
   cada lançamento da sanfona.

   O VALOR CLICADO VAI JUNTO (campo `valor`): o painel mostra no rodapé o mesmo
   número que estava na célula, e não a soma recalculada da lista. Sem isso, um
   dado que chegue entre a montagem da matriz e o clique faz o rodapé discordar
   da célula — que é o defeito que o dono já reclamou ("o rodapé não fecha").

   LARGURA (pedido do dono, 09/12/2026): a matriz tinha `min-w-[900px]` dentro de
   `overflow-x-auto`, então numa janela de 1.024 px aparecia rolagem horizontal e
   as colunas de dinheiro ficavam para fora. Agora as larguras são DECIDIDAS
   (`table-fixed` + `<colgroup>`), o valor entra compacto na célula (`moedaCelula`:
   "1,2k", "12k") e o número inteiro fica no `title` e no `aria-label`. No desktop
   a matriz cabe; no celular continua a rolagem, porque 14 colunas não cabem em
   390 px e esconder mês seria pior que rolar.
 */
import { useId, useState } from 'react'
import type { FonteAnual, LancamentoGrid, ResumoAnual } from '@/types/financeiro'
import { MESES_ABREV, moeda, rotuloData, rotuloMes } from '@/lib/format'
import { Skeleton } from '@/components/ui/skeleton'
import { cn } from '@/lib/utils'
import { ChevronDown, ChevronRight, Paperclip } from 'lucide-react'

/** Colunas da matriz: fonte + 12 meses + total. */
const COLUNAS = 14
const MESES_MAIUSCULO = MESES_ABREV.map((m) => m.toUpperCase())

/**
 * Valor de célula da matriz, na largura que existe (14 colunas num cartão).
 * "R$ 12.345,67" ocupa 78 px e não cabe em 5,6% da largura no desktop; aqui
 * vira "12k". O valor exato nunca é perdido: vai no `title` e no `aria-label`,
 * e o painel mostra o número cheio ao abrir.
 */
export function moedaCelula(v: number): string {
  const abs = Math.abs(v)
  const sinal = v < 0 ? '-' : ''
  if (abs >= 1000) {
    const mil = abs / 1000
    return `${sinal}${mil.toFixed(mil >= 100 ? 0 : 1).replace('.', ',')}k`
  }
  return `${sinal}${abs.toFixed(2).replace('.', ',')}`
}

/** Esqueleto no formato da matriz (estado de carregamento). */
export function MatrizSkeleton() {
  return (
    <div className="overflow-x-auto rounded-lg border border-slate-200 bg-white p-3">
      <div className="min-w-[900px] space-y-2">
        {[0, 1, 2, 3, 4, 5].map((i) => (
          <div key={i} className="grid grid-cols-[12rem_repeat(13,minmax(0,1fr))] gap-2">
            {Array.from({ length: COLUNAS }, (_, j) => (
              <Skeleton key={j} className="h-8 rounded" />
            ))}
          </div>
        ))}
      </div>
    </div>
  )
}

/** Natureza de uma linha da matriz: renda, devolução (crédito de fatura) ou despesa. */
export type Natureza = 'renda' | 'devolucao' | 'despesa'

/** O que a página precisa saber para abrir o detalhamento de uma célula. */
export type CelulaAnual = {
  natureza: Natureza | 'saldo'
  /** 0..11 = mês; null = a coluna TOTAL (o ano inteiro). */
  indiceMes: number | null
  /** Valor exato que estava na célula (o rodapé do painel usa este número). */
  valor: number
  /** `cartao:x` / `conta:y` quando a célula é de uma fonte. */
  fonteId?: string
  /** Nome da fonte, para o título do painel. */
  fonteNome?: string
}

const CLASSE_VALOR: Record<Natureza, string> = {
  renda: 'text-emerald-700',
  devolucao: 'text-teal-700',
  despesa: 'text-rose-700',
}

const CLASSE_TOTAL: Record<Natureza, string> = {
  renda: 'text-emerald-600',
  devolucao: 'text-teal-600',
  despesa: 'text-rose-600',
}

/** Tabela de lançamentos de uma fonte no ano (com a coluna Mês). */
function DetalheFonte({
  lancamentos,
  natureza,
  onAbrirLancamento,
}: {
  lancamentos: LancamentoGrid[]
  natureza: Natureza
  onAbrirLancamento?: (id: string) => void
}) {
  return (
    <div className="overflow-x-auto">
      <table className="w-full min-w-[760px] text-sm">
        <thead>
          <tr className="text-left text-xs uppercase tracking-wide text-slate-400">
            <th scope="col" className="py-1.5 pr-2 font-medium">
              Descrição
            </th>
            <th scope="col" className="py-1.5 pr-2 font-medium">
              Categoria
            </th>
            <th scope="col" className="py-1.5 pr-2 font-medium">
              Forma de pagamento
            </th>
            <th scope="col" className="py-1.5 pr-2 font-medium">
              Data
            </th>
            <th scope="col" className="py-1.5 pr-2 font-medium">
              Mês
            </th>
            <th scope="col" className="py-1.5 pr-2 font-medium">
              Anexo
            </th>
            <th scope="col" className="py-1.5 text-right font-medium">
              Valor
            </th>
          </tr>
        </thead>
        <tbody className="divide-y divide-slate-100">
          {lancamentos.map((l) => (
            <tr key={l.id} className="hover:bg-white/70">
              <td className="p-0" colSpan={6}>
                <button
                  type="button"
                  onClick={() => onAbrirLancamento?.(l.id)}
                  aria-label={`Ver os detalhes de ${l.descricao || 'lançamento'}`}
                  aria-haspopup="dialog"
                  className="grid w-full grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)_minmax(0,1fr)_auto_auto_minmax(0,1fr)] items-center gap-2 rounded px-0 py-2 text-left text-sm hover:bg-slate-100/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  <span className="min-w-0 break-words text-slate-800">{l.descricao || '—'}</span>
                  <span className="min-w-0 truncate text-slate-600">{l.categoria}</span>
                  <span className="min-w-0 truncate text-slate-600">{l.destino}</span>
                  <span className="whitespace-nowrap text-slate-600">{rotuloData(l.data)}</span>
                  <span className="whitespace-nowrap text-slate-600">
                    {rotuloMes(l.data.slice(0, 7))}
                  </span>
                  <span className="min-w-0 truncate">
                    {l.anexo && l.anexoNome ? (
                      <span className="inline-flex items-center gap-1 text-blue-600">
                        <Paperclip aria-hidden="true" className="size-3.5 shrink-0" />
                        <span className="truncate">{l.anexoNome}</span>
                      </span>
                    ) : (
                      <span className="text-slate-300">—</span>
                    )}
                  </span>
                </button>
              </td>
              <td
                className={cn('py-2 text-right font-semibold tabular-nums', CLASSE_TOTAL[natureza])}
              >
                {moeda(l.valor)}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

/** Uma fonte: linha da matriz com os 12 meses; expande em sanfona com os lançamentos. */
function LinhaFonteAnual({
  fonte,
  natureza,
  onCelula,
  onAbrirLancamento,
}: {
  fonte: FonteAnual
  natureza: Natureza
  onCelula?: (c: CelulaAnual) => void
  onAbrirLancamento?: (id: string) => void
}) {
  const [aberto, setAberto] = useState(false)
  const id = useId()

  return (
    <tbody className="border-t border-slate-100">
      <tr className="hover:bg-slate-50/70">
        <th scope="row" className="min-w-0 bg-white p-0 text-left font-normal">
          <button
            type="button"
            aria-expanded={aberto}
            aria-controls={aberto ? id : undefined}
            onClick={() => setAberto((a) => !a)}
            className="flex min-h-[44px] w-full min-w-0 items-center gap-1.5 px-2 py-2 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
          >
            <ChevronDown
              aria-hidden="true"
              className={cn(
                'size-3.5 shrink-0 text-slate-400 transition-transform duration-200 motion-reduce:transition-none',
                aberto && 'rotate-180',
              )}
            />
            <span className="min-w-0 flex-1 truncate text-xs font-semibold text-slate-800">
              {fonte.nome}
            </span>
            <span className="shrink-0 rounded-full bg-slate-100 px-1.5 text-[10px] font-medium tabular-nums text-slate-500">
              {fonte.quantidade}
            </span>
          </button>
        </th>
        {fonte.meses.map((v, i) => (
          <td key={MESES_MAIUSCULO[i]} className="p-0 text-right">
            <button
              type="button"
              onClick={() =>
                onCelula?.({
                  natureza,
                  indiceMes: i,
                  valor: v,
                  fonteId: fonte.id,
                  fonteNome: fonte.nome,
                })
              }
              title={`${fonte.nome} em ${MESES_MAIUSCULO[i]}: ${moeda(v)}`}
              aria-label={`Ver ${moeda(v)} de ${fonte.nome} em ${MESES_MAIUSCULO[i]}`}
              aria-haspopup="dialog"
              className={cn(
                'min-h-[36px] w-full whitespace-nowrap px-0.5 py-2 text-right text-[11px] tabular-nums hover:bg-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring',
                v === 0 ? 'text-slate-300' : CLASSE_VALOR[natureza],
              )}
            >
              {v === 0 ? '—' : moedaCelula(v)}
            </button>
          </td>
        ))}
        <td className="p-0 text-right">
          <button
            type="button"
            onClick={() =>
              onCelula?.({
                natureza,
                indiceMes: null,
                valor: fonte.total,
                fonteId: fonte.id,
                fonteNome: fonte.nome,
              })
            }
            title={`${fonte.nome} no ano: ${moeda(fonte.total)}`}
            aria-label={`Ver o total de ${fonte.nome} no ano (${moeda(fonte.total)})`}
            aria-haspopup="dialog"
            className={cn(
              'min-h-[36px] w-full whitespace-nowrap px-1 py-2 text-right text-[11px] font-bold tabular-nums hover:bg-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring',
              CLASSE_TOTAL[natureza],
            )}
          >
            {moedaCelula(fonte.total)}
          </button>
        </td>
      </tr>
      {aberto && (
        <tr id={id}>
          <td colSpan={COLUNAS} className="bg-slate-50/60 p-0">
            <div className="motion-safe:animate-in motion-safe:fade-in-0 motion-safe:duration-200 px-3 py-2">
              <DetalheFonte
                lancamentos={fonte.lancamentos}
                natureza={natureza}
                onAbrirLancamento={onAbrirLancamento}
              />
            </div>
          </td>
        </tr>
      )}
    </tbody>
  )
}

/** Seção da matriz (Renda, Devoluções ou Despesas por fonte) com suas fontes. */
function SecaoAnual({
  titulo,
  fontes,
  natureza,
  onCelula,
  onAbrirLancamento,
}: {
  titulo: string
  fontes: FonteAnual[]
  natureza: Natureza
  onCelula?: (c: CelulaAnual) => void
  onAbrirLancamento?: (id: string) => void
}) {
  return (
    <>
      <thead>
        <tr className="bg-slate-100/80">
          <th
            scope="colgroup"
            colSpan={COLUNAS}
            className="px-2 py-2 text-left text-xs font-semibold text-slate-700"
          >
            {titulo}
          </th>
        </tr>
      </thead>
      {fontes.length === 0 ? (
        <tbody>
          <tr>
            <td colSpan={COLUNAS} className="px-3 py-4 text-center text-sm text-slate-500">
              Nenhum lançamento neste ano.
            </td>
          </tr>
        </tbody>
      ) : (
        fontes.map((f) => (
          <LinhaFonteAnual
            key={`${natureza}-${f.id}`}
            fonte={f}
            natureza={natureza}
            onCelula={onCelula}
            onAbrirLancamento={onAbrirLancamento}
          />
        ))
      )}
    </>
  )
}

/** Linha de total (renda, devoluções, despesas ou resultado) com um valor por mês. */
function LinhaTotal({
  titulo,
  valores,
  total,
  cor,
  destaque,
  natureza,
  onCelula,
}: {
  titulo: string
  /** null = mês sem dado próprio na linha (ex.: acumulado antes do 1º mês com lançamentos) — mostra "—". */
  valores: Array<number | null>
  total: number
  cor: (v: number) => string
  destaque?: string
  natureza: Natureza | 'saldo'
  onCelula?: (c: CelulaAnual) => void
}) {
  return (
    <tr className={cn('border-t border-slate-200 font-bold', destaque)}>
      <th scope="row" className="min-w-0 truncate bg-inherit px-2 py-2 text-left text-xs">
        {titulo}
      </th>
      {valores.map((v, i) =>
        v === null ? (
          <td
            key={MESES_MAIUSCULO[i]}
            className="text-right text-[11px] tabular-nums text-slate-300"
          >
            —
          </td>
        ) : (
          <td key={MESES_MAIUSCULO[i]} className="p-0 text-right">
            <button
              type="button"
              onClick={() => onCelula?.({ natureza, indiceMes: i, valor: v })}
              title={`${titulo} em ${MESES_MAIUSCULO[i]}: ${moeda(v)}`}
              aria-label={`Ver ${moeda(v)} de ${titulo} em ${MESES_MAIUSCULO[i]}`}
              aria-haspopup="dialog"
              className={cn(
                'min-h-[36px] w-full whitespace-nowrap px-0.5 py-2 text-right text-[11px] tabular-nums hover:bg-white/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring',
                cor(v),
              )}
            >
              {moedaCelula(v)}
            </button>
          </td>
        ),
      )}
      <td className="p-0 text-right">
        <button
          type="button"
          onClick={() => onCelula?.({ natureza, indiceMes: null, valor: total })}
          title={`${titulo} no ano: ${moeda(total)}`}
          aria-label={`Ver o total de ${titulo} no ano (${moeda(total)})`}
          aria-haspopup="dialog"
          className={cn(
            'min-h-[36px] w-full whitespace-nowrap px-1 py-2 text-right text-[11px] font-bold tabular-nums hover:bg-white/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring',
            cor(total),
          )}
        >
          {moedaCelula(total)}
        </button>
      </td>
    </tr>
  )
}

const corRenda = () => 'text-emerald-700'
const corDespesa = () => 'text-rose-700'
const corSaldo = (v: number) =>
  v > 0 ? 'text-emerald-700' : v < 0 ? 'text-rose-700' : 'text-slate-600'

export function TabelaAnual({
  ano,
  anual,
  onCelula,
  onAbrirLancamento,
}: {
  ano: string
  anual: ResumoAnual
  onCelula?: (c: CelulaAnual) => void
  onAbrirLancamento?: (id: string) => void
}) {
  return (
    <div className="motion-safe:animate-in motion-safe:fade-in-0 motion-safe:duration-500 overflow-x-auto rounded-lg border border-slate-200 bg-white md:overflow-x-visible">
      {/* Larguras DECIDIDAS (table-fixed): fonte 15%, cada mês 5,6%, total
          10,8% — soma 100%. No celular a tabela ganha largura mínima e rola
          (14 colunas não cabem em 390 px); no desktop cabe sem rolagem. */}
      <table className="w-full min-w-[720px] table-fixed border-collapse text-sm md:min-w-0">
        <caption className="sr-only">
          Renda, despesas e resultado de {ano} por fonte e por mês. Cada célula abre o detalhamento
          do mês de {ano}.
        </caption>
        <colgroup>
          <col style={{ width: '15%' }} />
          {MESES_MAIUSCULO.map((m) => (
            <col key={m} style={{ width: '5.6%' }} />
          ))}
          <col style={{ width: '10.8%' }} />
        </colgroup>
        <thead className="bg-slate-50 text-[10px] uppercase tracking-wide text-slate-500">
          <tr>
            <th scope="col" className="min-w-0 bg-slate-50 px-2 py-2 text-left font-semibold">
              <span className="inline-flex items-center gap-1">
                Fonte <ChevronRight aria-hidden="true" className="size-3 text-slate-300" />
              </span>
            </th>
            {MESES_MAIUSCULO.map((m) => (
              <th key={m} scope="col" className="px-0.5 py-2 text-right font-semibold">
                {m}
              </th>
            ))}
            <th scope="col" className="px-1 py-2 text-right font-semibold">
              Total
            </th>
          </tr>
        </thead>

        <SecaoAnual
          titulo="Renda por fonte"
          fontes={anual.fontesRenda}
          natureza="renda"
          onCelula={onCelula}
          onAbrirLancamento={onAbrirLancamento}
        />
        <SecaoAnual
          titulo="Despesas por fonte"
          fontes={anual.fontesDespesas}
          natureza="despesa"
          onCelula={onCelula}
          onAbrirLancamento={onAbrirLancamento}
        />

        <tbody className="border-t-2 border-slate-300">
          <LinhaTotal
            titulo="Total de despesas"
            /* DESPESA LÍQUIDA (13/12/2026): o crédito de fatura abate a despesa do
               mês, igual ao card mensal. Assim `renda − despesas = resultado` vale
               em cada coluna da matriz. */
            valores={anual.despesasMes.map((v, i) => v - anual.devolucoesMes[i])}
            total={anual.despesas - anual.devolucoes}
            cor={corDespesa}
            destaque="bg-rose-50"
            natureza="despesa"
            onCelula={onCelula}
          />
          <LinhaTotal
            titulo="Resultado (renda − despesas)"
            valores={anual.saldoMes}
            total={anual.saldo}
            cor={corSaldo}
            destaque="bg-slate-100"
            natureza="saldo"
            onCelula={onCelula}
          />

          {/* SALDO ACUMULADO (ordem do dono, 14/12/2026): "o valor em conta de um
              mês seja somado com o valor do resultado no mês seguinte".
              Cada coluna é o acumulado no FIM daquele mês (acumulado anterior +
              resultado do mês), dentro do ano escolhido — o primeiro mês com
              lançamentos começa no próprio resultado, e os meses sem lançamentos
              HERDAM o acumulado anterior (não mostram "—"). Antes do primeiro
              mês com dados a linha mostra "—" (null). É um SALDO, não um total
              do ano: a coluna Total traz o acumulado de dezembro, último estado
              em conta, e não a soma dos 12. */}
          <LinhaTotal
            titulo="Saldo acumulado (fim do mês)"
            valores={anual.saldoAcumuladoMes}
            total={anual.saldoAcumuladoMes[11] ?? 0}
            cor={corSaldo}
            destaque="bg-emerald-50"
            natureza="saldo"
            onCelula={onCelula}
          />

          {/* TOTAL GERAL da renda: sem esta linha a pessoa vê o total de despesas
              e de resultado, mas nunca o de receita no ano. */}
          <LinhaTotal
            titulo="Total de renda"
            valores={anual.rendaMes}
            total={anual.renda}
            cor={corRenda}
            destaque="bg-emerald-50/60"
            natureza="renda"
            onCelula={onCelula}
          />
        </tbody>
      </table>
    </div>
  )
}

export default TabelaAnual
