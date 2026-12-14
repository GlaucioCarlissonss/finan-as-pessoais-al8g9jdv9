/* Trilha de marcação: quem marcou (ou desmarcou) pago/recebido, qual lançamento
   e quando.

   Pedido do dono (14/12/2026): "grava a data e hora na tela de logs!
   Registrando o usuário e o lançamento com a ação que foi feita".

   O `updated` do lançamento NÃO serve para isso: guarda só a última data, sem
   quem nem o quê, e é sobrescrito pela edição seguinte. Cada marcação aqui é uma
   linha permanente — inclusive o DESmarcar, que é o caso em que alguém mais
   precisa conferir depois.

   Uma linha por lançamento: marcar 30 de uma vez gera 30 linhas com o mesmo
   horário e a mesma origem em lote. Assim dá para auditar item a item.

   Nada aqui falha em silêncio: se a trilha não gravar, a função devolve o
   problema e a tela avisa. Uma marcação sem rastro é pior que uma marcação que
   não aconteceu.
*/
import pb from '@/lib/pocketbase/client'

/** Ação registrada na trilha. */
export type AcaoLog = 'marcado_pago' | 'marcado_recebido' | 'desmarcado'

/** De onde partiu a marcação (a tela). */
export type OrigemLog = 'lancamentos' | 'inicio' | 'dashboard_financeiro' | 'edicao'

export type LogFinanceiro = {
  id: string
  created: string
  user_id: string
  usuario_nome: string
  usuario_email: string
  lancamento_id: string
  lancamento_descricao: string
  lancamento_valor: number
  lancamento_data: string
  acao: AcaoLog
  origem: OrigemLog
  modo: 'individual' | 'lote'
  lote_tamanho: number
}

/** Um lançamento no mínimo que a trilha precisa saber dele. */
export type AlvoLog = {
  id: string
  descricao?: string
  valor?: number
  data?: string
  tipo?: 'receita' | 'despesa'
}

/** Quem está logado, como a trilha guarda. */
function quem(): { id: string; nome: string; email: string } | null {
  const u = pb.authStore.model as {
    id?: string
    name?: string
    nome?: string
    email?: string
  } | null
  if (!u?.id) return null
  return { id: u.id, nome: u.name || u.nome || '', email: u.email || '' }
}

/**
 * Grava uma linha por lançamento afetado.
 * `pago` diz se a ação foi marcar (true) ou desmarcar (false).
 * Devolve quantas linhas entraram e o que falhou.
 */
export async function registrarMarcacao(
  alvos: AlvoLog[],
  pago: boolean,
  origem: OrigemLog,
): Promise<{ gravadas: number; falhas: string[] }> {
  const u = quem()
  if (!u) return { gravadas: 0, falhas: ['sessão expirada: sem usuário para registrar'] }
  if (alvos.length === 0) return { gravadas: 0, falhas: [] }

  const falhas: string[] = []
  let gravadas = 0
  for (const a of alvos) {
    const acao: AcaoLog = !pago
      ? 'desmarcado'
      : a.tipo === 'receita'
        ? 'marcado_recebido'
        : 'marcado_pago'
    try {
      await pb.collection('logs_financeiro').create({
        user_id: u.id,
        usuario_nome: u.nome,
        usuario_email: u.email,
        lancamento_id: a.id,
        lancamento_descricao: a.descricao || '',
        lancamento_valor: a.valor ?? 0,
        lancamento_data: a.data || '',
        acao,
        origem,
        modo: alvos.length > 1 ? 'lote' : 'individual',
        lote_tamanho: alvos.length,
      })
      gravadas += 1
    } catch (err) {
      falhas.push(String((err as Error)?.message || err).slice(0, 120))
    }
  }
  return { gravadas, falhas }
}

/** Lê a trilha do usuário, mais recente primeiro. */
export async function listarLogs(limite = 200): Promise<LogFinanceiro[]> {
  const u = quem()
  if (!u) return []
  return (await pb.collection('logs_financeiro').getList(1, limite, {
    filter: `user_id = "${u.id}"`,
    sort: '-created',
  })) as unknown as LogFinanceiro[]
}

/** Texto curto da ação, para a tela. */
export function rotuloAcao(l: Pick<LogFinanceiro, 'acao'>): string {
  if (l.acao === 'marcado_pago') return 'Marcado como pago'
  if (l.acao === 'marcado_recebido') return 'Marcado como recebido'
  return 'Voltou para previsto'
}

/** Texto do que estava sendo feito, para a tela. */
export function rotuloOrigem(o: string): string {
  if (o === 'lancamentos') return 'Lançamentos'
  if (o === 'inicio') return 'Início'
  if (o === 'dashboard_financeiro') return 'Dashboard Financeiro'
  return 'Edição'
}

/** Data e hora no fuso de São Paulo, 'DD/MM/AAAA às HH:MM'. */
export function dataHoraLog(iso: string): string {
  if (!iso) return ''
  const d = new Date(iso.includes('T') ? iso : iso.replace(' ', 'T') + 'Z')
  if (Number.isNaN(d.getTime())) return iso
  const fmt = new Intl.DateTimeFormat('pt-BR', {
    timeZone: 'America/Sao_Paulo',
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  })
  return fmt.format(d).replace(',', ' às')
}
