/* PILHA DE PAINÉIS — motor ÚNICO de tela flutuante da aplicação.
 *
 * Pedido do dono (08/12/2026, repetido em 09/12/2026), literal:
 *
 *   "todo e qualquer card que tenha informação apresente uma tela flutuante com
 *    a informação ou as informações, e dentro da tela flutuante ao clicar na
 *    informação ela apresente outra tela flutuante por cima, como a de edição,
 *    para ver no menor nível de detalhe da informação, e ao fechar volte para a
 *    tela anterior, e não a inicial."
 *
 *   "todo gráfico, todo número, seja clicável e abra a tela flutuante com o
 *    detalhamento da informação."
 *
 * Nenhuma tela monta a sua própria pilha: todas usam este componente (Camada) e
 * a lista pronta de `PilhaLancamentos`. O que este arquivo garante, e que antes
 * não era garantido:
 *
 *   1. ESC FECHA SÓ A CAMADA DO TOPO. Antes cada camada escutava o `keydown` no
 *      documento e a de baixo, registrada primeiro, fechava antes — apertar Esc
 *      com lista + detalhe abertos voltava para a tela inicial em vez de voltar
 *      para a lista. Agora há UM registro de pilha (abaixo) e só o topo reage.
 *   2. O FOCO DE TECLADO VOLTA ao elemento que abriu o painel: cada camada
 *      guarda o `document.activeElement` do instante em que montou e devolve o
 *      foco a ele ao fechar.
 *   3. A ROLAGEM DA TELA DE TRÁS não vai a zero: o `body` é travado por
 *      contador e volta ao valor anterior só quando a ÚLTIMA camada fecha.
 *   4. Fechar desmonta SÓ a camada do topo. A de baixo continua montada com o
 *      mesmo estado (mês, filtros, ordenação e rolagem), porque o nó não é
 *      recriado nem há navegação de rota.
 *
 * A camada de baixo fica visivelmente atrás (levemente deslocada), que é o que
 * dá a leitura de "pilha" em vez de "outra tela".
 *
 * DESTRAVAMENTO (13/12/2026, defeito medido): fechar esta camada enquanto um
 * diálogo do Radix ainda estava aberto podia deixar `body.pointerEvents = 'none'`
 * — tela morta. A limpeza agora chama `restaurarTela()` de `@/lib/camadas`, que
 * só destrava quando não sobrou NENHUM diálogo na tela.
 */
import { useEffect, useRef, type ReactNode } from 'react'
import { Button } from '@/components/ui/button'
import { cn } from '@/lib/utils'
import { ChevronLeft, X } from 'lucide-react'
import { instalarRestaurador, restaurarTela } from '@/lib/camadas'

/* ------------------------------------------------------------------ *
 * Registro da pilha (um só, para a aplicação inteira)                *
 * ------------------------------------------------------------------ */

type EntradaPilha = { id: number; fechar: () => void }

let sequencia = 0
const pilha: EntradaPilha[] = []
let escInstalado = false

function empilhar(entrada: EntradaPilha) {
  pilha.push(entrada)
}
function desempilhar(id: number) {
  const i = pilha.findIndex((e) => e.id === id)
  if (i >= 0) pilha.splice(i, 1)
}

/** A camada do topo é a única que responde ao Esc e ao clique no fundo. */
export function ehTopoDaPilha(id: number): boolean {
  return pilha.length > 0 && pilha[pilha.length - 1].id === id
}

/** Quantas camadas estão abertas agora (útil para teste e para o rodapé). */
export function profundidadeDaPilha(): number {
  return pilha.length
}

/**
 * Um único ouvinte de teclado no documento. Ele olha o TOPO da pilha, e não a
 * camada que registrou o ouvinte — é isso que faz o Esc subir um nível por vez.
 */
function instalarEsc() {
  if (escInstalado) return
  escInstalado = true
  document.addEventListener('keydown', (e) => {
    if (e.key !== 'Escape' || e.defaultPrevented) return
    /* Modal do Radix aberto por cima (edição de lançamento, confirmação de
       exclusão) trata o próprio Esc: o dele fecha o modal, não a camada. */
    const modalAcima = document.querySelector(
      '[role="dialog"][data-state="open"], [role="alertdialog"][data-state="open"]',
    )
    if (modalAcima) return
    const topo = pilha[pilha.length - 1]
    if (!topo) return
    e.preventDefault()
    topo.fechar()
  })
}

/* ------------------------------------------------------------------ *
 * Camada                                                             *
 * ------------------------------------------------------------------ */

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
  const idRef = useRef(0)
  if (idRef.current === 0) idRef.current = ++sequencia
  /* O onFechar muda de identidade a cada render; o registro guarda a versão
     mais nova sem precisar re-empilhar. */
  const fecharRef = useRef(onFechar)
  fecharRef.current = onFechar

  useEffect(() => {
    instalarEsc()
    instalarRestaurador()
    const id = idRef.current
    const origem = document.activeElement instanceof HTMLElement ? document.activeElement : null

    empilhar({ id, fechar: () => fecharRef.current() })

    /* Rolagem do body travada por contador: só destrava na última camada. */
    const abertasAntes = Number(document.body.dataset.camadas || '0')
    document.body.dataset.camadas = String(abertasAntes + 1)
    const overflowAntes = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    if (focoInicial && caixa.current) caixa.current.focus({ preventScroll: true })

    return () => {
      desempilhar(id)
      const abertasAgora = Number(document.body.dataset.camadas || '1') - 1
      document.body.dataset.camadas = String(Math.max(0, abertasAgora))
      if (abertasAgora <= 0) document.body.style.overflow = overflowAntes
      /* Esta camada sai do DOM logo depois; se não houver mais diálogo na tela,
         destrava de vez (o Radix pode ter deixado `pointer-events: none`). */
      setTimeout(restaurarTela, 0)
      /* Foco volta para quem abriu esta camada. Se a origem já não está no
         documento (fechou a pilha inteira), o foco fica com a camada de baixo,
         que faz a mesma devolução quando fechar. */
      if (origem && document.contains(origem)) origem.focus({ preventScroll: true })
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const atras = Math.min(profundidade - 1, 3)

  return (
    <div
      className="fixed inset-0 flex items-end justify-center sm:items-center"
      style={{ zIndex: 50 + profundidade }}
    >
      <div
        aria-hidden="true"
        className="absolute inset-0 bg-slate-900/45"
        onClick={() => {
          if (!fechaNoFundo) return
          if (!ehTopoDaPilha(idRef.current)) return
          onFechar()
        }}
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

/* ------------------------------------------------------------------ *
 * Peças das camadas                                                  *
 * ------------------------------------------------------------------ */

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
      aria-haspopup="dialog"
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

/**
 * Número clicável dentro de um card: é o que faz "todo número abrir o
 * detalhamento" sem esconder a origem do clique. Sempre `type="button"`, com
 * `aria-haspopup="dialog"` e foco visível.
 */
export function NumeroAberto({
  valor,
  rotuloAbrir,
  onClick,
  className,
  children,
}: {
  valor?: string
  rotuloAbrir: string
  onClick: () => void
  className?: string
  children?: ReactNode
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={rotuloAbrir}
      aria-haspopup="dialog"
      className={cn(
        'rounded-md text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
        className,
      )}
    >
      {children ?? valor}
    </button>
  )
}
