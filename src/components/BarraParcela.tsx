/* Barra "parcela N de M" — pedido do dono (08/12/2026):
 *
 *   print dele com 5 cartões idênticos "[Estorno] CANC PARCELA S", R$ 273,00
 *   cada, todos mostrando só "Sem categoria / Cartão Itaú / 01 dez 26 / Anexo -":
 *   a lista mobile escondia a compra. Duas coisas faltavam lá e passam a ser
 *   explícitas aqui: a descrição ORIGINAL inteira (sem truncar) e qual parcela
 *   é aquela, "N de M".
 *
 * Desenho: `parcela_num` pontos, o atual preenchido, o resto vazado. Acima de 12
 * parcelas vira "N de M" escrito (12 bolinhas não cabem na linha do celular).
 */
import { cn } from '@/lib/utils'
import { textoParcela } from '@/lib/competencia'

export function BarraParcela({
  num,
  total,
  className,
  tom = 'escuro',
}: {
  num?: number
  total?: number
  className?: string
  /** 'claro' para cartão colorido (fundo escuro). */
  tom?: 'escuro' | 'claro'
}) {
  const n = Number(num || 0)
  const m = Number(total || 0)
  if (!n || !m || m < 2) return null

  const texto = textoParcela(n, m)
  const cheio = tom === 'escuro' ? 'bg-slate-800' : 'bg-white'
  const vazio = tom === 'escuro' ? 'border-slate-300' : 'border-white/60'
  const legenda = tom === 'escuro' ? 'text-slate-500' : 'text-white/80'

  if (m > 12) {
    return (
      <span
        className={cn(
          'inline-flex items-center gap-1 text-[11px] font-semibold tabular-nums',
          legenda,
          className,
        )}
      >
        parcela {texto}
      </span>
    )
  }

  return (
    <span
      className={cn('inline-flex items-center gap-1.5', className)}
      aria-label={`Parcela ${texto}`}
    >
      <span aria-hidden="true" className="flex items-center gap-[3px]">
        {Array.from({ length: m }, (_, i) => (
          <span
            key={i}
            className={cn(
              'size-[6px] rounded-full',
              i < n ? cn('border-0', cheio) : cn('border', vazio),
            )}
          />
        ))}
      </span>
      <span className={cn('text-[11px] font-semibold tabular-nums', legenda)}>{texto}</span>
    </span>
  )
}
