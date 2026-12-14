/* Casca do app logado, no visual do Mobills: header com nome do app e mês
   navegável, sidebar com botão "+ Novo" no topo, avatar com menu Sair,
   navegação inferior no mobile. O mês selecionado vive no App. */
import { NavLink, Outlet, useLocation } from 'react-router-dom'
import { useEffect, useRef, useState } from 'react'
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
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { cn } from '@/lib/utils'
import { MarcaFerramenta, AssinaturaIarx } from '@/components/brand/Marca'
import { ChatAjuda } from '@/components/ChatAjuda'
import {
  BarChart3,
  ChevronLeft,
  ChevronRight,
  CircleHelp,
  CreditCard,
  LayoutGrid,
  List,
  LogOut,
  Menu,
  PiggyBank,
  Repeat,
  Settings,
  Table2,
  Target,
  Plus,
  Wallet,
  MessageCircle,
  History,
  Users,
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
  { to: '/dashboard-financeiro', rotulo: 'Dashboard Financeiro', icone: Table2 },
  { to: '/recorrentes', rotulo: 'Recorrentes', icone: Repeat },
  { to: '/whatsapp', rotulo: 'WhatsApp', icone: MessageCircle },
  { to: '/compartilhar', rotulo: 'Compartilhar', icone: Users },
  { to: '/logs', rotulo: 'Logs', icone: History },
  { to: '/configuracoes', rotulo: 'Configurações', icone: Settings },
  { to: '/ajuda', rotulo: 'Central de Ajuda', icone: CircleHelp },
] as const

/* Índices das rotas que aparecem na barra inferior do mobile. */
const NA_BARRA = [0, 1, 3, 5, 7]

/* Rotas "antigas" da sidebar, exibidas antes de Configurações e Ajuda. */
const ROTAS_PRINCIPAIS = ROTAS.slice(0, 9)

/* Modo dia: o marinho puro (#1E2A4A) sobre branco dá 14:1 e lê como quase
   preto. Este tom mantém o azul da marca com 9,3:1. Regra do dono (07/12/2026). */
const MARINHO_LEITURA = 'text-[#2F4676]'

function iniciais(nome: string): string {
  const partes = nome.trim().split(/\s+/).filter(Boolean)
  if (partes.length === 0) return '?'
  if (partes.length === 1) return partes[0].slice(0, 2).toUpperCase()
  return (partes[0][0] + partes[partes.length - 1][0]).toUpperCase()
}

export function AppLayout({
  mes,
  onMes,
  onNovo,
}: {
  mes: string
  onMes: (m: string) => void
  onNovo: () => void
}) {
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
          {/* Marca IARX: ferramenta em destaque e, na mesma linha da descrição,
              "by" + arte (ord. do dono 07/12/2026). */}
          <NavLink
            to="/"
            className="shrink-0 rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            <MarcaFerramenta ferramenta="Meu Bolso" descricao="Controle financeiro" />
          </NavLink>

          <span className="ml-auto" />

          <Button
            variant="ghost"
            size="sm"
            className="shrink-0 text-slate-600"
            onClick={() => onMes(deslocarMes(mes, -1))}
            aria-label={`Mês anterior, ${nomeMes(deslocarMes(mes, -1))}`}
          >
            <ChevronLeft aria-hidden="true" className="size-4" />
          </Button>
          <span
            className="w-28 text-center text-sm font-semibold text-slate-700"
            aria-live="polite"
          >
            {nomeMes(mes)}
          </span>
          <Button
            variant="ghost"
            size="sm"
            className="shrink-0 text-slate-600"
            onClick={() => onMes(deslocarMes(mes, 1))}
            aria-label={`Próximo mês, ${nomeMes(deslocarMes(mes, 1))}`}
          >
            <ChevronRight aria-hidden="true" className="size-4" />
          </Button>

          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <button
                type="button"
                className="ml-2 flex shrink-0 items-center gap-2 rounded-full p-1 pr-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                aria-label="Menu do usuário"
              >
                <span
                  aria-hidden="true"
                  className="flex size-8 items-center justify-center rounded-full bg-[#2F4676] text-xs font-bold text-white"
                >
                  {iniciais(usuario?.nome || 'usuário')}
                </span>
                <span className="hidden max-w-32 truncate text-sm font-medium text-slate-700 sm:block">
                  {usuario?.nome}
                </span>
              </button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-56">
              <DropdownMenuLabel>
                <p className="truncate text-sm font-semibold">{usuario?.nome}</p>
                <p className="truncate text-xs font-normal text-slate-500">{usuario?.email}</p>
              </DropdownMenuLabel>
              <DropdownMenuSeparator />
              <DropdownMenuItem asChild>
                <NavLink to="/configuracoes">
                  <Settings aria-hidden="true" className="size-4" />
                  Configurações
                </NavLink>
              </DropdownMenuItem>
              <DropdownMenuItem asChild>
                <NavLink to="/ajuda">
                  <CircleHelp aria-hidden="true" className="size-4" />
                  Central de Ajuda
                </NavLink>
              </DropdownMenuItem>
              <DropdownMenuSeparator />
              <DropdownMenuItem onClick={sair} className="text-rose-600 focus:text-rose-700">
                <LogOut aria-hidden="true" className="size-4" />
                Sair
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      </header>

      <div className="mx-auto flex max-w-6xl">
        <nav
          aria-label="Principal"
          className="sticky top-14 hidden h-[calc(100dvh-3.5rem)] w-52 shrink-0 flex-col gap-1 border-r border-slate-200 p-3 md:flex"
        >
          <Button
            onClick={onNovo}
            className="mb-2 h-11 w-full justify-start gap-3 rounded-full bg-[#1E2A4A] text-base font-semibold text-white hover:bg-[#141C33] focus-visible:ring-2 focus-visible:ring-[#4A7EB5] focus-visible:ring-offset-2"
          >
            <Plus aria-hidden="true" className="size-5" />
            Novo
          </Button>
          {ROTAS_PRINCIPAIS.map((r) => (
            <NavLink
              key={r.to}
              to={r.to}
              className={({ isActive }) =>
                cn(
                  'flex items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium text-slate-600 hover:bg-slate-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                  isActive && cn('bg-[#EEF3FA] font-semibold', MARINHO_LEITURA),
                )
              }
            >
              <r.icone aria-hidden="true" className="size-4" />
              {r.rotulo}
            </NavLink>
          ))}
          <div className="my-2 border-t border-slate-200" />
          {ROTAS.slice(9).map((r) => (
            <NavLink
              key={r.to}
              to={r.to}
              className={({ isActive }) =>
                cn(
                  'flex items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium text-slate-600 hover:bg-slate-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                  isActive && cn('bg-[#EEF3FA] font-semibold', MARINHO_LEITURA),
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
          <Outlet />
        </main>
      </div>

      <footer className="border-t border-slate-200 bg-white/60 px-4 py-3 print:hidden">
        <div className="mx-auto flex max-w-6xl items-center justify-center gap-1.5 text-[11px] text-slate-400 sm:justify-start">
          <span>Meu Bolso · by</span>
          <AssinaturaIarx />
        </div>
      </footer>

      <ChatAjuda />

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
                    isActive && cn('font-semibold', MARINHO_LEITURA),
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
