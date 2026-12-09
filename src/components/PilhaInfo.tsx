/* PILHA DE INFORMAÇÃO — nível 1 de um número que NÃO é soma de lançamentos.
 *
 * Pedido do dono (09/12/2026): "todo e qualquer card que tenha informação
 * apresente uma tela flutuante com a informação ou as informações, e dentro da
 * tela flutuante ao clicar na informação ela apresente outra tela flutuante por
 * cima ... e ao fechar volte para a tela anterior, e não a inicial".
 *
 * Há números que não são "a soma de uma lista": saldo (saldo inicial + entradas
 * − saídas), resultado (renda − despesas), "ainda posso gastar" (limite −
 * realizado). Abrir só a lista desses números faria o rodapé não fechar com o
 * card — que é justamente o defeito que o dono já reclamou. Então a camada 1
 * mostra a COMPOSIÇÃO (cada parcela com o seu valor) e, quando uma parcela é
 * feita de lançamentos, clicar nela abre a lista no nível 2 (e o detalhe do
 * lançamento no 3). Fechar volta um nível por vez.
 *
 * Usado por Início, Contas e Dashboard Financeiro — as telas chamam este
 * componente em vez de montar a própria pilha.
 */
import { useEffect, useState } from 'react'
import type { Cartao, Categoria, Conta, Lancamento } from '@/lib/dados'
import { Camada } from '@/components/Camada'
import { PilhaLancamentos, type ModoSoma } from '@/components/PilhaLancamentos'
import { ChevronRight } from 'lucide-react'
import { cn } from '@/lib/utils'

export type ItemInfo = {
  rotulo: string
  valor: string
  /** Texto pequeno abaixo do valor (o critério do número). */
  nota?: string
  cor?: 'receita' | 'despesa' | 'neutro'
  /** Lançamentos que formam este valor: abrem a lista no nível 2. */
  lista?: Lancamento[]
  /** Total do card, já calculado pela tela (não é parseado de texto). */
  total?: number
  /** Como o rodapé da lista soma (saldo = 'com', soma simples = 'sem'). */
  modo?: ModoSoma
  /** Valor de ajuste que não é lançamento (ex.: saldo inicial). */
  ajuste?: number
  /** Rótulo do botão que envolve o valor (acessibilidade). */
  rotuloAbrir?: string
}

export function PilhaInfo({
  aberta,
  titulo,
  subtitulo,
  itens,
  rodape,
  categorias,
  contas,
  cartoes,
  lancamentos,
  podeEditar = true,
  onSalvo,
  onFechar,
}: {
  aberta: boolean
  titulo: string
  subtitulo?: string
  itens: ItemInfo[]
  rodape?: string
  categorias: Categoria[]
  contas: Conta[]
  cartoes: Cartao[]
  lancamentos?: Lancamento[]
  podeEditar?: boolean
  onSalvo?: () => void
  onFechar: () => void
}) {
  const [indice, setIndice] = useState<number | null>(null)

  /* Fechar a composição zera a pilha inteira. */
  useEffect(() => {
    if (!aberta) setIndice(null)
  }, [aberta])

  if (!aberta) return null

  const item = indice === null ? null : itens[indice]

  return (
    <>
      <Camada
        profundidade={1}
        titulo={titulo}
        subtitulo={subtitulo}
        rotuloVoltar={undefined}
        onFechar={onFechar}
        className="sm:max-w-lg"
        rodape={
          <p className="text-xs text-slate-500">
            {rodape || 'Toque em uma linha com lançamentos para abrir a lista que a forma.'}
          </p>
        }
      >
        <dl className="divide-y divide-slate-100">
          {itens.map((it, i) => {
            const abre = Boolean(it.lista && it.lista.length > 0)
            const conteudo = (
              <>
                <div className="min-w-0 flex-1">
                  <dt className="text-sm font-medium text-slate-700">{it.rotulo}</dt>
                  {it.nota && <dd className="mt-0.5 text-xs text-slate-500">{it.nota}</dd>}
                </div>
                <dd
                  className={cn(
                    'shrink-0 text-sm font-bold tabular-nums',
                    it.cor === 'receita' && 'text-emerald-600',
                    it.cor === 'despesa' && 'text-rose-600',
                    (!it.cor || it.cor === 'neutro') && 'text-slate-900',
                  )}
                >
                  {it.valor}
                </dd>
                {abre && (
                  <ChevronRight
                    aria-hidden="true"
                    className="mt-0.5 size-4 shrink-0 text-slate-300"
                  />
                )}
              </>
            )
            return (
              <div key={it.rotulo + i} className="py-1">
                {abre ? (
                  <button
                    type="button"
                    onClick={() => setIndice(i)}
                    aria-label={it.rotuloAbrir || `Ver os lançamentos de ${it.rotulo}`}
                    aria-haspopup="dialog"
                    className="flex w-full items-start gap-3 rounded-lg px-1 py-2 text-left hover:bg-slate-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  >
                    {conteudo}
                  </button>
                ) : (
                  <div className="flex items-start gap-3 px-1 py-2">{conteudo}</div>
                )}
              </div>
            )
          })}
        </dl>
      </Camada>

      {/* Nível 2: a lista da linha clicada (detalhe e edição por cima dela). */}
      <PilhaLancamentos
        aberta={item !== null}
        profundidadeBase={2}
        titulo={item ? item.rotulo : ''}
        subtitulo={
          item ? `${subtitulo || titulo} · ${item.lista ? item.lista.length : 0} lançamento(s)` : ''
        }
        lista={item?.lista || []}
        total={item?.total ?? 0}
        modo={item?.modo || 'sem'}
        ajuste={item?.ajuste || 0}
        categorias={categorias}
        contas={contas}
        cartoes={cartoes}
        lancamentos={lancamentos}
        podeEditar={podeEditar}
        onSalvo={onSalvo}
        onFechar={() => setIndice(null)}
      />
    </>
  )
}
