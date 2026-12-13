/* Estorno, desconto e crédito de fatura NÃO são receita, mas ENTRAM no resultado
 * como abatimento da despesa.
 *
 * VITRINE (ordem do dono, 13/12/2026, literal): "não queria ter essas
 * informações de devoluções, não serve de nada. O que serve são os valores do
 * que tem a pagar e do que tem a receber." O abatimento continua na CONTA
 * (resultado líquido e fatura líquida, regra de 12/12) mas não é mais um número
 * na tela: ele entra DENTRO de Despesas, que passa a ser exibida LÍQUIDA
 * (despesas − créditos) por `despesasLiquidas()`. Assim a fórmula mostrada —
 * "renda − despesas = resultado" — é verdadeira em toda tela.
 *
 * O que não muda: `totaisDoPeriodo()` segue somando as três naturezas e
 * `resultado` continua `renda − despesas + devoluções`; a fatura do cartão
 * continua líquida.
 *
 * Histórico medido na conta do dono:
 *  - 08/12/2026: o card "Receitas" de dez/2026 mostrava R$ 15.347,22, mas só
 *    R$ 10.000,00 era salário. Os outros R$ 5.347,22 eram créditos da própria
 *    fatura (23 estornos + 3 descontos Carrefour) que a importação gravou como
 *    `tipo = 'receita'` porque chegavam com valor positivo.
 *  - 09/12/2026: o dono mandou tirar as devoluções da conta ("O resultado tem
 *    que ser Renda - Despesas"). A conta ficou BRUTA e as devoluções só como
 *    linha informativa.
 *  - 12/12/2026: ORDEM NOVA, que revoga a de 09/12 (literal): "Aproveite para
 *    retirar é sempre considerar devoluções, pois o importante é o valor final
 *    a ser pago!" O resultado passa a ser LÍQUIDO.
 *
 * A conta agora é:
 *
 *     resultado = renda − despesas + devoluções
 *
 * As devoluções continuam NÃO sendo receita (não aparecem em "Renda"), mas
 * abatem a despesa que geraram: é o valor final a pagar na fatura.
 *
 * dez/2026 provado na conta do dono:
 *   renda 25.902,00 − despesas 22.487,63 + devoluções 5.347,22 = R$ 8.761,59
 *   (antes da ordem nova: 25.902,00 − 22.487,63 = R$ 3.414,37)
 *
 * Naturezas:
 *   renda       receita que entrou de verdade (salário, aluguel recebido…);
 *   devolucao   crédito/estorno/desconto da fatura, com ou sem cartão;
 *   despesa     saída.
 *
 * Como reconhecer: é devolução toda receita ligada a um cartão (o crédito veio
 * na fatura) e toda receita cujo texto começa pelo rótulo que a importação usa
 * ("[Estorno] …", "[Desconto] …"). Renda sem cartão e sem esse rótulo segue
 * sendo renda.
 *
 * UM CÁLCULO, TODAS AS TELAS: Início, Lançamentos, Dashboard Financeiro,
 * Relatórios e a matriz anual passam por `resumoPeriodo()`/`totaisDoPeriodo()`
 * aqui. Cada tela escolhe o filtro ('todos' | 'pagos') e exibe o critério ao
 * lado do número — mas a FÓRMULA e o NOME ("Resultado") são os mesmos em todas.
 */
import type { Lancamento } from '@/lib/dados'
import { moeda } from '@/lib/format'

const ROTULO_CREDITO = /^\s*\[?\s*(estorno|desconto)\b/i

/** A receita é, na verdade, crédito da fatura (abatimento de dívida)? */
export function ehCreditoDeFatura(
  l: Pick<Lancamento, 'tipo' | 'cartao_id' | 'descricao'>,
): boolean {
  if (l.tipo !== 'receita') return false
  if (l.cartao_id) return true
  return ROTULO_CREDITO.test(l.descricao || '')
}

/** Conjunto considerado no cálculo: o mês inteiro ou só o que já foi pago. */
export type FiltroPago = 'todos' | 'pagos'

export type TotaisPeriodo = {
  /** Receita de verdade (renda). Não inclui devolução. */
  renda: number
  /** Créditos da fatura: estornos, descontos, devoluções. Abatem o resultado. */
  devolucoes: number
  /** Saída bruta. A devolução não é subtraída daqui: ela entra na conta. */
  despesas: number
  /** renda − despesas + devoluções (ordem do dono, 12/12/2026). */
  resultado: number
  /** Quantos lançamentos entraram na conta. */
  quantidade: number
}

const VAZIO: TotaisPeriodo = {
  renda: 0,
  devolucoes: 0,
  despesas: 0,
  resultado: 0,
  quantidade: 0,
}

/**
 * Soma um período por natureza. `inicio`/`fim` são 'YYYY-MM' (inclusive).
 * `filtro = 'pagos'` deixa de fora todo lançamento com `pago = false`.
 */
export function totaisDoPeriodo(
  lancamentos: Lancamento[],
  inicio?: string,
  fim?: string,
  filtro: FiltroPago = 'todos',
): TotaisPeriodo {
  let renda = 0
  let devolucoes = 0
  let despesas = 0
  let quantidade = 0
  for (const l of lancamentos) {
    const mes = l.data.slice(0, 7)
    if (inicio && mes < inicio) continue
    if (fim && mes > fim) continue
    if (filtro === 'pagos' && !l.pago) continue
    quantidade += 1
    if (l.tipo === 'despesa') despesas += l.valor
    else if (ehCreditoDeFatura(l)) devolucoes += l.valor
    else renda += l.valor
  }
  return {
    renda,
    devolucoes,
    despesas,
    resultado: renda - despesas + devolucoes,
    quantidade,
  }
}

/** O que ficou de fora quando o filtro é 'pagos': os previstos do período. */
export type Previstos = {
  quantidade: number
  renda: number
  devolucoes: number
  despesas: number
  /** Efeito no resultado: renda − despesas + devoluções. */
  efeito: number
}

export type ResumoPeriodo = {
  /** Mês inteiro: pagos + previstos. */
  todos: TotaisPeriodo
  /** Só o que já foi pago. */
  pagos: TotaisPeriodo
  previstos: Previstos
  /** Diferença no resultado: todos − pagos. */
  diferenca: number
}

/**
 * Calcula os DOIS conjuntos de uma vez, para nenhuma tela poder discordar da
 * outra — e para a tela mostrar o outro número com o rótulo dele.
 */
export function resumoPeriodo(
  lancamentos: Lancamento[],
  inicio?: string,
  fim?: string,
): ResumoPeriodo {
  const todos = totaisDoPeriodo(lancamentos, inicio, fim, 'todos')
  const pagos = totaisDoPeriodo(lancamentos, inicio, fim, 'pagos')
  let quantidade = 0
  let renda = 0
  let devolucoes = 0
  let despesas = 0
  for (const l of lancamentos) {
    const mes = l.data.slice(0, 7)
    if (inicio && mes < inicio) continue
    if (fim && mes > fim) continue
    if (l.pago) continue
    quantidade += 1
    if (l.tipo === 'despesa') despesas += l.valor
    else if (ehCreditoDeFatura(l)) devolucoes += l.valor
    else renda += l.valor
  }
  const previstos: Previstos = {
    quantidade,
    renda,
    devolucoes,
    despesas,
    efeito: renda - despesas + devolucoes,
  }
  return {
    todos,
    pagos,
    previstos,
    diferenca: todos.resultado - pagos.resultado,
  }
}

/**
 * Texto curto do critério, ao lado do número. A mesma conta com dois conjuntos
 * só é honesta se cada tela disser o que conta.
 */
export function rotuloCriterio(filtro: FiltroPago, r: ResumoPeriodo): string {
  if (filtro === 'pagos') {
    if (r.previstos.quantidade === 0) return 'Considera apenas lançamentos pagos · nada previsto'
    const fora =
      despesasLiquidas(r.previstos) > 0
        ? `${moeda(despesasLiquidas(r.previstos))} em despesas`
        : moeda(Math.abs(r.previstos.efeito))
    return (
      'Considera apenas lançamentos pagos · ' +
      r.previstos.quantidade +
      (r.previstos.quantidade === 1 ? ' previsto fora' : ' previstos fora') +
      ' (' +
      fora +
      ')'
    )
  }
  if (r.previstos.quantidade === 0) return 'Inclui todos os lançamentos do período (todos pagos)'
  const valor =
    despesasLiquidas(r.previstos) > 0
      ? `${moeda(despesasLiquidas(r.previstos))} em despesas`
      : moeda(Math.abs(r.previstos.efeito))
  return (
    'Inclui ' +
    r.previstos.quantidade +
    (r.previstos.quantidade === 1 ? ' lançamento previsto' : ' lançamentos previstos') +
    ' (' +
    valor +
    ')'
  )
}

/**
 * Despesas LÍQUIDAS: a saída já com os créditos de fatura abatidos.
 *
 * É o número que as telas mostram hoje (13/12/2026): o card "Despesas" vale
 * `despesas − devoluções`, e é por isso que `renda − despesas = resultado`
 * fecha com o resultado líquido sem precisar exibir o abatimento.
 */
export function despesasLiquidas(t: { despesas: number; devolucoes: number }): number {
  return Math.round((t.despesas - t.devolucoes) * 100) / 100
}

/** Texto fixo da conta, igual em toda tela que mostra o resultado. */
export const FORMULA_RESULTADO = 'renda − despesas = resultado'

/** Separa uma lista nas três naturezas (útil para cards e sanfonas). */
export function separarPorNatureza(lancamentos: Lancamento[]): {
  renda: Lancamento[]
  devolucoes: Lancamento[]
  despesas: Lancamento[]
} {
  const renda: Lancamento[] = []
  const devolucoes: Lancamento[] = []
  const despesas: Lancamento[] = []
  for (const l of lancamentos) {
    if (l.tipo === 'despesa') despesas.push(l)
    else if (ehCreditoDeFatura(l)) devolucoes.push(l)
    else renda.push(l)
  }
  return { renda, devolucoes, despesas }
}

export const ZERO: TotaisPeriodo = VAZIO
