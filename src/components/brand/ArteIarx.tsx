// src/components/brand/ArteIarx.tsx
// ARTE OFICIAL IARX (logotipo 3D "a/r/x") — arte do dono, 07/12/2026.
// Substitui a sigla "IARX" escrita em texto. PNG com transparência real.
//
// ARMADILHA MEDIDA (07/12/2026): PNG em modo indexado (color type 3, paleta)
// não é confiável dentro de data URI — foi regravado em RGBA verdadeiro.
// Conferido no cabeçalho do arquivo: byte 24 = 8 (bit depth), byte 25 = 6
// (color type RGBA). Não regrave com um conversor que devolva paleta.
//
// Os pedaços abaixo são o MESMO PNG, quebrados só para o arquivo-fonte não
// carregar uma linha gigante.
const P: string[] = [
  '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',
]

export const ARTE_IARX = 'data:image/png;base64,' + P.join('')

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
      src={ARTE_IARX}
      alt={alt}
      className={className}
      style={{ height: altura, width: 'auto', display: 'inline-block', verticalAlign: 'middle' }}
    />
  )
}

export default ArteIarx
