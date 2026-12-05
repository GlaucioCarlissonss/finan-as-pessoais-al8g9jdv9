/* Página Configurações: nome do usuário, tema claro/escuro e link para a
   Central de Ajuda. */
import { useEffect, useState } from 'react'
import type { FormEvent } from 'react'
import { useAuth } from '@/hooks/useAuth'
import { cn } from '@/lib/utils'
import { Button } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { useTheme } from 'next-themes'
import { ChevronRight, Loader2, Moon, Sun, CircleHelp } from 'lucide-react'
import { Link } from 'react-router-dom'

type Tema = 'claro' | 'escuro'

function useTemaLocal(): [Tema, (t: Tema) => void] {
  const { theme, setTheme } = useTheme()
  const [montado, setMontado] = useState(false)
  useEffect(() => setMontado(true), [])
  const tema: Tema = montado && theme === 'dark' ? 'escuro' : 'claro'
  return [tema, (t) => setTheme(t === 'escuro' ? 'dark' : 'light')]
}

export default function Configuracoes() {
  const { usuario, salvarNome: salvarNomeAuth } = useAuth()
  const [nome, setNome] = useState(usuario?.nome ?? '')
  const [salvando, setSalvando] = useState(false)
  const [salvo, setSalvo] = useState(false)
  const [erro, setErro] = useState('')
  const [tema, setTema] = useTemaLocal()

  // mantém o nome do header em sincronia com o authStore (fonte da verdade)
  useEffect(() => {
    if (usuario && !salvando) setNome(usuario.nome)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [usuario?.id])

  async function salvarNome(ev: FormEvent) {
    ev.preventDefault()
    if (salvando || !usuario) return
    const n = nome.trim()
    if (!n) {
      setErro('Informe o seu nome.')
      return
    }
    setSalvando(true)
    setSalvo(false)
    setErro('')
    try {
      await salvarNomeAuth(n)
      setSalvo(true)
    } catch {
      setSalvo(false)
      setErro('Não foi possível salvar. Tente novamente.')
    } finally {
      setSalvando(false)
    }
  }

  return (
    <div className="space-y-4 p-4 md:p-6">
      <h1 className="text-2xl font-bold text-slate-900">Configurações</h1>

      <Card>
        <CardContent className="pt-6">
          <h2 className="mb-4 text-base font-semibold text-slate-900">Perfil</h2>
          <form noValidate onSubmit={salvarNome} className="max-w-sm space-y-4">
            <div className="space-y-1.5">
              <Label htmlFor="conf-nome">Nome</Label>
              <Input
                id="conf-nome"
                autoComplete="name"
                value={nome}
                onChange={(e) => setNome(e.target.value)}
                placeholder="Seu nome"
                required
              />
              {erro && <p className="text-xs font-medium text-red-600">{erro}</p>}
              <p className="text-xs text-slate-500">Aparece no avatar do canto do header.</p>
            </div>
            <Button
              type="submit"
              className="bg-emerald-500 hover:bg-emerald-600"
              aria-disabled={salvando}
            >
              {salvando && <Loader2 aria-hidden="true" className="size-4 animate-spin" />}
              {salvando ? 'Salvando…' : 'Salvar nome'}
            </Button>
            {salvo && (
              <p className="text-xs font-medium text-emerald-600" role="status">
                Nome atualizado!
              </p>
            )}
          </form>
        </CardContent>
      </Card>

      <Card>
        <CardContent className="pt-6">
          <h2 className="mb-4 text-base font-semibold text-slate-900">Aparência</h2>
          <div className="max-w-sm space-y-2">
            <button
              type="button"
              onClick={() => setTema('claro')}
              aria-pressed={tema === 'claro'}
              className={cn(
                'flex w-full items-center justify-between rounded-xl border p-3 text-left text-sm font-medium text-slate-700 hover:bg-slate-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                tema === 'claro' ? 'border-emerald-500 bg-emerald-50' : 'border-slate-200',
              )}
            >
              <span className="flex items-center gap-2">
                <Sun aria-hidden="true" className="size-4" /> Claro
              </span>
              {tema === 'claro' && (
                <span className="text-xs font-bold text-emerald-600">Ativo</span>
              )}
            </button>
            <button
              type="button"
              onClick={() => setTema('escuro')}
              aria-pressed={tema === 'escuro'}
              className={cn(
                'flex w-full items-center justify-between rounded-xl border p-3 text-left text-sm font-medium text-slate-700 hover:bg-slate-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                tema === 'escuro' ? 'border-emerald-500 bg-emerald-50' : 'base-200',
              )}
            >
              <span className="flex items-center gap-2">
                <Moon aria-hidden="theme === 'escuro' ? 'size-4' : 'size-4'" /> Escuro
              </span>
              {tema === 'escuro' && (
                <span className="text-xs font-bold text-emerald-600">Ativo</span>
              )}
            </button>
          </div>
          <p className="mt-2 text-xs text-slate-500">
            O tema escolhido é lembrado neste dispositivo.
          </p>
        </CardContent>
      </Card>

      <Card>
        <CardContent className="pt-6">
          <h2 className="mb-4 text-base font-semibold text-slate-900">Ajuda</h2>
          <Link
            to="/ajuda"
            className="flex items-center justify-between rounded-xl border border-slate-200 p-3 text-sm font-medium text-slate-700 hover:bg-slate-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            <span className="flex items-center gap-2">
              <CircleHelp aria-hidden="true" className="size-4" /> Central de Ajuda
            </span>
            <ChevronRight aria-hidden="true" className="size-4 text-slate-400" />
          </Link>
        </CardContent>
      </Card>
    </div>
  )
}
