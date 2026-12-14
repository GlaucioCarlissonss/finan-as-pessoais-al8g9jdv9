/* Logs: a trilha de quem marcou (ou desmarcou) pago/recebido, qual lançamento e
   quando.

   Pedido do dono (14/12/2026): "grava a data e hora na tela de logs! Registrando
   o usuário e o lançamento com a ação que foi feita".

   Por que esta tela existe: as marcações mudam o resultado do mês, e até aqui
   elas não deixavam rastro. Se um lançamento aparecesse como pago sem ninguém
   lembrar de ter marcado, não havia como descobrir quem foi, quando, nem se foi
   um lote de trinta de uma vez.

   HISTÓRICO DO DEFEITO (14/12/2026): três versões desta tela deixaram #root
   vazio em produção (17 caracteres no body). Não era a consulta — a API responde
   e o filtro por user_id funciona — nem a formatação de data, testada no
   navegador. Esta versão NÃO importa `@/lib/logs`: consulta o PocketBase
   diretamente e formata aqui dentro, sem depender daquele módulo nem de
   componentes de UI. Primeiro a tela viva; enfeite depois, um de cada vez.
*/
import { useEffect, useState } from 'react'
import pb from '@/lib/pocketbase/client'
import { moeda, rotuloMes } from '@/lib/format'

type Linha = {
  id: string
  created: string
  usuario_nome: string
  usuario_email: string
  lancamento_descricao: string
  lancamento_valor: number
  lancamento_data: string
  acao: string
  origem: string
  modo: string
  lote_tamanho: number
}

function textoAcao(a: string): string {
  if (a === 'marcado_pago') return 'Marcado como pago'
  if (a === 'marcado_recebido') return 'Marcado como recebido'
  if (a === 'desmarcado') return 'Voltou para previsto'
  return a
}

function textoTela(o: string): string {
  if (o === 'lancamentos') return 'Lançamentos'
  if (o === 'inicio') return 'Início'
  if (o === 'dashboard_financeiro') return 'Dashboard Financeiro'
  if (o === 'edicao') return 'Edição'
  return o
}

function quando(iso: string): string {
  if (!iso) return ''
  const d = new Date(iso.indexOf('T') >= 0 ? iso : iso.replace(' ', 'T') + 'Z')
  if (isNaN(d.getTime())) return iso
  const dia = String(d.getDate()).padStart(2, '0')
  const mes = String(d.getMonth() + 1).padStart(2, '0')
  const hora = String(d.getHours()).padStart(2, '0')
  const min = String(d.getMinutes()).padStart(2, '0')
  const seg = String(d.getSeconds()).padStart(2, '0')
  return `${dia}/${mes}/${d.getFullYear()} às ${hora}:${min}:${seg}`
}

export default function Logs() {
  const [linhas, setLinhas] = useState<Linha[]>([])
  const [carregando, setCarregando] = useState(true)
  const [erro, setErro] = useState('')

  async function carregar() {
    setCarregando(true)
    setErro('')
    try {
      const u = pb.authStore.model as { id?: string } | null
      if (!u?.id) {
        setLinhas([])
        return
      }
      const r = await pb.collection('logs_financeiro').getList(1, 300, {
        filter: `user_id = "${u.id}"`,
        sort: '-created',
      })
      setLinhas(r.items as unknown as Linha[])
    } catch (e) {
      setErro(String((e as Error)?.message || e))
    } finally {
      setCarregando(false)
    }
  }

  useEffect(() => {
    void carregar()
  }, [])

  return (
    <div className="space-y-4 p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h1 className="text-xl font-bold text-slate-900">Logs</h1>
          <p className="text-xs text-slate-500">
            Quem marcou pago/recebido, qual lançamento e quando.
          </p>
        </div>
        <button
          type="button"
          className="h-9 rounded-md border border-slate-300 bg-white px-3 text-sm font-medium text-slate-700"
          onClick={() => void carregar()}
          disabled={carregando}
        >
          {carregando ? 'Carregando…' : 'Atualizar'}
        </button>
      </div>

      <p className="text-xs text-slate-500">
        <strong>{linhas.length}</strong> registro(s)
      </p>

      {erro && (
        <p
          role="alert"
          className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-900"
        >
          Não foi possível ler a trilha: {erro}
        </p>
      )}

      {carregando ? (
        <p className="py-8 text-center text-sm text-slate-500">Carregando a trilha…</p>
      ) : linhas.length === 0 ? (
        <div className="rounded-lg border border-slate-200 bg-white px-3 py-10 text-center">
          <p className="text-sm font-semibold text-slate-700">Nenhum registro</p>
          <p className="mx-auto mt-1 max-w-sm text-xs text-slate-500">
            A trilha começa na primeira vez que você marcar um lançamento como pago ou recebido, em
            qualquer tela.
          </p>
        </div>
      ) : (
        <ul className="divide-y divide-slate-100 rounded-lg border border-slate-200 bg-white">
          {linhas.map((l) => (
            <li key={l.id} className="px-3 py-3">
              <p className="text-sm font-semibold text-slate-900">{textoAcao(l.acao)}</p>
              <p className="text-sm text-slate-700">
                {l.lancamento_descricao || 'Lançamento sem descrição'}
                {l.lancamento_valor ? ' · ' + moeda(l.lancamento_valor) : ''}
                {l.lancamento_data
                  ? ' · competência ' + rotuloMes(l.lancamento_data.slice(0, 7))
                  : ''}
              </p>
              <p className="mt-0.5 text-xs text-slate-500">
                {quando(l.created)} · {l.usuario_nome || l.usuario_email || 'usuário'} ·{' '}
                {textoTela(l.origem)} ·{' '}
                {l.modo === 'lote' ? 'lote de ' + l.lote_tamanho : 'individual'}
              </p>
            </li>
          ))}
        </ul>
      )}

      <p className="text-center text-[11px] text-slate-400">
        A trilha é somente leitura: nem você apaga registro daqui.
      </p>
    </div>
  )
}
