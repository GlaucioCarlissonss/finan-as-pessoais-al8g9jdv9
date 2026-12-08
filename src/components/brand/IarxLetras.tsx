// src/components/brand/IarxLetras.tsx
// A marca IARX como TEXTO — cada letra na cor medida pixel a pixel na arte do
// dono (ordem dele, 07/12/2026: "sair da imagem, fazer em CSS").
//
// Cores medidas: I #DCC864 · A #3C648C · R #14283C · X #C82828.
//
// Acessibilidade: o container é role="img" com aria-label="IARX" e as letras
// vão aria-hidden — sem isso o leitor de tela soletra "I A R X".
//
// Contraste: #DCC864 sobre branco dá 1,7:1. Como a marca é logotipo, a WCAG não
// exige contraste mínimo (1.4.3 isenta logotipos), mas na prática o "I" some no
// papel branco. No modo dia ele mantém a cor e ganha um text-shadow escuro
// discreto, que dá borda à letra sem trocar o amarelo medido na arte. Sobre
// fundo escuro, cor pura e sem sombra.
import { cn } from '@/lib/utils'

/** As quatro letras e a cor de cada uma, na ordem da palavra. */
export const LETRAS_IARX = [
  { letra: 'I', cor: '#DCC864' },
  { letra: 'A', cor: '#3C648C' },
  { letra: 'R', cor: '#14283C' },
  { letra: 'X', cor: '#C82828' },
] as const

/** Sombra só no amarelo, só no modo dia: é a única letra que não se sustenta. */
const SOMBRA_AMARELO = '0 1px 0 rgba(20,40,60,0.28), 0 0 1px rgba(20,40,60,0.45)'

export function IarxLetras({
  className,
  tamanho = 13,
  tonClaro = false,
  peso = 800,
}: {
  className?: string
  /** Tamanho da fonte em px (padrão 13 — mesmo corpo da assinatura). */
  tamanho?: number
  /** true quando o fundo é escuro: cor pura, sem sombra. */
  tonClaro?: boolean
  /** Peso da fonte; a marca usa extra-bold. */
  peso?: number
}) {
  return (
    <span
      role="img"
      aria-label="IARX"
      className={cn('inline-flex select-none items-baseline leading-none', className)}
      style={{ fontSize: tamanho, fontWeight: peso, letterSpacing: '-0.03em' }}
    >
      {LETRAS_IARX.map(({ letra, cor }) => (
        <span
          key={letra}
          aria-hidden="true"
          style={{
            color: cor,
            textShadow: !tonClaro && letra === 'I' ? SOMBRA_AMARELO : undefined,
          }}
        >
          {letra}
        </span>
      ))}
    </span>
  )
}

export default IarxLetras
