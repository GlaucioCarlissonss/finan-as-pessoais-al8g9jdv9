/* Spinner de carregamento em tela cheia (usado entre sessão e dados). */
import { Loader2 } from 'lucide-react'

export function SpinnerCentral({ rotulo }: { rotulo: string }) {
  return (
    <div
      className="flex min-h-dvh flex-col items-center justify-center gap-3 bg-slate-50"
      role="status"
    >
      <Loader2 aria-hidden="true" className="size-8 animate-spin text-emerald-500" />
      <p className="text-sm text-slate-500">{rotulo}</p>
    </div>
  )
}
