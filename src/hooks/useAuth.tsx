/* Autenticação: estado da sessão (login, cadastro, logout) via PocketBase. */
import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from 'react'
import pb from '@/lib/pocketbase/client'
import { garantirCategoriasPadrao } from '@/lib/dados'

type Usuario = { id: string; email: string; nome: string }

type AuthCtx = {
  usuario: Usuario | null
  carregandoSessao: boolean
  entrar: (email: string, senha: string) => Promise<void>
  cadastrar: (nome: string, email: string, senha: string) => Promise<void>
  salvarNome: (nome: string) => Promise<void>
  sair: () => void
}

const Ctx = createContext<AuthCtx | null>(null)

function perfil(): Usuario | null {
  const m = pb.authStore.model as { id?: string; email?: string; name?: string } | null
  if (!pb.authStore.isValid || !m?.id) return null
  return { id: m.id, email: m.email || '', nome: m.name || m.email?.split('@')[0] || 'usuário' }
}

export function ProvedorAuth({ children }: { children: ReactNode }) {
  const [usuario, setUsuario] = useState<Usuario | null>(() => perfil())
  const [carregandoSessao, setCarregandoSessao] = useState(() => pb.authStore.isValid)

  useEffect(() => {
    // valida a sessão salva contra o servidor (token expirado → logout)
    if (!pb.authStore.isValid) {
      setCarregandoSessao(false)
      return
    }
    pb.collection('users')
      .authRefresh()
      .then(() => setUsuario(perfil()))
      .catch(() => {
        pb.authStore.clear()
        setUsuario(null)
      })
      .finally(() => setCarregandoSessao(false))
  }, [])

  useEffect(() => {
    const deslogou = () => setUsuario(null)
    pb.authStore.onChange(() => setUsuario(perfil()))
    return () => {
      pb.authStore.onChange(deslogou)
    }
  }, [])

  const valor = useMemo<AuthCtx>(
    () => ({
      usuario,
      carregandoSessao,
      async entrar(email, senha) {
        await pb.collection('users').authWithPassword(email, senha)
        setUsuario(perfil())
        await garantirCategoriasPadrao().catch(() => undefined)
      },
      async salvarNome(novoNome: string) {
        if (!usuario) throw new Error('sem sessão')
        await pb.collection('users').update(usuario.id, { name: novoNome })
        await pb.collection('users').authRefresh()
        setUsuario(perfil())
      },
      async cadastrar(nome, email, senha) {
        await pb
          .collection('users')
          .create({ name: nome, email, password: senha, passwordConfirm: senha })
        await pb.collection('users').authWithPassword(email, senha)
        setUsuario(perfil())
        await garantirCategoriasPadrao().catch(() => undefined)
      },
      sair() {
        pb.authStore.clear()
        setUsuario(null)
      },
    }),
    [usuario, carregandoSessao],
  )

  return <Ctx.Provider value={valor}>{children}</Ctx.Provider>
}

export function useAuth(): AuthCtx {
  const ctx = useContext(Ctx)
  if (!ctx) throw new Error('useAuth fora do ProvedorAuth')
  return ctx
}
