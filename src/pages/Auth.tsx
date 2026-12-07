/* Login e cadastro (PocketBase auth). */
import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import pb from '@/lib/pocketbase/client'
import { garantirCategoriasPadrao } from '@/lib/dados'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { Loader2 } from 'lucide-react'
import { BarrasIarx, AssinaturaIarx } from '@/components/brand/Marca'

export default function Auth() {
  const navigate = useNavigate()
  const [modo, setModo] = useState<'login' | 'cadastro'>('login')
  const [nome, setNome] = useState('')
  const [email, setEmail] = useState('')
  const [senha, setSenha] = useState('')
  const [erro, setErro] = useState('')
  const [enviando, setEnviando] = useState(false)

  useEffect(() => {
    document.title = 'Meu Bolso | IARX'
    if (pb.authStore.isValid) navigate('/', { replace: true })
  }, [navigate])

  async function entrar(e: React.FormEvent) {
    e.preventDefault()
    if (enviando) return
    setErro('')
    setEnviando(true)
    try {
      await pb.collection('users').authWithPassword(email.trim(), senha)
      navigate('/', { replace: true })
    } catch {
      setErro('E-mail ou senha incorretos.')
    } finally {
      setEnviando(false)
    }
  }

  async function cadastrar(e: React.FormEvent) {
    e.preventDefault()
    if (enviando) return
    setErro('')
    if (senha.length < 8) {
      setErro('A senha precisa ter pelo menos 8 caracteres.')
      return
    }
    setEnviando(true)
    try {
      const u = await pb.collection('users').create({
        email: email.trim(),
        password: senha,
        passwordConfirm: senha,
        name: nome.trim(),
      })
      await pb.collection('users').authWithPassword(email.trim(), senha)
      try {
        await garantirCategoriasPadrao()
      } catch (_) {
        /* segue sem categorias padrão */
      }
      void u
      navigate('/', { replace: true })
    } catch (err: unknown) {
      const msg = String((err as { response?: { message?: string } })?.response?.message || '')
      if (/email/i.test(msg)) setErro('Este e-mail já tem uma conta. Faça login.')
      else setErro('Não foi possível criar a conta. Verifique os dados e tente de novo.')
    } finally {
      setEnviando(false)
    }
  }

  return (
    <main className="flex min-h-dvh items-center justify-center bg-gradient-to-b from-[#EEF3FA] to-white p-4 dark:bg-none dark:bg-background">
      <div className="w-full max-w-md">
        <div className="mb-6 flex flex-col items-center gap-2 text-center">
          <BarrasIarx tamanho={52} />
          <h1 className="text-3xl font-bold tracking-tight text-slate-900">Meu Bolso</h1>
          <div className="flex items-center justify-center gap-1.5">
            <span className="text-sm font-medium text-slate-500">Controle financeiro</span>
            <span aria-hidden="true" className="text-sm text-slate-400">
              ·
            </span>
            <AssinaturaIarx />
          </div>
        </div>

        <Card>
          <Tabs
            value={modo}
            onValueChange={(v) => {
              setModo(v as 'login' | 'cadastro')
              setErro('')
            }}
          >
            <TabsList className="grid w-full grid-cols-2">
              <TabsTrigger value="login">Entrar</TabsTrigger>
              <TabsTrigger value="cadastro">Criar conta</TabsTrigger>
            </TabsList>

            <TabsContent value="login">
              <CardHeader>
                <CardTitle>
                  <h2 className="text-lg font-semibold">Bem-vindo de volta</h2>
                </CardTitle>
                <CardDescription>Acesse com seu e-mail e senha.</CardDescription>
              </CardHeader>
              <CardContent>
                <form noValidate onSubmit={entrar} className="space-y-4">
                  <div className="space-y-2">
                    <Label htmlFor="login-email">E-mail</Label>
                    <Input
                      id="login-email"
                      name="email"
                      type="email"
                      autoComplete="username"
                      spellCheck={false}
                      required
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                    />
                  </div>
                  <div className="space-y-2">
                    <Label htmlFor="login-senha">Senha</Label>
                    <Input
                      id="login-senha"
                      name="password"
                      type="password"
                      autoComplete="current-password"
                      required
                      value={senha}
                      onChange={(e) => setSenha(e.target.value)}
                    />
                  </div>
                  {erro && (
                    <p role="alert" className="text-sm font-medium text-red-600">
                      {erro}
                    </p>
                  )}
                  <Button type="submit" className="w-full" aria-disabled={enviando}>
                    {enviando && <Loader2 aria-hidden="true" className="animate-spin" />}
                    {enviando ? 'Entrando…' : 'Entrar'}
                  </Button>
                </form>
              </CardContent>
            </TabsContent>

            <TabsContent value="cadastro">
              <CardHeader>
                <CardTitle>
                  <h2 className="text-lg font-semibold">Criar sua conta</h2>
                </CardTitle>
                <CardDescription>Comece a organizar seu dinheiro em minutos.</CardDescription>
              </CardHeader>
              <CardContent>
                <form noValidate onSubmit={cadastrar} className="space-y-4">
                  <div className="space-y-2">
                    <Label htmlFor="cad-nome">Nome</Label>
                    <Input
                      id="cad-nome"
                      name="name"
                      type="text"
                      autoComplete="name"
                      required
                      value={nome}
                      onChange={(e) => setNome(e.target.value)}
                    />
                  </div>
                  <div className="space-y-2">
                    <Label htmlFor="cad-email">E-mail</Label>
                    <Input
                      id="cad-email"
                      name="email"
                      type="email"
                      autoComplete="username"
                      spellCheck={false}
                      required
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                    />
                  </div>
                  <div className="space-y-2">
                    <Label htmlFor="cad-senha">Senha</Label>
                    <Input
                      id="cad-senha"
                      name="password"
                      type="password"
                      autoComplete="new-password"
                      required
                      value={senha}
                      onChange={(e) => setSenha(e.target.value)}
                    />
                    <p className="text-xs text-slate-500">Mínimo de 8 caracteres.</p>
                  </div>
                  {erro && (
                    <p role="alert" className="text-sm font-medium text-red-600">
                      {erro}
                    </p>
                  )}
                  <Button type="submit" className="w-full" aria-disabled={enviando}>
                    {enviando && <Loader2 aria-hidden="true" className="animate-spin" />}
                    {enviando ? 'Criando…' : 'Criar conta'}
                  </Button>
                </form>
              </CardContent>
            </TabsContent>
          </Tabs>
        </Card>

        <p className="mt-6 text-center text-xs text-slate-500">
          Seus dados ficam privados: cada usuário vê apenas os próprios lançamentos.
        </p>
      </div>
    </main>
  )
}
