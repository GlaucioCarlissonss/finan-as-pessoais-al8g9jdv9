/* Item de sanfona do Dashboard Financeiro: uma linha por fonte (conta), que
   expande com animação e mostra a tabela de lançamentos (cards no mobile). */
import { useState } from 'react'
import type { GrupoFonte } from '@/types/financeiro'
import { moeda, rotuloData } from '@/lib/format'
import { cn } from '@/lib/utils'
import { ChevronDown, Paperclip } from 'lucide-react'

type Props = {
  grupo: GrupoFonte
  tipo: 'receita' | 'despesa'
}

export function ItemFonte({ grupo, tipo }: Props) {
  const [aberto, setAberto] = useState(false)
  const positivo = tipo === 'receita'

  return (
    <div className="overflow-hidden rounded-lg border border-slate-200 bg-white">
      <button
        type="button"
        aria-expanded={aberto}
        onClick={() => setAberto((a) => !a)}
        className={cn(
          'flex min-h-[44px] w-full items-center gap-3 px-3 py-2.5 text-left transition-colors hover:bg-slate-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring',
          positivo ? 'hover:bg-emerald-50/50' : 'hover:bg-rose-50/50',
        )}
      >
        <ChevronDown
          aria-hidden="true"
          className={cn(
            'size-4 shrink-0 text-slate-400 transition-transform duration-200 motion-reduce:transition-none',
            aberto && 'rotate-180',
          )}
        />
        <span className="min-w-0 flex-1 truncate text-sm font-semibold text-slate-800">
          {grupo.nome}
        </span>
        <span className="shrink-0 rounded-full bg-slate-100 px-2 py-0.5 text-xs font-medium text-slate-500 tabular-nums">
          {grupo.quantidade} lanc.
        </span>
        <span
          className={cn(
            'shrink-0 text-sm font-bold tabular-nums',
            positivo ? 'text-emerald-600' : 'text-rose-600',
          )}
        >
          {moeda(grupo.total)}
        </span>
      </button>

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
            {/* Desktop: tabela */}
            <table className="hidden w-full text-sm md:table">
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
                    Anexo
                  </th>
                  <th scope="col" className="py-1.5 text-right font-medium">
                    Valor
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {grupo.lancamentos.map((l) => (
                  <tr key={l.id}>
                    <td className="py-2 pr-2 text-slate-800">{l.descricao || '—'}</td>
                    <td className="py-2 pr-2 text-slate-600">{l.categoria}</td>
                    <td className="py-2 pr-2 text-slate-600">{l.destino}</td>
                    <td className="whitespace-nowrap py-2 pr-2 text-slate-600">
                      {rotuloData(l.data)}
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
                      className={cn(
                        'py-2 text-right font-semibold tabular-nums',
                        positivo ? 'text-emerald-600' : 'text-rose-600',
                      )}
                    >
                      {moeda(l.valor)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>

            {/* Mobile: cards empilhados por lançamento */}
            <ul role="list" className="space-y-2 md:hidden">
              {grupo.lancamentos.map((l) => (
                <li key={l.id} className="rounded-lg border border-slate-100 bg-slate-50/60 p-3">
                  <div className="flex items-start justify-between gap-2">
                    <p className="min-w-0 truncate text-sm font-medium text-slate-800">
                      {l.descricao || '—'}
                    </p>
                    <span
                      className={cn(
                        'shrink-0 text-sm font-bold tabular-nums',
                        positivo ? 'text-emerald-600' : 'text-rose-600',
                      )}
                    >
                      {moeda(l.valor)}
                    </span>
                  </div>
                  <dl className="mt-1.5 grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 text-xs text-slate-500">
                    <dt className="font-medium text-slate-400">Categoria</dt>
                    <dd className="min-w-0 truncate">{l.categoria}</dd>
                    <dt className="font-medium text-slate-400">Forma de pagamento</dt>
                    <dd className="min-w-0 truncate">{l.destino}</dd>
                    <dt className="font-medium text-slate-400">Data</dt>
                    <dd>{rotuloData(l.data)}</dd>
                    <dt className="font-medium text-slate-400">Anexo</dt>
                    <dd className="min-w-0 truncate">
                      {l.anexo && l.anexoNome ? (
                        <a
                          href={l.anexo}
                          target="_blank"
                          rel="noopener noreferrer"
                          aria-label={`Abrir anexo de ${l.descricao || 'lançamento'}`}
                          className="inline-flex items-center gap-1 rounded font-medium text-blue-600 underline-offset-2 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                        >
                          <Paperclip aria-hidden="true" className="size-3 shrink-0" />
                          <span className="truncate">{l.anexoNome}</span>
                        </a>
                      ) : (
                        <span aria-label="Sem anexo">—</span>
                      )}
                    </dd>
                  </dl>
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
