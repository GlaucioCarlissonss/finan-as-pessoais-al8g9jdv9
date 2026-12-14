/* Logs: a trilha de quem marcou (ou desmarcou) pago/recebido, qual lançamento e
   quando.

   Pedido do dono (14/12/2026): "grava a data e hora na tela de logs! Registrando
   o usuário e o lançamento com a ação que foi feita".

   Por que esta tela existe: as marcações mudam o resultado do mês, e até aqui
   elas não deixavam rastro. Se um lançamento aparecesse como pago sem ninguém
   lembrar de ter marcado, não havia como descobrir quem foi, quando, nem se foi
   um lote de trinta de uma vez.

   O que ela mostra, na ordem do mais recente: data e hora (fuso de São Paulo),
   a ação, o lançamento (descrição, valor e competência), quem fez, de onde
   (Lançamentos, Início, Dashboard Financeiro ou Edição) e se foi individual ou
   em lote de quantos.

   A trilha é somente leitura por desenho: a coleção não permite update nem
   delete pelo app. Nem o próprio dono apaga histórico por aqui.

   HISTÓRICO DO DEFEITO (14/12/2026): as duas primeiras versões desta tela
   deixavam #root VAZIO em produção — 17 caracteres no body, sem exceção
   visível. A causa não era a consulta (a API responde e o filtro funciona) nem
   a formatação de data (testada no navegador: 14/12/2026, 13:52:49). Esta
   versão elimina tudo que não é indispensável para a tela aparecer: sem ícone
   de biblioteca, sem Skeleton, sem Select, sem Card. Primeiro a tela VIVA; os
   enfeites voltam depois, um de cada vez, conferindo em produção.
*/
import { useEffect, useMemo, useState } from 'react'
import { listarLogs, rotuloAcao, rotuloOrigem, dataHoraLog, type LogFinanceiro } from '@/lib/logs'
import { moeda, rotuloMes } from '@/lib/format'

export default function Logs() {
  const [logs, setLogs] = useState<LogFinanceiro[]>([])
  const [carregando, setCarregando] = useState(true)
  const [erro, setErro] = useState('')
  const [filtro, setFiltro] = useState('todas')
  const [busca, setBusca] = useState('')

  async function carregar() {
    setCarregando(true)
    setErro('')
    try {
      setLogs(await listarLogs(300))
    } catch (e) {
      setErro(String((e as Error)?.message || e))
    } finally {
      setCarregando(false)
    }
  }

  useEffect(() => {
    void carregar()
  }, [])

  const visiveis = useMemo(() => {
    const termo = busca.trim().toLowerCase()
    return logs.filter((l) => {
      if (filtro !== 'todas' && l.acao !== filtro) return false
      if (!termo) return true
      const alvo = `${l.lancamento_descricao || ''} ${l.usuario_nome || ''} ${l.usuario_email || ''}`
      return alvo.toLowerCase().includes(termo)
    })
  }, [logs, filtro, busca])

  const marcaram = visiveis.filter((l) => l.acao !== 'desmarcado').length
  const desmarcaram = visiveis.filter((l) => l.acao === 'desmarcado').length

  return (
    <div className="space-y-4 p-4">
      <div>
        <h1 className="text-xl font-bold text-slate-900">Logs</h1>
        <p className="text-xs text-slate-500">
          Quem marcou pago/recebido, qual lançamento e quando.
        </p>
      </div>

      <div className="flex flex-wrap items-end gap-2">
        <label className="text-xs font-medium text-slate-600">
          Ação
          <select
            className="mt-1 block h-9 rounded-md border border-slate-300 bg-white px-2 text-sm"
            value={filtro}
            onChange={(e) => setFiltro(e.target.value)}
          >
            <option value="todas">Todas</option>
            <option value="marcado_pago">Marcado como pago</option>
            <option value="marcado_recebido">Marcado como recebido</option>
            <option value="desmarcado">Voltou para previsto</option>
          </select>
        </label>
        <label className="text-xs font-medium text-slate-600">
          Buscar
          <input
            className="mt-1 block h-9 w-56 rounded-md border border-slate-300 bg-white px-2 text-sm"
            value={busca}
            onChange={(e) => setBusca(e.target.value)}
            placeholder="lançamento ou usuário"
          />
        </label>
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
        <strong>{visiveis.length}</strong> registro(s) · <strong>{marcaram}</strong> marcação(ões) ·{' '}
        <strong>{desmarcaram}</strong> desmarcação(ões)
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
      ) : visiveis.length === 0 ? (
        <div className="rounded-lg border border-slate-200 bg-white px-3 py-10 text-center">
          <p className="text-sm font-semibold text-slate-700">Nenhum registro</p>
          <p className="mx-auto mt-1 max-w-sm text-xs text-slate-500">
            {logs.length === 0
              ? 'A trilha começa na primeira vez que você marcar um lançamento como pago ou recebido, em qualquer tela.'
              : 'Nenhum registro com esses filtros.'}
          </p>
        </div>
      ) : (
        <ul className="divide-y divide-slate-100 rounded-lg border border-slate-200 bg-white">
          {visiveis.map((l) => (
            <li key={l.id} className="px-3 py-3">
              <p className="text-sm font-semibold text-slate-900">{rotuloAcao(l)}</p>
              <p className="text-sm text-slate-700">
                {l.lancamento_descricao || 'Lançamento sem descrição'}
                {l.lancamento_valor ? ` · ${moeda(l.lancamento_valor)}` : ''}
                {l.lancamento_data
                  ? ` · competência ${rotuloMes(l.lancamento_data.slice(0, 7))}`
                  : ''}
              </p>
              <p className="mt-0.5 text-xs text-slate-500">
                {dataHoraLog(l.created)} · {l.usuario_nome || l.usuario_email || 'usuário'} ·{' '}
                {rotuloOrigem(l.origem)} ·{' '}
                {l.modo === 'lote' ? `lote de ${l.lote_tamanho}` : 'individual'}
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
