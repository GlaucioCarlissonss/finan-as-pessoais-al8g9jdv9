/* Pilha de lançamentos — a TELA FLUTUANTE (nível 1) e as camadas de cima.
 *
 * Pedido do dono (08/12/2026), literal:
 *
 *   "todo e qualquer card que tenha informação apresente uma tela flutuante com
 *    a informação ou as informações, e dentro da tela flutuante ao clicar na
 *    informação ela apresente outra tela flutuante por cima, como a de edição,
 *    para ver no menor nível de detalhe da informação, e ao fechar volte para a
 *    tela anterior, e não a inicial."
 *
 * Camadas, nesta ordem:
 *   1. lista (esta) — os lançamentos que formam o número do card clicado;
 *   2. detalhe — abre por cima quando se clica num item da lista;
 *   3. edição — o ModalLancamento abre por cima do detalhe (z-index maior).
 *
 * Fechar a 3 volta para a 2; fechar a 2 volta para a 1; fechar a 1 volta para a
 * tela de trás COM o estado intacto (mês, filtros, ordenação e rolagem: a tela
 * de trás nunca é desmontada nem navegada). Cada fechamento desmonta SÓ a
 * camada de cima.
 *
 * MARCAÇÃO PAGA/RECEBIDO AQUI DENTRO (ordem do dono, 14/12/2026): "Em todas as
 * telas... coloque o botão conforme a da tela de editar lançamento ativando ou
 * desativando o recebimento/pagamento do lançamento em questão, e também no topo
 * de cada lista apresentar múltiplas seleção para ativar e desativar o
 * recebimento".
 *   · cada linha, ao abrir, traz o MESMO switch da edição (ligado = efetivado);
 *   · o topo da lista tem a ação em massa: marca ou volta para previsto os itens
 *     em aberto daquela lista, com confirmação e contagem;
 *   · toda passagem grava a trilha em `logs_financeiro`, com a tela de origem.
 * Como esta pilha é a usada pelo Início, pelo Dashboard Financeiro e por
 * Relatórios, o controle é o mesmo nas três — não há versão "de cada tela".
 *
 * Usado por Início, Lançamentos, Cartões, Relatórios e Contas — uma lista só,
 * para o comportamento ser o mesmo em todo lugar.
 */
import { useEffect, useMemo, useState } from 'react'
import { marcarPago, type Cartao, type Categoria, type Conta, type Lancamento } from '@/lib/dados'
import { type OrigemLog } from '@/lib/logs'
import { moeda, rotuloData, rotuloMes } from '@/lib/format'
import { diaDoConsumo, textoParcela, valorTotalCompra } from '@/lib/competencia'
import { mesFatura } from '@/lib/fatura'
import { Camada, LinhaAberta } from '@/components/Camada'
import { BarraParcela } from '@/components/BarraParcela'
import { DetalheLancamento } from '@/components/DetalheLancamento'
import { ModalLancamento } from '@/components/ModalLancamento'
import { nomeCategoria, nomeDestino } from '@/components/pecas'
import { Input } from '@/components/ui/input'
import { Switch } from '@/components/ui/switch'
import { Button } from '@/components/ui/button'

export type ModoSoma = 'com' | 'sem' | 'cartao'

export type PilhaProps = {
  aberta: boolean
  titulo: string
  subtitulo?: string
  legenda?: string
  lista: Lancamento[]
  total: number
  /**
   * 'com': receita soma e despesa subtrai (saldo).
   * 'sem': soma dos valores.
   * 'cartao': despesa soma e crédito de cartão subtrai — a fatura é LÍQUIDA
   *           (compras − estornos). Sem este modo o painel do card de cartão
   *           não fecha com o número do card: o crédito entrava como receita.
   */
  modo?: ModoSoma
  /** Valor do card que não é lançamento (saldo inicial das contas). */
  ajuste?: number
  categorias: Categoria[]
  contas: Conta[]
  cartoes: Cartao[]
  /** Todos os lançamentos do dono (o modal de edição precisa das irmãs). */
  lancamentos?: Lancamento[]
  podeEditar?: boolean
  /** Tela de origem, gravada na trilha de cada marcação. */
  origem?: OrigemLog
  /**
   * Abre já no nível 2, com o único item da lista (usado por "últimos
   * lançamentos", onde clicar numa linha é pedir o detalhe dela).
   */
  abrirDetalhe?: boolean
  /**
   * Profundidade da lista dentro da pilha. 1 quando ela é a primeira camada
   * (Início, Lançamentos, Relatórios); 2 quando ela abre por cima de um painel
   * de composição (PilhaInfo). O detalhe e a edição sobem a partir daqui, então
   * a ordem das camadas nunca se cruza.
   */
  profundidadeBase?: number
  onSalvo?: () => void
  onFechar: () => void
}

const centavos = (v: number) => Math.round(v * 100) / 100

export function PilhaLancamentos({
  aberta,
  titulo,
  subtitulo,
  legenda,
  lista,
  total,
  modo = 'sem',
  ajuste = 0,
  categorias,
  contas,
  cartoes,
  lancamentos,
  podeEditar = true,
  origem = 'inicio',
  abrirDetalhe = false,
  profundidadeBase = 1,
  onSalvo,
  onFechar,
}: PilhaProps) {
  const [detalhe, setDetalhe] = useState<Lancamento | null>(null)
  const [editando, setEditando] = useState<Lancamento | null>(null)
  const [busca, setBusca] = useState('')
  const [aviso, setAviso] = useState('')
  const [gravando, setGravando] = useState(false)

  /* Abrir direto no detalhe (item único). */
  useEffect(() => {
    if (aberta && abrirDetalhe && lista.length === 1 && !detalhe) setDetalhe(lista[0])
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [aberta, abrirDetalhe])

  /* Fechar o nível 1 zera a pilha inteira: quem fecha a lista não quer
     reencontrar o detalhe aberto na próxima vez. */
  useEffect(() => {
    if (!aberta) {
      setDetalhe(null)
      setEditando(null)
      setBusca('')
      setAviso('')
    }
  }, [aberta])

  /* O detalhe aberto acompanha a versão nova do registro (depois de salvar a
     edição) em vez de ficar com o retrato de antes. */
  const atual = useMemo(() => {
    if (!detalhe) return null
    return lista.find((l) => l.id === detalhe.id) || detalhe
  }, [lista, detalhe])

  const filtrada = useMemo(() => {
    const t = busca.trim().toLowerCase()
    if (!t) return lista
    return lista.filter((l) =>
      `${l.descricao} ${l.observacao || ''} ${l.tags || ''}`.toLowerCase().includes(t),
    )
  }, [lista, busca])

  /* Alvos da ação em massa: os itens em aberto da lista inteira (não só da
     busca), porque "marcar tudo" é sobre a lista que a pessoa abriu. */
  const emAberto = useMemo(() => lista.filter((l) => !l.pago), [lista])
  const jaPagos = useMemo(() => lista.filter((l) => l.pago), [lista])

  const somas = useMemo(() => {
    const com = lista.reduce((s, l) => s + (l.tipo === 'receita' ? l.valor : -l.valor), 0)
    const sem = lista.reduce((s, l) => s + l.valor, 0)
    /* Fatura LÍQUIDA: compra soma, crédito de cartão (estorno/desconto) subtrai.
       É a mesma conta de `totalDaLinha` em @/lib/fatura. */
    const cartao = lista.reduce((s, l) => s + (l.tipo === 'despesa' ? l.valor : -l.valor), 0)
    return {
      com: centavos(com + (ajuste || 0)),
      sem: centavos(sem + (ajuste || 0)),
      cartao: centavos(cartao + (ajuste || 0)),
    }
  }, [lista, ajuste])

  /* Marca/desmarca em massa a partir do topo da lista. Grava a trilha de cada
     item e recarrega a tela de trás. */
  async function emMassa(pago: boolean) {
    const alvos = pago ? emAberto : jaPagos
    if (alvos.length === 0) return
    setGravando(true)
    setAviso('')
    const r = await marcarPago(
      alvos.map((l) => ({
        id: l.id,
        descricao: l.descricao,
        valor: l.valor,
        data: l.data,
        tipo: l.tipo,
      })),
      pago,
      origem,
    )
    setGravando(false)
    const partes: string[] = []
    if (r.gravadas > 0) {
      partes.push(
        pago
          ? `${r.gravadas} marcado(s) como pago(s)/recebido(s)`
          : `${r.gravadas} voltaram para previsto`,
      )
    }
    if (r.falhas.length > 0) partes.push(`${r.falhas.length} falhou(ram): ${r.falhas[0]}`)
    if (r.logFalhas.length > 0) partes.push(`a trilha de ${r.logFalhas.length} não gravou`)
    setAviso(partes.join(' · '))
    onSalvo?.()
  }

  /* Marca/desmarca UM lançamento pelo switch, dentro da lista. */
  async function alternarUm(l: Lancamento, pago: boolean) {
    setAviso('')
    const r = await marcarPago(
      [{ id: l.id, descricao: l.descricao, valor: l.valor, data: l.data, tipo: l.tipo }],
      pago,
      origem,
    )
    if (r.falhas.length > 0) setAviso(`Não foi possível gravar: ${r.falhas[0]}`)
    else if (r.logFalhas.length > 0) setAviso(`Gravado, mas a trilha não registrou.`)
    else
      setAviso(
        `"${l.descricao || 'Lançamento'}" ${
          pago
            ? `marcado como ${l.tipo === 'receita' ? 'recebido' : 'pago'}`
            : 'voltou para previsto'
        }.`,
      )
    onSalvo?.()
  }

  if (!aberta) return null

  const ordem: ModoSoma[] = [
    modo,
    ...(['com', 'sem', 'cartao'] as ModoSoma[]).filter((m) => m !== modo),
  ]
  const modoQueFecha = ordem.find((m) => Math.abs(somas[m] - total) < 0.02)
  const confere = modoQueFecha !== undefined
  const soma = somas[modoQueFecha ?? modo]

  const contexto =
    subtitulo ?? legenda ?? `${lista.length} ${lista.length === 1 ? 'lançamento' : 'lançamentos'}`

  return (
    <>
      <Camada
        profundidade={profundidadeBase}
        titulo={titulo}
        subtitulo={contexto}
        onFechar={onFechar}
        className="sm:max-w-2xl"
        rodape={
          <div className="space-y-1">
            <div className="flex items-center justify-between">
              <span className="text-sm text-slate-500">Total</span>
              <span className="text-base font-bold tabular-nums text-slate-900">
                {moeda(total)}
              </span>
            </div>
            {!confere && (
              <p className="rounded bg-amber-50 px-2 py-1 text-xs text-amber-800">
                A soma da lista ({moeda(soma)}) não fecha com o card ({moeda(total)}). Anotado para
                correção.
              </p>
            )}
          </div>
        }
      >
        {ajuste !== 0 && (
          <div className="flex items-center justify-between border-b border-slate-100 py-2 text-sm">
            <span className="text-slate-500">Saldo inicial das contas</span>
            <span className="font-semibold tabular-nums text-slate-700">{moeda(ajuste)}</span>
          </div>
        )}

        {/* TOPO DA LISTA: ação em massa, com contagem. É o que o dono pediu em
            14/12/2026 para "cada lista". Grava a trilha item a item. */}
        {podeEditar && (emAberto.length > 0 || jaPagos.length > 0) && (
          <div className="mb-2 flex flex-wrap items-center gap-2 rounded-lg border border-emerald-200 bg-emerald-50/60 px-2 py-2">
            {emAberto.length > 0 ? (
              <Button
                size="sm"
                className="h-8 bg-emerald-600 text-xs hover:bg-emerald-700"
                disabled={gravando}
                onClick={() => void emMassa(true)}
              >
                {gravando ? 'Gravando…' : `Marcar os ${emAberto.length} em aberto`}
              </Button>
            ) : (
              <span className="text-xs text-slate-600">Tudo efetivado nesta lista.</span>
            )}
            {jaPagos.length > 0 && (
              <Button
                size="sm"
                variant="outline"
                className="h-8 text-xs"
                disabled={gravando}
                onClick={() => void emMassa(false)}
              >
                Voltar {jaPagos.length} para previsto
              </Button>
            )}
          </div>
        )}

        {aviso && (
          <p
            role="status"
            className="mb-2 rounded-lg border border-slate-200 bg-white px-2 py-1.5 text-xs text-slate-700"
          >
            {aviso}
          </p>
        )}

        {lista.length > 6 && (
          <Input
            type="search"
            value={busca}
            onChange={(e) => setBusca(e.target.value)}
            placeholder="Buscar nesta lista (descrição, tag, observação)…"
            className="mb-2"
            aria-label="Buscar nesta lista"
          />
        )}

        {filtrada.length === 0 ? (
          <p className="py-8 text-center text-sm text-slate-500">
            {lista.length === 0
              ? ajuste !== 0
                ? 'Nenhum lançamento pago em conta compõe esse número.'
                : 'Nenhum lançamento compõe esse número.'
              : 'Nenhum lançamento com essa busca.'}
          </p>
        ) : (
          <ul role="list" className="divide-y divide-slate-100">
            {filtrada.map((l) => {
              const cat = nomeCategoria(l, categorias)
              const parcela = textoParcela(l.parcela_num, l.parcela_total)
              const totalCompra = valorTotalCompra(l)
              /* Crédito de cartão aparece como abatimento, não como entrada:
                 é o que faz a linha bater com o total líquido da fatura. */
              const ehCredito = l.tipo === 'receita' && Boolean(l.cartao_id)
              return (
                <li key={l.id}>
                  <LinhaAberta
                    titulo={l.descricao || cat.nome}
                    rotuloAbrir={`Ver detalhes de ${l.descricao || cat.nome}`}
                    valor={`${ehCredito ? '+' : l.tipo === 'receita' ? '+' : '−'} ${moeda(l.valor)}`}
                    valorCor={ehCredito ? 'despesa' : l.tipo}
                    onClick={() => setDetalhe(l)}
                    detalhe={
                      <>
                        <p>
                          {rotuloData(diaDoConsumo(l))} · {cat.icone} {cat.nome}
                          {l.cartao_id && <> · fatura {rotuloMes(mesFatura(l))}</>}
                        </p>
                        {parcela && totalCompra > 0 && (
                          <p className="text-xs text-slate-500">
                            Total da compra: {moeda(totalCompra)}
                          </p>
                        )}
                        <p className="truncate">{nomeDestino(l, contas, cartoes)}</p>
                        {parcela && (
                          <span className="mt-1 inline-flex">
                            <BarraParcela num={l.parcela_num} total={l.parcela_total} />
                          </span>
                        )}
                        {/* O MESMO switch da tela de edição, dentro da lista. */}
                        {podeEditar && !ehCredito && (
                          <span className="mt-2 flex items-center justify-between gap-2 rounded-lg border border-slate-200 bg-white px-2 py-1.5">
                            <span className="text-xs font-medium text-slate-700">
                              {l.tipo === 'receita' ? 'Recebido' : 'Pago'}
                              <span className="block text-[11px] font-normal text-slate-500">
                                {l.pago ? 'efetivado' : 'previsto'}
                              </span>
                            </span>
                            <Switch
                              checked={Boolean(l.pago)}
                              onCheckedChange={(v) => void alternarUm(l, v)}
                              aria-label={`${l.tipo === 'receita' ? 'Recebido' : 'Pago'} de ${
                                l.descricao || cat.nome
                              }`}
                            />
                          </span>
                        )}
                      </>
                    }
                  />
                </li>
              )
            })}
          </ul>
        )}
      </Camada>

      {/* Nível 2: por cima da lista, com a lista ainda montada atrás. */}
      <DetalheLancamento
        lancamento={atual}
        categorias={categorias}
        contas={contas}
        cartoes={cartoes}
        profundidade={profundidadeBase + 1}
        podeEditar={podeEditar}
        onFechar={() => (abrirDetalhe && lista.length === 1 ? onFechar() : setDetalhe(null))}
        onEditar={(l) => setEditando(l)}
      />

      {/* Nível 3: modal de edição, por cima do detalhe. Fechar volta ao detalhe
          (2), não à tela de trás. */}
      {editando && (
        <ModalLancamento
          aberto
          onAberto={(v) => {
            if (!v) setEditando(null)
          }}
          categorias={categorias}
          contas={contas}
          cartoes={cartoes}
          original={editando}
          lancamentos={lancamentos}
          onSalvo={() => {
            setEditando(null)
            onSalvo?.()
          }}
          nivel={profundidadeBase + 2}
        />
      )}
    </>
  )
}
