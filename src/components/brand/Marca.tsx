// src/components/brand/Marca.tsx
// Identidade IARX do app — fonte única da marca do Meu Bolso.
//
// Hierarquia definida pelo dono (07/12/2026): o NOME DA FERRAMENTA vem primeiro
// e em destaque; o IARX vem abaixo, em corpo menor, como assinatura ("by IARX").
// NUNCA "IARX — Meu Bolso". Nenhuma lógica funcional — apenas identidade visual.
import { cn } from '@/lib/utils'
import { ArteIarx } from '@/components/brand/ArteIarx'

/** Paleta institucional IARX — a mesma dos demais apps. */
export const IARX = {
  amarelo: '#E5C05B',
  azulClaro: '#4A7EB5',
  azulMarinho: '#1E2A4A',
  vermelho: '#D42B2E',
  neutro: '#1D1D1D',
  branco: '#FFFFFF',
} as const

/** Símbolo: 4 barras diagonais (amarelo, azul claro, marinho, vermelho). */
export function BarrasIarx({
  className,
  tamanho = 32,
  tonClaro = false,
}: {
  className?: string
  tamanho?: number
  /** true quando o fundo é escuro (a barra marinho vira branca) */
  tonClaro?: boolean
}) {
  const largura = tamanho * (34 / 32)
  return (
    <svg
      viewBox="0 0 34 32"
      width={largura}
      height={tamanho}
      role="img"
      aria-label="Símbolo IARX"
      focusable="false"
      className={cn('shrink-0', className)}
    >
      <g transform="skewX(-14)">
        <rect x="8" y="2" width="4.6" height="28" rx="1" fill={IARX.amarelo} />
        <rect x="14.6" y="2" width="4.6" height="28" rx="1" fill={IARX.azulClaro} />
        <rect
          x="21.2"
          y="2"
          width="4.6"
          height="28"
          rx="1"
          fill={tonClaro ? IARX.branco : IARX.azulMarinho}
        />
        <rect x="27.8" y="2" width="4.6" height="28" rx="1" fill={IARX.vermelho} />
      </g>
    </svg>
  )
}

/**
 * Linhas do rodapé — as 4 barras da marca em versão discreta.
 *
 * Pedido do dono (07/12/2026): a logo com as linhas verticais não deve
 * aparecer junto do nome. As barras descem para o rodapé como uma faixa fina
 * de cores, com opacidade baixa.
 */
export function LinhasIarx({
  className,
  altura = 3,
  largura = 28,
  opacidade = 0.55,
}: {
  className?: string
  altura?: number
  largura?: number
  opacidade?: number
}) {
  const faixas = [IARX.amarelo, IARX.azulClaro, IARX.azulMarinho, IARX.vermelho]
  return (
    <span
      role="presentation"
      aria-hidden="true"
      className={cn('inline-flex items-stretch overflow-hidden rounded-[1px] shrink-0', className)}
      style={{ height: altura, width: largura, opacity: opacidade }}
    >
      {faixas.map((cor) => (
        <span key={cor} className="flex-1" style={{ backgroundColor: cor }} />
      ))}
    </span>
  )
}

/** Assinatura "by IARX" — chancela que acompanha o nome da ferramenta, SEM símbolo. */
export function AssinaturaIarx({
  className,
  tonClaro = false,
}: {
  className?: string
  tonClaro?: boolean
}) {
  // Ord. do dono (07/12/2026): "by" + a ARTE oficial, sem as linhas.
  // As linhas verticais ficam só na logo principal.
  return (
    <span className={cn('inline-flex items-center gap-1 select-none', className)}>
      <span
        className={cn('text-[10px] font-medium', tonClaro ? 'text-slate-300' : 'text-slate-500')}
      >
        by
      </span>
      <ArteIarx altura={11} />
    </span>
  )
}

/** Marca completa: ferramenta grande em cima, "by IARX" pequeno embaixo. */
export function MarcaFerramenta({
  ferramenta,
  descricao,
  className,
  tonClaro = false,
  tamanhoSimbolo = 30,
  comAssinatura = true,
}: {
  ferramenta: string
  descricao?: string
  className?: string
  tonClaro?: boolean
  tamanhoSimbolo?: number
  comAssinatura?: boolean
}) {
  // Ord. do dono (07/12/2026): a logo PRINCIPAL mantém o símbolo de barras.
  return (
    <span className={cn('flex items-center gap-2.5 min-w-0', className)}>
      <BarrasIarx tamanho={tamanhoSimbolo} tonClaro={tonClaro} />
      <span className="flex flex-col leading-none min-w-0">
        <span
          className={cn(
            'text-lg font-extrabold tracking-tight truncate',
            tonClaro ? 'text-white' : 'text-[#1E2A4A]',
          )}
        >
          {ferramenta}
        </span>
        {descricao && (
          <span className="mt-1 flex items-center gap-1 whitespace-nowrap">
            <span
              className={cn(
                'text-[11px] font-medium leading-none truncate',
                tonClaro ? 'text-slate-400' : 'text-slate-500',
              )}
            >
              {descricao}
            </span>
            {comAssinatura && <AssinaturaIarx tonClaro={tonClaro} />}
          </span>
        )}
        {!descricao && comAssinatura && <AssinaturaIarx className="mt-1.5" tonClaro={tonClaro} />}
      </span>
    </span>
  )
}
