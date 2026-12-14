/* Barra de marcação pago/recebido — a MESMA nas três telas (Início, Dashboard
   Financeiro e Lançamentos) e no detalhe do lançamento.

   Pedido do dono (14/12/2026): "Em todas as telas... coloque o botão conforme a
   da tela de editar lançamento ativando ou desativando o recebimento/pagamento
   do lançamento em questão, e também no topo de cada lista apresentar múltiplas
   seleção para ativar e desativar o recebimento e grava a data e hora na tela
   de logs".

   O controle é o mesmo `Switch` da tela de editar lançamento, com o mesmo
   rótulo ("Pago"/"Recebido") e a mesma lógica: ligado = efetivado, desligado =
   previsto. Ele é a ÚNICA porta de marcação das telas, e toda passagem por ele
   grava a trilha (ver `marcarPago` em `@/lib/dados`).

   Dois modos, um componente:
     · individual — um lançamento, com o switch;
     · lote — a seleção do topo da lista, com um botão que marca e outro que
       desmarca todos os selecionados.

   Nada é gravado sem confirmação quando é lote: o diálogo diz quantos e quanto.
*/
import { useState } from 'react'
import { marcarPago, type Lancamento } from '@/lib/dados'
import { type OrigemLog } from '@/lib/logs'
import { moeda } from '@/lib/format'
import { Button } from '@/components/ui/button'
import { Switch } from '@/components/ui/switch'
import { Label } from '@/components/ui/label'
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog'
import { cn } from '@/lib/utils'
import { CheckCheck, Loader2, Undo2 } from 'lucide-react'

/** Texto do estado efetivado, por tipo. */
export function rotuloPago(l: Pick<Lancamento, 'tipo'>): string {
  return l.tipo === 'receita' ? 'Recebido' : 'Pago'
}

type PropsIndividual = {
  modo: 'individual'
  lancamento: Lancamento
  origem: OrigemLog
  onFeito?: () => Promise<void> | void
  className?: string
}

type PropsLote = {
  modo: 'lote'
  selecionados: Lancamento[]
  origem: OrigemLog
  onFeito?: () => Promise<void> | void
  onLimpar?: () => void
  className?: string
}

/**
 * Marca/desmarca UM lançamento com o mesmo switch da edição.
 * Liga = efetivado; desliga = previsto. A trilha é gravada nos dois sentidos.
 */
export function SwitchPago({ modo, ...props }: PropsIndividual | PropsLote) {
  if (modo === 'lote') {
    return <BarraLote {...(props as PropsLote)} />
  }
  return <SwitchUm {...(props as PropsIndividual)} />
}

function SwitchUm({ lancamento, origem, onFeito, className }: PropsIndividual) {
  const [salvando, setSalvando] = useState(false)
  const [erro, setErro] = useState('')

  async function alternar(novo: boolean) {
    if (salvando) return
    setSalvando(true)
    setErro('')
    const r = await marcarPago(
      [
        {
          id: lancamento.id,
          descricao: lancamento.descricao,
          valor: lancamento.valor,
          data: lancamento.data,
          tipo: lancamento.tipo,
        },
      ],
      novo,
      origem,
    )
    setSalvando(false)
    if (r.falhas.length > 0) {
      setErro(r.falhas[0])
      return
    }
    /* Se a marcação entrou mas a trilha não, isso precisa aparecer: uma
       marcação sem rastro é justamente o que a tela de Logs existe para evitar. */
    if (r.logFalhas.length > 0) {
      setErro(`marcado, mas a trilha não gravou: ${r.logFalhas[0]}`)
    }
    await onFeito?.()
  }

  const texto = rotuloPago(lancamento)
  return (
    <div className={cn('flex flex-col gap-1', className)}>
      <div className="flex items-center justify-between gap-3 rounded-lg border border-slate-200 px-3 py-2">
        <Label htmlFor={`pago-${lancamento.id}`} className="text-sm font-medium">
          {texto}
          <span className="block text-xs font-normal text-slate-500">
            {lancamento.pago ? 'efetivado' : 'desligue para deixar como previsto'}
          </span>
        </Label>
        <span className="flex items-center gap-2">
          {salvando && (
            <Loader2 aria-hidden="true" className="size-4 animate-spin text-slate-400" />
          )}
          <Switch
            id={`pago-${lancamento.id}`}
            checked={Boolean(lancamento.pago)}
            disabled={salvando}
            onCheckedChange={(v) => void alternar(v)}
            aria-label={`${texto} de ${lancamento.descricao || 'lançamento'}`}
          />
        </span>
      </div>
      {erro && (
        <p role="alert" className="text-xs text-rose-700">
          Não foi possível gravar: {erro}
        </p>
      )}
    </div>
  )
}

/**
 * Barra do TOPO DE CADA LISTA: marca ou desmarca em massa o que estiver
 * selecionado. Aparece só quando há seleção.
 */
function BarraLote({ selecionados, origem, onFeito, onLimpar, className }: PropsLote) {
  const [pedido, setPedido] = useState<null | { pago: boolean }>(null)
  const [aplicando, setAplicando] = useState(false)
  const [aviso, setAviso] = useState('')

  const total = selecionados.reduce((s, l) => s + l.valor, 0)
  const aMarcar = selecionados.filter((l) => !l.pago)
  const aDesmarcar = selecionados.filter((l) => l.pago)

  async function aplicar() {
    if (!pedido) return
    setAplicando(true)
    setAviso('')
    const alvos = pedido.pago ? aMarcar : aDesmarcar
    const r = await marcarPago(
      alvos.map((l) => ({
        id: l.id,
        descricao: l.descricao,
        valor: l.valor,
        data: l.data,
        tipo: l.tipo,
      })),
      pedido.pago,
      origem,
    )
    setAplicando(false)
    setPedido(null)
    const partes: string[] = []
    if (r.gravadas > 0) {
      partes.push(
        `${r.gravadas} ${pedido.pago ? 'marcado(s) como pago(s)/recebido(s)' : 'voltaram para previsto'}`,
      )
    }
    if (r.falhas.length > 0) partes.push(`${r.falhas.length} falhou(ram): ${r.falhas[0]}`)
    if (r.logFalhas.length > 0) partes.push(`a trilha de ${r.logFalhas.length} não gravou`)
    setAviso(partes.join(' · '))
    onLimpar?.()
    await onFeito?.()
  }

  if (selecionados.length === 0) return null

  return (
    <div className={cn('space-y-2', className)}>
      <div className="flex flex-wrap items-center gap-2 rounded-lg border border-emerald-200 bg-emerald-50/60 px-3 py-2 text-sm">
        <span className="font-semibold text-slate-800">
          {selecionados.length} selecionado(s) · {moeda(total)}
        </span>
        <div className="ml-auto flex flex-wrap gap-2">
          {aMarcar.length > 0 && (
            <Button
              size="sm"
              className="bg-emerald-600 hover:bg-emerald-700"
              onClick={() => setPedido({ pago: true })}
            >
              <CheckCheck aria-hidden="true" className="size-4" />
              Marcar {aMarcar.length} como pago/recebido
            </Button>
          )}
          {aDesmarcar.length > 0 && (
            <Button size="sm" variant="outline" onClick={() => setPedido({ pago: false })}>
              <Undo2 aria-hidden="true" className="size-4" />
              Voltar {aDesmarcar.length} para previsto
            </Button>
          )}
          {onLimpar && (
            <Button size="sm" variant="ghost" onClick={onLimpar}>
              Limpar seleção
            </Button>
          )}
        </div>
      </div>
      {aviso && (
        <p
          role="status"
          className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs text-slate-700"
        >
          {aviso}
        </p>
      )}

      <AlertDialog open={Boolean(pedido)} onOpenChange={(v) => !v && setPedido(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>
              {pedido?.pago ? 'Marcar como pago/recebido?' : 'Voltar para previsto?'}
            </AlertDialogTitle>
            <AlertDialogDescription>
              {pedido
                ? `${(pedido.pago ? aMarcar : aDesmarcar).length} lançamento(s), total ${moeda(
                    (pedido.pago ? aMarcar : aDesmarcar).reduce((s, l) => s + l.valor, 0),
                  )}. ${
                    pedido.pago
                      ? 'Passam a contar como efetivados no resultado do mês.'
                      : 'Voltam a contar como previstos: saem do resultado efetivado.'
                  } Cada um fica registrado na tela de Logs, com data, hora e usuário.`
                : ''}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={aplicando}>Cancelar</AlertDialogCancel>
            <AlertDialogAction
              className={pedido?.pago ? 'bg-emerald-600 hover:bg-emerald-700' : ''}
              disabled={aplicando}
              onClick={(ev) => {
                ev.preventDefault()
                void aplicar()
              }}
            >
              {aplicando ? 'Gravando…' : pedido?.pago ? 'Marcar' : 'Voltar para previsto'}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  )
}
