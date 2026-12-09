/* Detalhe de UM lançamento, em camada empilhada — pedido do dono (08/12/2026):
 *
 *   "dentro da tela flutuante ao clicar na informação ela apresente outra tela
 *    flutuante por cima, como a de edição, para ver no menor nível de detalhe da
 *    informação, e ao fechar volte para a tela anterior".
 *
 * Esta é a camada do menor nível: tudo o que existe no lançamento, sem resumir.
 * A descrição aparece INTEIRA (o print do dono reclamava justamente de ela
 * desaparecer na lista mobile), e o parcelamento vem escrito ("3 de 10") e com a
 * barra — 5 cartões iguais de R$ 273,00 ficam distinguíveis.
 *
 * O botão "Editar" abre o modal de edição POR CIMA desta camada (é o "como a de
 * edição" do pedido). Ao fechar a edição, volta-se para cá, não para a lista.
 */
import { useMemo } from 'react'
import type { Cartao, Categoria, Conta, Lancamento } from '@/lib/dados'
import { moeda, rotuloData, rotuloMes } from '@/lib/format'
import { diaDoConsumo, textoParcela, valorTotalCompra } from '@/lib/competencia'
import { mesFatura } from '@/lib/fatura'
import { urlAnexo } from '@/lib/dados'
import { Camada, CampoDetalhe } from '@/components/Camada'
import { BarraParcela } from '@/components/BarraParcela'
import { Button } from '@/components/ui/button'
import { cn } from '@/lib/utils'
import { ExternalLink, Paperclip, Pencil } from 'lucide-react'

type Props = {
  lancamento: Lancamento | null
  categorias: Categoria[]
  contas: Conta[]
  cartoes: Cartao[]
  profundidade?: number
  /** Mostra o botão Editar (convidado visualizador não pode editar). */
  podeEditar?: boolean
  onEditar: (l: Lancamento) => void
  onFechar: () => void
}

export function DetalheLancamento({
  lancamento,
  categorias,
  contas,
  cartoes,
  profundidade = 2,
  podeEditar = true,
  onEditar,
  onFechar,
}: Props) {
  const l = lancamento

  const cat = useMemo(
    () => categorias.find((c) => c.id === l?.categoria_id),
    [categorias, l?.categoria_id],
  )
  const conta = useMemo(() => contas.find((c) => c.id === l?.conta_id), [contas, l?.conta_id])
  const cartao = useMemo(() => cartoes.find((c) => c.id === l?.cartao_id), [cartoes, l?.cartao_id])

  if (!l) return null

  const parcela = textoParcela(l.parcela_num, l.parcela_total)
  const totalCompra = valorTotalCompra(l)
  const anexo = urlAnexo(l)
  const nomeCategoria = cat?.nome || 'Sem categoria'
  const destino = cartao ? cartao.nome : conta ? conta.nome : '—'

  return (
    <Camada
      profundidade={profundidade}
      titulo={l.descricao || nomeCategoria}
      subtitulo={`${l.tipo === 'receita' ? 'Receita' : 'Despesa'} · ${moeda(l.valor)}${
        parcela ? ' · parcela ' + parcela : ''
      }`}
      rotuloVoltar="Voltar para a lista"
      onFechar={onFechar}
      className="sm:max-w-lg"
      rodape={
        podeEditar ? (
          <div className="flex justify-end gap-2">
            <Button variant="outline" onClick={onFechar}>
              Voltar
            </Button>
            <Button className="bg-emerald-500 hover:bg-emerald-600" onClick={() => onEditar(l)}>
              <Pencil aria-hidden="true" className="size-4" /> Editar este lançamento
            </Button>
          </div>
        ) : (
          <p className="text-xs text-slate-500">
            Você tem acesso de visualização: pode ler tudo, não pode editar.
          </p>
        )
      }
    >
      {/* Descrição completa, sem truncar: é o que o print do dono mostrava sumido. */}
      <div className="mb-3 rounded-xl bg-slate-50 p-3">
        <p className="text-xs font-medium text-slate-400">Descrição completa</p>
        <p className="mt-0.5 whitespace-pre-wrap break-words text-base font-semibold text-slate-900">
          {l.descricao || '(sem descrição)'}
        </p>
        <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1">
          <span
            className={cn(
              'text-lg font-bold tabular-nums',
              l.tipo === 'receita' ? 'text-emerald-600' : 'text-rose-600',
            )}
          >
            {l.tipo === 'receita' ? '+' : '−'} {moeda(l.valor)}
          </span>
          {parcela && (
            <span className="rounded-full bg-white px-2 py-0.5 text-xs font-semibold text-slate-600 ring-1 ring-inset ring-slate-200">
              parcela {parcela}
            </span>
          )}
          {!l.pago && (
            <span className="rounded bg-amber-100 px-1.5 py-0.5 text-[10px] font-semibold text-amber-700">
              previsto
            </span>
          )}
        </div>
        {parcela && (
          <div className="mt-2">
            <BarraParcela num={l.parcela_num} total={l.parcela_total} />
          </div>
        )}
      </div>

      <dl>
        <CampoDetalhe rotulo="Dia da compra">{rotuloData(diaDoConsumo(l))}</CampoDetalhe>
        <CampoDetalhe rotulo="Competência (mês do lançamento)">
          {rotuloMes(l.data.slice(0, 7))}
        </CampoDetalhe>
        {l.cartao_id && <CampoDetalhe rotulo="Fatura">{rotuloMes(mesFatura(l))}</CampoDetalhe>}
        <CampoDetalhe rotulo="Categoria">
          <span className="inline-flex items-center gap-1">
            <span aria-hidden="true">{cat?.icone || '❓'}</span>
            {nomeCategoria}
          </span>
        </CampoDetalhe>
        <CampoDetalhe rotulo={cartao ? 'Cartão' : 'Conta'}>
          {destino}
          {cartao && cartao.final ? ` · final ${cartao.final}` : ''}
        </CampoDetalhe>
        {parcela && (
          <>
            <CampoDetalhe rotulo="Parcela">{parcela}</CampoDetalhe>
            <CampoDetalhe rotulo="Valor total da compra">
              {totalCompra > 0 ? moeda(totalCompra) : moeda(l.valor * (l.parcela_total || 1))}
            </CampoDetalhe>
          </>
        )}
        <CampoDetalhe rotulo="Situação">
          {l.pago ? 'Efetivado' : 'Previsto (a pagar/receber)'}
        </CampoDetalhe>
        {l.tags && (
          <CampoDetalhe rotulo="Tags">
            {l.tags
              .split(',')
              .filter(Boolean)
              .map((t) => '#' + t.trim())
              .join(' ')}
          </CampoDetalhe>
        )}
        {l.fonte && <CampoDetalhe rotulo="Origem">{l.fonte}</CampoDetalhe>}
        {l.observacao && (
          <div className="border-b border-slate-100 py-2">
            <dt className="text-xs font-medium text-slate-400">Observação</dt>
            <dd className="mt-0.5 whitespace-pre-wrap break-words text-sm text-slate-700">
              {l.observacao}
            </dd>
          </div>
        )}
        <div className="py-2">
          <dt className="text-xs font-medium text-slate-400">Anexo</dt>
          <dd className="mt-0.5 text-sm">
            {anexo ? (
              <a
                href={anexo}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex max-w-full items-center gap-1 break-all font-medium text-blue-600 underline-offset-2 hover:underline"
              >
                <Paperclip aria-hidden="true" className="size-3.5 shrink-0" />
                <span className="break-all">{l.anexo || l.anexo_url}</span>
                <ExternalLink aria-hidden="true" className="size-3 shrink-0" />
              </a>
            ) : (
              <span className="text-slate-400">sem anexo</span>
            )}
          </dd>
        </div>
      </dl>
    </Camada>
  )
}
