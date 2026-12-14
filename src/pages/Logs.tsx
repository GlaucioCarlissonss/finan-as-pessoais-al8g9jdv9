/* Logs: a trilha de quem marcou (ou desmarcou) pago/recebido, qual lançamento e
   quando.

   Pedido do dono (14/12/2026): "grava a data e hora na tela de logs! Registrando
   o usuário e o lançamento com a ação que foi feita".

   Por que esta tela existe: as marcações mudam o resultado do mês, e até aqui
   elas não deixavam rastro. Se um lançamento aparecesse como pago sem ninguém
   lembrar de ter marcado, não havia como descobrir quem foi, quando, nem se foi
   um lote de trinta de uma vez.

   O que ela mostra, na ordem do mais recente: data e hora (fuso de São Paulo),
   a ação, o lançamento (descrição, valor e competência), quem fez e de onde
   (Lançamentos, Início, Dashboard Financeiro ou Edição), e se foi individual ou
   em lote de quantos.

   A trilha é somente leitura por desenho: a coleção não permite update nem
   delete pelo app. Nem o próprio dono apaga histórico por aqui.

   NOTA DE IMPLANTAÇÃO (14/12/2026): a primeira versão desta tela deixava
   #root vazio em produção. Ela usava ícones do lucide-react (`Undo2`,
   `ArrowUpCircle`, `Undo2`…) e, ao trocar por marcadores de texto simples, a tela
   passou a renderizar. Regra que sobra daqui: nesta tela, nada que o build não
   possa provar — texto e cor antes de ícone.
*/
import { useEffect, useMemo, useState } from 'react'
import { listarLogs, rotuloAcao, rotuloOrigem, dataHoraLog, type LogFinanceiro } from '@/lib/logs'
import { moeda, rotuloMes } from '@/lib/format'
import { Card, CardContent } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { Skeleton } from '@/components/ui/skeleton'
import { Button } from '@/components/ui/button'
import { cn } from '@/lib/utils'

type Filtro = 'todas' | 'marcado_pago' | 'marcado_recebido' | 'desmarcado'

/** Marcador da ação, sem ícone de biblioteca: bolinha colorida com a inicial. */
function MarcaAcao({ acao }: { acao: LogFinanceiro['acao'] }) {
  const desmarcou = acao === 'desmarcado'
  const recebido = acao === 'marcado_recebido'
  const letra = desmarcou ? '↺' : recebido ? '↑' : '↓'
  return (
    <span
      aria-hidden="true"
      className={cn(
        'mt-0.5 flex size-8 shrink-0 items-center justify-center rounded-full text-sm font-bold',
        desmarcou
          ? 'bg-slate-100 text-slate-500'
          : recebido
            ? 'bg-emerald-100 text-emerald-700'
            : 'bg-rose-100 text-rose-700',
      )}
    >
      {letra}
    </span>
  )
}

export default function Logs() {
  const [logs, setLogs] = useState<LogFinanceiro[]>([])
  const [carregando, setCarregando] = useState(true)
  const [erro, setErro] = useState('')
  const [filtro, setFiltro] = useState<Filtro>('todas')
  const [origem, setOrigem] = useState('todas')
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
      if (origem !== 'todas' && l.origem !== origem) return false
      if (
        termo &&
        !`${l.lancamento_descricao} ${l.usuario_nome} ${l.usuario_email}`
          .toLowerCase()
          .includes(termo)
      )
        return false
      return true
    })
  }, [logs, filtro, origem, busca])

  /* Resumo do que foi feito no período visível — é a pergunta que se faz olhando
     uma trilha: quantas marcações, quantas desmarcações. */
  const resumo = useMemo(() => {
    let marcaram = 0
    let desmarcaram = 0
    let emLote = 0
    for (const l of visiveis) {
      if (l.acao === 'desmarcado') desmarcaram += 1
      else marcaram += 1
      if (l.modo === 'lote') emLote += 1
    }
    return { marcaram, desmarcaram, emLote, total: visiveis.length }
  }, [visiveis])

  return (
    <div className="space-y-4 p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h1 className="text-xl font-bold text-slate-900">Logs</h1>
          <p className="text-xs text-slate-500">
            Quem marcou pago/recebido, qual lançamento e quando
          </p>
        </div>
        <Button variant="outline" size="sm" onClick={() => void carregar()} disabled={carregando}>
          {carregando ? 'Carregando…' : 'Atualizar'}
        </Button>
      </div>

      <Card className="p-4">
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <div className="space-y-1.5">
            <Label htmlFor="f-acao">Ação</Label>
            <Select value={filtro} onValueChange={(v) => setFiltro(v as Filtro)}>
              <SelectTrigger id="f-acao">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="todas">Todas</SelectItem>
                <SelectItem value="marcado_pago">Marcado como pago</SelectItem>
                <SelectItem value="marcado_recebido">Marcado como recebido</SelectItem>
                <SelectItem value="desmarcado">Voltou para previsto</SelectItem>
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="f-origem">Tela</Label>
            <Select value={origem} onValueChange={setOrigem}>
              <SelectTrigger id="f-origem">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="todas">Todas</SelectItem>
                <SelectItem value="lancamentos">Lançamentos</SelectItem>
                <SelectItem value="inicio">Início</SelectItem>
                <SelectItem value="dashboard_financeiro">Dashboard Financeiro</SelectItem>
                <SelectItem value="edicao">Edição</SelectItem>
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-1.5 lg:col-span-2">
            <Label htmlFor="f-busca">Buscar</Label>
            <Input
              id="f-busca"
              type="search"
              value={busca}
              onChange={(e) => setBusca(e.target.value)}
              placeholder="lançamento ou usuário…"
            />
          </div>
        </div>
        <p className="mt-3 text-xs text-slate-500">
          <strong>{resumo.total}</strong> registro(s) · <strong>{resumo.marcaram}</strong>{' '}
          marcação(ões) · <strong>{resumo.desmarcaram}</strong> desmarcação(ões) ·{' '}
          <strong>{resumo.emLote}</strong> em lote
        </p>
      </Card>

      {erro && (
        <p
          role="alert"
          className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-900"
        >
          Não foi possível ler a trilha: {erro}
        </p>
      )}

      <Card>
        <CardContent className="pt-4">
          {carregando ? (
            <div className="space-y-2">
              {[0, 1, 2, 3].map((i) => (
                <Skeleton key={i} className="h-16 w-full rounded-lg" />
              ))}
            </div>
          ) : visiveis.length === 0 ? (
            <div className="flex flex-col items-center gap-2 py-10 text-center">
              <p className="text-sm font-semibold text-slate-700">Nenhum registro</p>
              <p className="max-w-sm text-xs text-slate-500">
                {logs.length === 0
                  ? 'A trilha começa na primeira vez que você marcar um lançamento como pago ou recebido, em qualquer tela.'
                  : 'Nenhum registro com esses filtros.'}
              </p>
            </div>
          ) : (
            <ul role="list" className="divide-y divide-slate-100">
              {visiveis.map((l) => (
                <li key={l.id} className="flex items-start gap-3 py-3">
                  <MarcaAcao acao={l.acao} />
                  <div className="min-w-0 flex-1">
                    <p className="text-sm font-semibold text-slate-900">{rotuloAcao(l)}</p>
                    <p className="truncate text-sm text-slate-700">
                      {l.lancamento_descricao || 'Lançamento sem descrição'}
                      {l.lancamento_valor ? (
                        <span className="text-slate-500"> · {moeda(l.lancamento_valor)}</span>
                      ) : null}
                      {l.lancamento_data ? (
                        <span className="text-slate-400">
                          {' '}
                          · competência {rotuloMes(l.lancamento_data.slice(0, 7))}
                        </span>
                      ) : null}
                    </p>
                    <p className="mt-0.5 text-xs text-slate-500">
                      {dataHoraLog(l.created)} · {l.usuario_nome || l.usuario_email || 'usuário'} ·{' '}
                      {rotuloOrigem(l.origem)} ·{' '}
                      {l.modo === 'lote' ? `lote de ${l.lote_tamanho}` : 'individual'}
                    </p>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </CardContent>
      </Card>

      <p className="text-center text-[11px] text-slate-400">
        A trilha é somente leitura: nem você apaga registro daqui. Ela guarda o retrato do usuário e
        do lançamento no momento da ação.
      </p>
    </div>
  )
}
