// src/components/brand/ArteIarx.tsx
// ARTE OFICIAL IARX (logotipo 3D) - fornecida pelo dono em 07/12/2026.
// Substitui as siglas 'IARX' em texto. PNG transparente.
// Os pedacos abaixo sao o mesmo PNG em base64, quebrado apenas para o
// arquivo-fonte nao carregar uma linha gigante.
const P: string[] = [
  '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',
  'RK5CYII=',
]
const ARTE = 'data:image/png;base64,' + P.join('')

export function ArteIarx({
  altura = 18,
  className,
  alt = 'IARX',
}: {
  altura?: number
  className?: string
  alt?: string
}) {
  return (
    <img
      src={ARTE}
      alt={alt}
      className={className}
      style={{ height: altura, width: 'auto', display: 'inline-block', verticalAlign: 'middle' }}
    />
  )
}

export default ArteIarx
