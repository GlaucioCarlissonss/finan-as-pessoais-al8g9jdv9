/* Camada flutuante empilhável — pedido do dono (08/12/2026):
 *
 *   "todo e qualquer card que tenha informação apresente uma tela flutuante com
 *    a informação ou as informações, e dentro da tela flutuante ao clicar na
 *    informação ela apresente outra tela flutuante por cima, como a de edição,
 *    para ver no menor nível de detalhe da informação, e ao fechar volte para a
 *    tela anterior, e não a inicial."
 *
 * Como isso funciona aqui: cada camada é uma div `fixed inset-0` com
 * z-index = 50 + profundidade. Empilhar é só renderizar mais uma. Fechar a de
 * cima desmonta SÓ ela — a de baixo continua montada, com o mesmo estado
 * (mês, filtros, ordenação, rolagem preservada pelo navegador porque o nó não
 * é recriado). Nada de navegar para outra rota: a tela de trás nunca é
 * substituída.
 *
 * A camada de baixo fica visivelmente atrás (levemente reduzida e escurecida),
 * que é o que dá a leitura de "pilha" em vez de "outra tela".
 */
import { useEffect, useRef, type ReactNode } from 'react'
import { Button } from '@/components/ui/button'
import { cn } from '@/lib/utils'
import { ChevronLeft, X } from 'lucide-react'

export type CamadaProps = {
  /** 1 = primeira tela flutuante; 2 por cima dela; e assim por diante. */
  profundidade: number
  titulo: string
  subtitulo?: string
  /** Rótulo do botão de voltar; ausente = sem botão voltar (só o X). */
  rotuloVoltar?: string
  onFechar: () => void
  children: ReactNode
  rodape?: ReactNode
  /** Classe extra do cartão (largura). */
  className?: string
  /** Fecha ao clicar no fundo escuro. Padrão: sim, só na camada de cima. */
  fechaNoFundo?: boolean
  /** Elemento que recebe o foco ao abrir (acessibilidade). */
  focoInicial?: boolean
}

export function Camada({
  profundidade,
  titulo,
  subtitulo,
  rotuloVoltar,
  onFechar,
  children,
  rodape,
  className,
  fechaNoFundo = true,
  focoInicial = true,
}: CamadaProps) {
  const caixa = useRef<HTMLDivElement>(null)

  /* Esc fecha ESTA camada. O fundo não rola enquanto houver camada aberta.
     A rolagem da página de trás não é tocada: ela é `hidden` no body e volta
     ao valor anterior quando a ÚLTIMA camada desmonta (contador abaixo). */
  useEffect(() => {
    const anterior = Number(document.body.dataset.camadas || '0')
    document.body.dataset.camadas = String(anterior + 1)
    const overflowAntes = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    if (focoInicial && caixa.current) caixa.current.focus({ preventScroll: true })
    return () => {
      const agora = Number(document.body.dataset.camadas || '1') - 1
      document.body.dataset.camadas = String(agora)
      if (agora <= 0) document.body.style.overflow = overflowAntes
    }
  }, [focoInicial])

  useEffect(() => {
    const aoTeclar = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return
      // Só a camada do topo reage: se o evento já foi tratado por uma de cima,
      // ela marcou defaultPrevented.
      if (e.defaultPrevented) return
      e.preventDefault()
      onFechar()
    }
    document.addEventListener('keydown', aoTeclar)
    return () => document.removeEventListener('keydown', aoTeclar)
  }, [onFechar])

  const atras = Math.min(profundidade - 1, 3)

  return (
    <div
      className="fixed inset-0 flex items-end justify-center sm:items-center"
      style={{ zIndex: 50 + profundidade }}
    >
      <div
        aria-hidden="true"
        className="absolute inset-0 bg-slate-900/45"
        onClick={fechaNoFundo ? onFechar : undefined}
      />
      <div
        ref={caixa}
        role="dialog"
        aria-modal="true"
        aria-label={titulo}
        tabIndex={-1}
        className={cn(
          'relative flex max-h-[88dvh] w-full flex-col overflow-hidden rounded-t-2xl bg-white shadow-2xl outline-none transition-transform sm:max-w-2xl sm:rounded-2xl',
          className,
        )}
        style={{ transform: `translateY(${atras * 6}px)` }}
      >
        <div className="flex items-start justify-between gap-3 border-b border-slate-100 bg-[#F4F5F7] px-4 py-3">
          <div className="flex min-w-0 items-start gap-2">
            {rotuloVoltar && (
              <Button
                variant="ghost"
                size="icon"
                className="-ml-2 size-8 shrink-0"
                aria-label={rotuloVoltar}
                onClick={onFechar}
              >
                <ChevronLeft aria-hidden="true" className="size-4" />
              </Button>
            )}
            <div className="min-w-0">
              <p className="truncate text-sm font-bold text-[#1E2A4A]">{titulo}</p>
              {subtitulo && <p className="text-xs text-slate-500">{subtitulo}</p>}
            </div>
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

        <div className="min-h-0 flex-1 overflow-y-auto px-4 py-3">{children}</div>

        {rodape && <div className="border-t border-slate-100 px-4 py-3">{rodape}</div>}
      </div>
    </div>
  )
}

/** Linha clicável de dentro de uma camada (abre a próxima). */
export function LinhaAberta({
  titulo,
  detalhe,
  valor,
  valorCor,
  direita,
  onClick,
  rotuloAbrir,
}: {
  titulo: string
  detalhe?: ReactNode
  valor?: string
  valorCor?: 'receita' | 'despesa' | 'neutro'
  direita?: ReactNode
  onClick: () => void
  rotuloAbrir: string
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={rotuloAbrir}
      className="flex w-full items-start gap-3 rounded-lg px-1 py-2.5 text-left hover:bg-slate-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
    >
      <div className="min-w-0 flex-1">
        <p className="break-words text-sm font-medium text-slate-900">{titulo}</p>
        {detalhe && <div className="mt-0.5 text-xs text-slate-500">{detalhe}</div>}
      </div>
      {valor && (
        <span
          className={cn(
            'shrink-0 text-sm font-semibold tabular-nums',
            valorCor === 'receita' && 'text-emerald-600',
            valorCor === 'despesa' && 'text-rose-600',
            (!valorCor || valorCor === 'neutro') && 'text-slate-800',
          )}
        >
          {valor}
        </span>
      )}
      {direita}
    </button>
  )
}

/** Par rótulo/valor do detalhe. */
export function CampoDetalhe({ rotulo, children }: { rotulo: string; children: ReactNode }) {
  return (
    <div className="flex items-start justify-between gap-3 border-b border-slate-100 py-2">
      <dt className="shrink-0 text-xs font-medium text-slate-400">{rotulo}</dt>
      <dd className="min-w-0 break-words text-right text-sm text-slate-700">{children}</dd>
    </div>
  )
}
