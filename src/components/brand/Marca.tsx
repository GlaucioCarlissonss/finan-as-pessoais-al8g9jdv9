// src/components/brand/Marca.tsx
// Identidade IARX do app — fonte única da marca do Meu Bolso.
//
// Hierarquia definida pelo dono (07/12/2026): o NOME DA FERRAMENTA vem primeiro
// e em destaque; o IARX vem ao lado, em corpo menor, como assinatura ("by" + IARX).
// NUNCA "IARX — Meu Bolso". Nenhuma lógica funcional — apenas identidade visual.
//
// REFAÇÃO DE 07/12/2026 (segunda ordem do dono, insatisfeito com a imagem):
// a assinatura deixa de ser a ARTE em PNG e passa a ser a palavra IARX em TEXTO,
// cada letra com a cor medida pixel a pixel na arte (#DCC864/#3C648C/#14283C/#C82828).
// Nenhum <img>/base64 na marca — só CSS. Ver `IarxLetras`.
//
// REGRA DE COR NO MODO DIA:
//   - nada de amarelo como cor de texto sobre branco (amarelo puro dá 1,75:1);
//   - nada de texto branco sobre amarelo (mesmo motivo);
//   - texto e ícone usam os tons "leitura" abaixo, que têm contraste medido;
//   - o amarelo puro fica só em superfície grande sem informação.
import { cn } from '@/lib/utils'
import { IarxLetras } from '@/components/brand/IarxLetras'

/** Paleta institucional IARX — a mesma dos demais apps. */
export const IARX = {
  amarelo: '#E5C05B',
  azulClaro: '#4A7EB5',
  azulMarinho: '#1E2A4A',
  vermelho: '#D42B2E',
  neutro: '#1D1D1D',
  branco: '#FFFFFF',
} as const

/**
 * Tons de LEITURA para o modo dia (contraste medido sobre branco):
 * - marinhoLeitura  #2F4676 → 9,3:1 (o marinho puro dá 14,1:1, mas sobre branco
 *   lê como quase preto e some o azul da marca);
 * - mostardaLeitura #725912 → 6,7:1 (o amarelo puro dá 1,75:1 e é ilegível);
 * - azulLeitura     #2E4E70 → 8,6:1;
 * - vermelhoLeitura #A81F22 → 7,3:1.
 * Nenhum deles é usado como fundo grande; o fundo grande segue a cor pura.
 */
export const IARX_LEITURA = {
  marinho: '#2F4676',
  mostarda: '#725912',
  azul: '#2E4E70',
  vermelho: '#A81F22',
} as const

/**
 * Cores das LETRAS, medidas pixel a pixel na arte do dono (07/12/2026).
 * Fonte: `IarxLetras`.
 */
export const IARX_LETRAS = {
  I: '#DCC864',
  A: '#3C648C',
  R: '#14283C',
  X: '#C82828',
} as const

/**
 * Símbolo: 4 barras diagonais (amarelo, azul claro, marinho, vermelho).
 * Sobre fundo escuro a barra do marinho NÃO vira branca: é azul #3C648C, a
 * mesma das letras (ord. do dono, 07/12/2026).
 */
export function BarrasIarx({
  className,
  tamanho = 32,
  tonClaro = false,
}: {
  className?: string
  tamanho?: number
  /** true quando o fundo é escuro (mantido por compatibilidade da API) */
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
        {/* Era branco no fundo escuro; o dono quer AZUL, igual às letras. */}
        <rect x="21.2" y="2" width="4.6" height="28" rx="1" fill={IARX_LETRAS.A} />
        <rect x="27.8" y="2" width="4.6" height="28" rx="1" fill={IARX.vermelho} />
      </g>
    </svg>
  )
}

/**
 * Faixa fina das 4 cores da marca, para rodapé.
 *
 * Ord. do dono (07/12/2026): as linhas saíram da ASSINATURA — a assinatura é
 * "by" + IARX. A faixa continua disponível para o rodapé, onde não concorre
 * com o nome.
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

/**
 * Assinatura da marca: "by" + a palavra IARX em letras coloridas (CSS, sem
 * imagem). `tamanho` é o corpo da fonte; 13px é o padrão da assinatura.
 */
export function AssinaturaIarx({
  className,
  tonClaro = false,
  tamanho = 13,
}: {
  className?: string
  tonClaro?: boolean
  tamanho?: number
}) {
  return (
    <span className={cn('inline-flex items-center gap-1 select-none', className)}>
      <span
        className={cn('text-[10px] font-medium', tonClaro ? 'text-slate-300' : 'text-slate-500')}
      >
        by
      </span>
      <IarxLetras tamanho={tamanho} tonClaro={tonClaro} />
    </span>
  )
}

/**
 * Marca completa: ferramenta grande em cima e, na MESMA linha dela, a descrição
 * seguida de "by" + IARX. Sem descrição, a assinatura fica embaixo do nome.
 */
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
  return (
    <span className={cn('flex items-center gap-2.5 min-w-0', className)}>
      <BarrasIarx tamanho={tamanhoSimbolo} tonClaro={tonClaro} />
      <span className="flex flex-col leading-none min-w-0">
        <span
          className={cn(
            'text-lg font-extrabold tracking-tight truncate',
            tonClaro ? 'text-white' : 'text-[#2F4676]',
          )}
        >
          {ferramenta}
        </span>
        {descricao && (
          <span className="mt-1 flex flex-wrap items-center gap-x-1 gap-y-0.5 min-w-0">
            <span
              className={cn(
                'text-[11px] font-medium leading-none truncate',
                tonClaro ? 'text-slate-400' : 'text-slate-500',
              )}
            >
              {descricao}
            </span>
            {comAssinatura && (
              <>
                <span
                  aria-hidden="true"
                  className={cn(
                    'text-[11px] leading-none',
                    tonClaro ? 'text-slate-500' : 'text-slate-400',
                  )}
                >
                  ·
                </span>
                <AssinaturaIarx tonClaro={tonClaro} />
              </>
            )}
          </span>
        )}
        {!descricao && comAssinatura && <AssinaturaIarx className="mt-1.5" tonClaro={tonClaro} />}
      </span>
    </span>
  )
}
