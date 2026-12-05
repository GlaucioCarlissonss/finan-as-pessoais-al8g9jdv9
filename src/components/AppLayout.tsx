/* Casca do app logado: header com nome do app e mês navegável, sidebar no
   desktop e navegação inferior no mobile. O mês selecionado vive no App. */
import { NavLink, useLocation } from 'react-router-dom'
import { useEffect, useRef, type ReactNode } from 'react'
import { useAuth } from '@/hooks/useAuth'
import { deslocarMes, nomeMes } from '@/lib/format'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from '@/components/ui/dialog'
import { cn } from '@/lib/utils'
import { useState } from 'react'
import {
  BarChart3,
  ChevronLeft,
  ChevronRight,
  CreditCard,
  LayoutGrid,
  List,
  Menu,
  PiggyBank,
  Target,
  Wallet,
} from 'lucide-react'

export const ROTAS = [
  { to: '/', rotulo: 'Início', icone: LayoutGrid },
  { to: '/lancamentos', rotulo: 'Lançamentos', icone: List },
  { to: '/contas', rotulo: 'Contas', icone: Wallet },
  { to: '/cartoes', rotulo: 'Cartões', icone: CreditCard },
  { to: '/categorias', rotulo: 'Categorias', icone: PiggyBank },
  { to: '/orcamentos', rotulo: 'Orçamentos', icone: Target },
  { to: '/objetivos', rotulo: 'Objetivos', icone: PiggyBank },
  { to: '/relatorios', rotulo: 'Relatórios', icone: BarChart3 },
] as const

/* Índices das rotas que aparecem na barra inferior do mobile. */
const NA_BARRA = [0, 1, 3, 5, 7]

type Props = {
  children: ReactNode
  mes?: string
  onMes?: (m: string) => void
}

export function AppLayout({ children, mes, onMes }: Props) {
  const { sair, usuario } = useAuth()
  const { pathname } = useLocation()
  const mainRef = useRef<HTMLElement>(null)
  const lastPath = useRef(pathname)
  const [maisAberto, setMaisAberto] = useState(false)

  useEffect(() => {
    if (lastPath.current === pathname) return
    lastPath.current = pathname
    setMaisAberto(false)
    window.scrollTo({ top: 0, behavior: 'instant' })
    mainRef.current?.focus({ preventScroll: true })
  }, [pathname])

  const mostrarMes = Boolean(mes && onMes)
  const naBarra = ROTAS.filter((_, i) => NA_BARRA.includes(i))
  const foraDaBarra = ROTAS.filter((_, i) => !NA_BARRA.includes(i))

  return (
    <div className="min-h-dvh bg-slate-50">
      <a
        href="#conteudo"
        className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-50 focus:rounded-md focus:bg-background focus:px-4 focus:py-2 focus:ring-2 focus:ring-ring"
      >
        Pular para o conteúdo
      </a>

      <header className="sticky top-0 z-40 border-b border-slate-200 bg-white">
        <div className="mx-auto flex h-14 max-w-6xl items-center gap-3 px-4">
          <span className="flex items-center gap-2 font-bold text-slate-900">
            <span className="flex size-8 items-center justify-center rounded-lg bg-emerald-500 text-white">
              <Wallet aria-hidden="true" className="size-4" />
            </span>
            Meu Bolso
          </span>

          {mostrarMes ? (
            <div className="ml-auto flex items-center gap-1">
              <Button
                variant="ghost"
                size="icon"
                aria-label="Mês anterior"
                onClick={() => onMes!(deslocarMes(mes!, -1))}
              >
                <ChevronLeft aria-hidden="true" />
              </Button>
              <span
                aria-live="polite"
                className="min-w-32 text-center text-sm font-semibold text-slate-700 sm:min-w-36"
              >
                {nomeMes(mes!)}
              </span>
              <Button
                variant="ghost"
                size="icon"
                aria-label="Próximo mês"
                onClick={() => onMes!(deslocarMes(mes!, 1))}
              >
                <ChevronRight aria-hidden="true" />
              </Button>
            </div>
          ) : (
            <span className="ml-auto" />
          )}

          <Button variant="ghost" size="sm" className="shrink-0 text-slate-600" onClick={sair}>
            Sair
          </Button>
        </div>
      </header>

      <div className="mx-auto flex max-w-6xl">
        <nav
          aria-label="Principal"
          className="sticky top-14 hidden h-[calc(100dvh-3.5rem)] w-52 shrink-0 flex-col gap-1 border-r border-slate-200 p-3 md:flex"
        >
          {ROTAS.map((r) => (
            <NavLink
              key={r.to}
              to={r.to}
              className={({ isActive }) =>
                cn(
                  'flex items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium text-slate-600 hover:bg-slate-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                  isActive && 'bg-emerald-50 font-semibold text-emerald-700',
                )
              }
            >
              <r.icone aria-hidden="true" className="size-4" />
              {r.rotulo}
            </NavLink>
          ))}
          {usuario && (
            <p className="mt-auto truncate px-3 pt-2 text-xs text-slate-400">{usuario.email}</p>
          )}
        </nav>

        <main
          id="conteudo"
          ref={mainRef}
          tabIndex={-1}
          className="min-w-0 flex-1 pb-24 focus:outline-none md:pb-8"
        >
          {children}
        </main>
      </div>

      <nav
        aria-label="Navegação inferior"
        className="fixed bottom-0 left-0 right-0 z-40 border-t border-slate-200 bg-white md:hidden"
      >
        <ul role="list" className="grid grid-cols-6">
          {naBarra.map((r) => (
            <li key={r.to}>
              <NavLink
                to={r.to}
                className={({ isActive }) =>
                  cn(
                    'flex min-h-14 flex-col items-center justify-center gap-0.5 text-[10px] font-medium text-slate-500 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring',
                    isActive && 'font-semibold text-emerald-600',
                  )
                }
              >
                <r.icone aria-hidden="true" className="size-5" />
                {r.rotulo}
              </NavLink>
            </li>
          ))}
          <li>
            <Dialog open={maisAberto} onOpenChange={setMaisAberto}>
              <DialogTrigger asChild>
                <button
                  type="button"
                  aria-label="Mais telas"
                  aria-expanded={maisAberto}
                  className="flex min-h-14 w-full flex-col items-center justify-center gap-0.5 text-[10px] font-medium text-slate-500 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
                >
                  <Menu aria-hidden="true" className="size-5" />
                  Mais
                </button>
              </DialogTrigger>
              <DialogContent className="sm:max-w-xs">
                <DialogHeader>
                  <DialogTitle>Mais telas</DialogTitle>
                  <DialogDescription>Acesse as outras seções do app.</DialogDescription>
                </DialogHeader>
                <ul role="list" className="grid gap-1">
                  {foraDaBarra.map((r) => (
                    <li key={r.to}>
                      <NavLink
                        to={r.to}
                        className="flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium text-slate-700 hover:bg-slate-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                      >
                        <r.icone aria-hidden="true" className="size-4" />
                        {r.rotulo}
                      </NavLink>
                    </li>
                  ))}
                </ul>
              </DialogContent>
            </Dialog>
          </li>
        </ul>
      </nav>
    </div>
  )
}
