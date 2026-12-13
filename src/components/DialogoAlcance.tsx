/* Diálogo que pergunta o ALCANCE antes de gravar uma edição em compra parcelada.
 *
 * Pedido do dono (08/12/2026): "ajustar os lançamentos retroativos, ou apenas o
 * que está sendo editado, ou apenas o editado e os demais para frente, ou todos.
 * Perguntando ao usuário antes de executar e salvar."
 *
 * Três coisas que este diálogo faz e que a tela sozinha não faria:
 *   1. diz QUANTOS lançamentos cada opção altera e de que mês a que mês;
 *   2. diz quando a opção pega mês já fechado (opções "só esta" e "todas");
 *   3. recusa dar alcance quando a compra não tem `grupo_parcela` — sem grupo
 *      não existe "as seguintes", e chutar juntaria outra compra igual.
 *
 * Nunca grava: ele só devolve a escolha para o modal, que grava e fecha.
 *
 * CAMADA (13/12/2026, defeito medido): este diálogo abria em z-50, ATRÁS do
 * detalhe do lançamento (Camada, z=51) — no celular o toque ia para o detalhe e
 * a pessoa ficava presa. Agora ele recebe `nivel` e aplica 50 + nivel no
 * conteúdo E no fundo escuro, a mesma régua do ModalLancamento.
 */
import { useMemo } from 'react'
import type { Lancamento } from '@/lib/dados'
import { mesAtual } from '@/lib/format'
import { grupoDaParcela, escopoDoAlcance, resumoDoAlcance, type Alcance } from '@/lib/alcance'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { Check, AlertTriangle, Layers, ArrowRight, ListChecks, X } from 'lucide-react'
import { cn } from '@/lib/utils'

type Props = {
  aberto: boolean
  original: Lancamento
  todos: Lancamento[]
  /** O que mudou, em texto, para a pessoa ver o que está escolhendo espalhar. */
  oQueMuda: string
  /**
   * Camada da pilha (mesma régua do ModalLancamento): 0 = z-index padrão do
   * Dialog (50); 40 = 90. Precisa ser SEMPRE maior que a profundidade da
   * camada de baixo, senão o diálogo abre atrás dela.
   */
  nivel?: number
  onEscolher: (alcance: Alcance) => void
  onCancelar: () => void
}

export function DialogoAlcance({
  aberto,
  original,
  todos,
  oQueMuda,
  nivel = 0,
  onEscolher,
  onCancelar,
}: Props) {
  const mesRef = mesAtual()
  const grupo = useMemo(() => grupoDaParcela(original, todos), [original, todos])

  const opcoes = useMemo(() => {
    const lista: {
      alcance: Alcance
      titulo: string
      detalhe: string
      resumo: string
      fechados: number
      travada: string
      icone: typeof Check
    }[] = []
    const esta = escopoDoAlcance(original, grupo, 'esta')
    const seguintes = escopoDoAlcance(original, grupo, 'seguintes')
    const todas = escopoDoAlcance(original, grupo, 'todas')
    const rEsta = resumoDoAlcance(esta, mesRef)
    const rSeg = resumoDoAlcance(seguintes, mesRef)
    const rTodas = resumoDoAlcance(todas, mesRef)
    const semGrupo = grupo.length < 2

    lista.push({
      alcance: 'esta',
      titulo: 'Só esta parcela',
      detalhe: `As outras ${Math.max(grupo.length - 1, 0)} continuam como estão.`,
      resumo: rEsta.texto,
      fechados: rEsta.fechados,
      travada: '',
      icone: Check,
    })
    lista.push({
      alcance: 'seguintes',
      titulo: 'Esta e as seguintes',
      detalhe: 'As anteriores ficam como estão.',
      resumo: rSeg.texto,
      fechados: rSeg.fechados,
      travada: semGrupo
        ? 'Sem código de grupo nesta compra: o app não sabe quais são as outras parcelas. Preencha "Código da compra" no lançamento para habilitar.'
        : '',
      icone: ArrowRight,
    })
    lista.push({
      alcance: 'todas',
      titulo: `Todas as ${grupo.length} parcelas`,
      detalhe: 'Inclui as parcelas anteriores desta compra.',
      resumo: rTodas.texto,
      fechados: rTodas.fechados,
      travada: semGrupo ? 'Sem código de grupo nesta compra.' : '',
      icone: Layers,
    })
    return lista
  }, [grupo, original, mesRef])

  const numero = original.parcela_num || 1
  const total = original.parcela_total || grupo.length

  return (
    <Dialog open={aberto} onOpenChange={(v) => !v && onCancelar()}>
      <DialogContent nivel={nivel} className="max-h-[90dvh] overflow-y-auto sm:max-w-md">
        <DialogHeader>
          <DialogTitle className="pr-6">Alterar esta parcela ou a compra toda?</DialogTitle>
          <DialogDescription>
            Esta é a parcela{' '}
            <strong className="text-slate-700">
              {numero} de {total}
            </strong>
            {original.descricao ? ` de “${original.descricao}”` : ''}. Escolha o alcance antes de
            salvar — nada foi gravado ainda.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-2">
          <div className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-sm">
            <span className="text-xs font-medium uppercase tracking-wide text-slate-500">
              O que muda
            </span>
            <p className="mt-0.5 font-medium text-slate-800">{oQueMuda}</p>
          </div>

          {opcoes.map((o) => {
            const Icone = o.icone
            const bloqueada = Boolean(o.travada)
            return (
              <button
                key={o.alcance}
                type="button"
                disabled={bloqueada}
                onClick={() => onEscolher(o.alcance)}
                aria-disabled={bloqueada}
                className={cn(
                  'w-full rounded-lg border px-3 py-2.5 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                  bloqueada
                    ? 'cursor-not-allowed border-slate-200 bg-slate-50 opacity-70'
                    : 'border-slate-200 hover:border-sky-400 hover:bg-sky-50',
                )}
              >
                <span className="flex items-center gap-2">
                  <Icone aria-hidden="true" className="size-4 shrink-0 text-slate-500" />
                  <span className="text-sm font-semibold text-slate-900">{o.titulo}</span>
                </span>
                <span className="mt-0.5 block pl-6 text-xs text-slate-600">
                  Vai alterar <strong>{o.resumo}</strong>
                </span>
                {!bloqueada && (
                  <span className="mt-0.5 block pl-6 text-xs text-slate-500">{o.detalhe}</span>
                )}
                {bloqueada && (
                  <span className="mt-0.5 block pl-6 text-xs text-amber-700">{o.travada}</span>
                )}
                {!bloqueada && o.fechados > 0 && (
                  <span className="mt-1 flex items-start gap-1 pl-6 text-xs font-medium text-amber-700">
                    <AlertTriangle aria-hidden="true" className="mt-0.5 size-3.5 shrink-0" />
                    Inclui {o.fechados} {o.fechados === 1 ? 'mês já fechado' : 'meses já fechados'}{' '}
                    — o valor desses meses no histórico também muda.
                  </span>
                )}
              </button>
            )
          })}

          <Button type="button" variant="outline" className="w-full" onClick={onCancelar}>
            <X aria-hidden="true" />
            Cancelar — não alterar nada
          </Button>
        </div>

        {grupo.length < 2 && (
          <p className="flex items-start gap-1.5 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-800">
            <ListChecks aria-hidden="true" className="mt-0.5 size-3.5 shrink-0" />
            Só encontrei esta parcela com este código de compra. Se as outras existem, elas estão
            sem “Código da compra” — o alcance por grupo só funciona com o código preenchido.
          </p>
        )}
      </DialogContent>
    </Dialog>
  )
}
