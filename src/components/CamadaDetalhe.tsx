/* CAMADA DE DETALHE — nível 1 de um painel que NÃO é lista de lançamentos.
 *
 * Pedido do dono (09/12/2026), literal: "todo e qualquer card que tenha
 * informação apresente uma tela flutuante com a informação ou as informações, e
 * dentro da tela flutuante ao clicar na informação ela apresente outra tela
 * flutuante por cima, como a de edição ... e ao fechar volte para a tela
 * anterior, e não a inicial" e "todo gráfico, todo número, seja clicável e abra
 * a tela flutuante com o detalhamento da informação".
 *
 * Categorias, Orçamentos, Objetivos, Recorrentes e WhatsApp não têm "a lista que
 * forma o número": o que elas têm é um FICHA — o registro com todos os campos.
 * Antes isso era resolvido com modal de edição, que é outra coisa: editar não é
 * detalhar, e quem clicava num card para ver o dado caía num formulário.
 *
 * Aqui a ficha é uma camada da pilha única (Camada), com as mesmas garantias:
 * Esc fecha só o topo, o foco volta para quem abriu, fechar devolve a tela de
 * trás intacta. Dentro dela, `Acao` abre a camada seguinte (edição, exclusão,
 * o que a tela quiser) — e essa camada de cima, ao fechar, volta para a ficha.
 */
import type { ReactNode } from 'react'
import { Camada, CampoDetalhe } from '@/components/Camada'
import { ChevronRight } from 'lucide-react'
import { cn } from '@/lib/utils'

export type Campo = {
  rotulo: string
  valor: ReactNode
  /** Rótulo do botão que envolve o valor (acessibilidade), quando clicável. */
  rotuloAbrir?: string
  /** Abre a camada seguinte (edição, exclusão, lista relacionada). */
  onClick?: () => void
}

/**
 * Ficha de um registro na pilha.
 *
 * `profundidade` 1 quando a ficha é a primeira camada (card da tela); 2 quando
 * ela abre de dentro de outro painel.
 */
export function CamadaDetalhe({
  aberta,
  profundidade = 1,
  titulo,
  subtitulo,
  destaque,
  campos,
  nota,
  rodape,
  onFechar,
  className,
}: {
  aberta: boolean
  profundidade?: number
  titulo: string
  subtitulo?: string
  /** Bloco no topo: o número/nome principal do registro, já formatado. */
  destaque?: ReactNode
  campos: Campo[]
  /** Linha explicativa no rodapé (de onde vem o número, o que ele não inclui). */
  nota?: string
  rodape?: ReactNode
  onFechar: () => void
  className?: string
}) {
  if (!aberta) return null

  return (
    <Camada
      profundidade={profundidade}
      titulo={titulo}
      subtitulo={subtitulo}
      onFechar={onFechar}
      className={cn('sm:max-w-lg', className)}
      rodape={rodape ?? (nota ? <p className="text-xs text-slate-500">{nota}</p> : undefined)}
    >
      {destaque && <div className="mb-3 rounded-xl bg-slate-50 p-3">{destaque}</div>}

      <dl>
        {campos.map((c, i) => {
          const conteudo = <>{c.valor}</>
          return (
            <div key={c.rotulo + i} className="-mx-1 rounded px-1 hover:bg-slate-50/80">
              {c.onClick ? (
                <button
                  type="button"
                  onClick={c.onClick}
                  aria-label={c.rotuloAbrir || `Abrir ${c.rotulo}`}
                  aria-haspopup="dialog"
                  className="block w-full text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  <div className="flex items-center gap-2">
                    <div className="min-w-0 flex-1">
                      <CampoDetalhe rotulo={c.rotulo}>{conteudo}</CampoDetalhe>
                    </div>
                    <ChevronRight aria-hidden="true" className="size-4 shrink-0 text-slate-300" />
                  </div>
                </button>
              ) : (
                <CampoDetalhe rotulo={c.rotulo}>{conteudo}</CampoDetalhe>
              )}
            </div>
          )
        })}
      </dl>
    </Camada>
  )
}
