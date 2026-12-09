/* Visão anual do Dashboard Financeiro: matriz tipo planilha (uma coluna por mês,
   uma linha por fonte), com sanfona por fonte, totais e saldo por mês.

   CORREÇÃO DE DINHEIRO (08/12/2026): a matriz somava estorno/desconto de fatura
   como receita. Agora há três seções — Renda, Devoluções e estornos, Despesas —
   e a linha de saldo é renda − despesas + devoluções. */
import { useId, useState } from 'react'
import type { FonteAnual, LancamentoGrid, ResumoAnual } from '@/types/financeiro'
import { MESES_ABREV, moeda, rotuloData, rotuloMes } from '@/lib/format'
import { Skeleton } from '@/components/ui/skeleton'
import { cn } from '@/lib/utils'
import { ChevronDown, Paperclip } from 'lucide-react'

/** Colunas da matriz: fonte + 12 meses + total. */
const COLUNAS = 14
const MESES_MAIUSCULO = MESES_ABREV.map((m) => m.toUpperCase())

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
type Natureza = 'renda' | 'devolucao' | 'despesa'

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
}: {
  lancamentos: LancamentoGrid[]
  natureza: Natureza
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
            <tr key={l.id}>
              <td className="py-2 pr-2 text-slate-800">{l.descricao || '—'}</td>
              <td className="py-2 pr-2 text-slate-600">{l.categoria}</td>
              <td className="py-2 pr-2 text-slate-600">{l.destino}</td>
              <td className="whitespace-nowrap py-2 pr-2 text-slate-600">{rotuloData(l.data)}</td>
              <td className="whitespace-nowrap py-2 pr-2 text-slate-600">
                {rotuloMes(l.data.slice(0, 7))}
              </td>
              <td className="py-2 pr-2">
                {l.anexo && l.anexoNome ? (
                  <a
                    href={l.anexo}
                    target="_blank"
                    rel="noopener noreferrer"
                    aria-label={`Abrir anexo de ${l.descricao || 'lançamento'}`}
                    className="inline-flex max-w-[12rem] items-center gap-1 rounded font-medium text-blue-600 underline-offset-2 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  >
                    <Paperclip aria-hidden="true" className="size-3.5 shrink-0" />
                    <span className="truncate">{l.anexoNome}</span>
                  </a>
                ) : (
                  <span aria-label="Sem anexo" className="text-slate-300">
                    —
                  </span>
                )}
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
function LinhaFonteAnual({ fonte, natureza }: { fonte: FonteAnual; natureza: Natureza }) {
  const [aberto, setAberto] = useState(false)
  const id = useId()

  return (
    <tbody className="border-t border-slate-100">
      <tr className="hover:bg-slate-50/70">
        <th
          scope="row"
          className="sticky left-0 z-[1] min-w-[12rem] max-w-[14rem] bg-white p-0 text-left font-normal"
        >
          <button
            type="button"
            aria-expanded={aberto}
            aria-controls={aberto ? id : undefined}
            onClick={() => setAberto((a) => !a)}
            className="flex min-h-[44px] w-full items-center gap-2 px-3 py-2 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
          >
            <ChevronDown
              aria-hidden="true"
              className={cn(
                'size-4 shrink-0 text-slate-400 transition-transform duration-200 motion-reduce:transition-none',
                aberto && 'rotate-180',
              )}
            />
            <span className="min-w-0 flex-1 truncate text-sm font-semibold text-slate-800">
              {fonte.nome}
            </span>
            <span className="shrink-0 rounded-full bg-slate-100 px-1.5 text-xs font-medium text-slate-500 tabular-nums">
              {fonte.quantidade}
            </span>
          </button>
        </th>
        {fonte.meses.map((v, i) => (
          <td
            key={MESES_MAIUSCULO[i]}
            className={cn(
              'whitespace-nowrap px-2 py-2 text-right tabular-nums',
              v === 0 ? 'text-slate-300' : CLASSE_VALOR[natureza],
            )}
          >
            {v === 0 ? '—' : moeda(v)}
          </td>
        ))}
        <td
          className={cn(
            'whitespace-nowrap px-2 py-2 text-right font-bold tabular-nums',
            CLASSE_TOTAL[natureza],
          )}
        >
          {moeda(fonte.total)}
        </td>
      </tr>
      {aberto && (
        <tr id={id}>
          <td colSpan={COLUNAS} className="bg-slate-50/60 p-0">
            <div className="motion-safe:animate-in motion-safe:fade-in-0 motion-safe:duration-200 px-3 py-2">
              <DetalheFonte lancamentos={fonte.lancamentos} natureza={natureza} />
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
}: {
  titulo: string
  fontes: FonteAnual[]
  natureza: Natureza
}) {
  return (
    <>
      <thead>
        <tr className="bg-slate-100/80">
          <th
            scope="colgroup"
            colSpan={COLUNAS}
            className="px-3 py-2 text-left text-sm font-semibold text-slate-700"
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
          <LinhaFonteAnual key={`${natureza}-${f.id}`} fonte={f} natureza={natureza} />
        ))
      )}
    </>
  )
}

/** Linha de total (renda, devoluções, despesas ou saldo) com um valor por mês. */
function LinhaTotal({
  titulo,
  valores,
  total,
  cor,
  destaque,
}: {
  titulo: string
  valores: number[]
  total: number
  cor: (v: number) => string
  destaque?: string
}) {
  return (
    <tr className={cn('border-t border-slate-200 font-bold', destaque)}>
      <th scope="row" className="sticky left-0 z-[1] bg-inherit px-3 py-2 text-left text-sm">
        {titulo}
      </th>
      {valores.map((v, i) => (
        <td
          key={MESES_MAIUSCULO[i]}
          className={cn('whitespace-nowrap px-2 py-2 text-right tabular-nums', cor(v))}
        >
          {moeda(v)}
        </td>
      ))}
      <td className={cn('whitespace-nowrap px-2 py-2 text-right tabular-nums', cor(total))}>
        {moeda(total)}
      </td>
    </tr>
  )
}

const corRenda = () => 'text-emerald-700'
const corDevolucao = () => 'text-teal-700'
const corDespesa = () => 'text-rose-700'
const corSaldo = (v: number) =>
  v > 0 ? 'text-emerald-700' : v < 0 ? 'text-rose-700' : 'text-slate-600'

export function TabelaAnual({ ano, anual }: { ano: string; anual: ResumoAnual }) {
  return (
    <div className="motion-safe:animate-in motion-safe:fade-in-0 motion-safe:duration-500 overflow-x-auto rounded-lg border border-slate-200 bg-white">
      <table className="w-full min-w-[900px] border-collapse text-sm">
        <caption className="sr-only">
          Renda, devoluções, despesas e resultado de {ano} por fonte e por mês
        </caption>
        <thead className="bg-slate-50 text-xs uppercase tracking-wide text-slate-500">
          <tr>
            <th
              scope="col"
              className="sticky left-0 z-[2] bg-slate-50 px-3 py-2 text-left font-semibold"
            >
              Fonte
            </th>
            {MESES_MAIUSCULO.map((m) => (
              <th key={m} scope="col" className="px-2 py-2 text-right font-semibold">
                {m}
              </th>
            ))}
            <th scope="col" className="px-2 py-2 text-right font-semibold">
              Total
            </th>
          </tr>
        </thead>

        <SecaoAnual titulo="Renda por fonte" fontes={anual.fontesRenda} natureza="renda" />
        <SecaoAnual
          titulo="Devoluções e estornos por fonte"
          fontes={anual.fontesDevolucoes}
          natureza="devolucao"
        />
        <SecaoAnual titulo="Despesas por fonte" fontes={anual.fontesDespesas} natureza="despesa" />

        <tbody className="border-t-2 border-slate-300">
          <LinhaTotal
            titulo="Total de renda"
            valores={anual.rendaMes}
            total={anual.renda}
            cor={corRenda}
            destaque="bg-emerald-50"
          />
          <LinhaTotal
            titulo="Total de devoluções"
            valores={anual.devolucoesMes}
            total={anual.devolucoes}
            cor={corDevolucao}
            destaque="bg-teal-50"
          />
          <LinhaTotal
            titulo="Total de despesas"
            valores={anual.despesasMes}
            total={anual.despesas}
            cor={corDespesa}
            destaque="bg-rose-50"
          />
          <LinhaTotal
            titulo="Resultado (renda − despesas + devoluções)"
            valores={anual.saldoMes}
            total={anual.saldo}
            cor={corSaldo}
            destaque="bg-slate-100"
          />
        </tbody>
      </table>
    </div>
  )
}

export default TabelaAnual
