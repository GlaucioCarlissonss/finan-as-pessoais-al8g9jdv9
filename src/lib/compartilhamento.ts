/* Cliente das rotas de compartilhamento (/backend/v1/compartilhar*).
 *
 * Nada de regra de permissão aqui: a regra vive na coleção (migração 0044) e
 * recusa o dado no servidor. Estas funções só administram convites e leem o
 * estado para a tela.
 */
import pb from '@/lib/pocketbase/client'

export type Papel = 'visualizador' | 'editor' | 'administrador'

export type Convite = {
  id: string
  dono_id: string
  dono_email: string
  dono_nome: string
  convidado_id: string
  convidado_email: string
  convidado_nome: string
  papel: Papel
  status: 'pendente' | 'ativo' | 'revogado'
  todas_contas: boolean
  todos_cartoes: boolean
  contas: string[]
  cartoes: string[]
  periodo_de: string
  periodo_ate: string
  created: string
}

export type CarteiraCompartilhada = {
  dono_id: string
  nome: string
  papel: Papel
  pode_escrever: boolean
  compartilhamento_id: string
}

export type EstadoCompart = {
  como_dono: Convite[]
  como_convidado: Convite[]
  carteiras: CarteiraCompartilhada[]
}

export async function estadoCompartilhamento(): Promise<EstadoCompart> {
  const r = (await pb.send('/backend/v1/compartilhar', { method: 'GET' })) as {
    ok: boolean
    como_dono: Convite[]
    como_convidado: Convite[]
    carteiras: CarteiraCompartilhada[]
  }
  return {
    como_dono: r.como_dono || [],
    como_convidado: r.como_convidado || [],
    carteiras: r.carteiras || [],
  }
}

export async function convidar(dados: {
  email: string
  papel: Papel
  nome?: string
  todas_contas?: boolean
  todos_cartoes?: boolean
  contas?: string[]
  cartoes?: string[]
  periodo_de?: string
  periodo_ate?: string
}) {
  return (await pb.send('/backend/v1/compartilhar/criar', {
    method: 'POST',
    body: dados,
  })) as { ok: boolean; id: string; status: string; email_enviado: boolean; aviso_email: string }
}

export async function mudarPapel(
  id: string,
  dados: Partial<{
    papel: Papel
    contas: string[]
    cartoes: string[]
    todas_contas: boolean
    todos_cartoes: boolean
    periodo_de: string
    periodo_ate: string
    status: string
  }>,
) {
  return (await pb.send('/backend/v1/compartilhar/papel', {
    method: 'POST',
    body: { id, ...dados },
  })) as { ok: boolean; papel: Papel; status: string }
}

export async function revogar(id: string) {
  return (await pb.send('/backend/v1/compartilhar/revogar', {
    method: 'POST',
    body: { id },
  })) as { ok: boolean }
}

export async function aceitar(id: string) {
  return (await pb.send('/backend/v1/compartilhar/aceitar', {
    method: 'POST',
    body: { id },
  })) as { ok: boolean; papel: Papel; dono_id: string }
}

export const ROTULO_PAPEL: Record<Papel, string> = {
  visualizador: 'Visualizador (só lê)',
  editor: 'Editor (lança e edita)',
  administrador: 'Administrador (tudo, inclusive usuários)',
}
