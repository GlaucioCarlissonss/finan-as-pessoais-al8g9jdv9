/* Estorno, desconto e crédito de fatura NÃO são receita NEM entram no resultado.
 *
 * Defeito medido na conta do dono em 08/12/2026: o card "Receitas" de dez/2026
 * mostrava R$ 15.347,22, mas só R$ 10.000,00 era salário. Os outros
 * R$ 5.347,22 eram créditos da própria fatura (23 estornos + 3 descontos
 * Carrefour) que a importação gravou como `tipo = 'receita'` porque chegavam
 * com valor positivo.
 *
 * REGRA DO DONO (09/12/2026, literal): "O resultado tem que ser Renda -
 * Despesas, Devolucao e estorno deve existir mas nao constar nas despesas pois
 * ele nem entram no pagamento no boleto."
 *
 * Ou seja, a conta é BRUTA:
 *
 *     resultado = renda − despesas
 *
 * e as devoluções (estornos/descontos da fatura) aparecem como LINHA
 * INFORMATIVA própria. Elas nunca são somadas ao resultado e nunca são
 * subtraídas das despesas: um estorno não é dinheiro que entrou, é abatimento
 * de uma dívida de cartão que a fatura já cobra líquida.
 *
 * dez/2026 provado na conta do dono:
 *   renda 10.000,00 − despesas 18.088,62 = −R$ 8.088,62   (resultado)
 *   devoluções 5.347,22 — fora da conta, só informadas
 * O número anterior, −R$ 2.741,40, vinha de `+ devoluções`, que é o que o dono
 * mandou tirar.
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
  /** Receita de verdade (renda). */
  renda: number
  /** Créditos da fatura: estornos, descontos, devoluções. INFORMATIVO. */
  devolucoes: number
  despesas: number
  /** renda − despesas. As devoluções NÃO entram (regra do dono, 09/12/2026). */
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
  return { renda, devolucoes, despesas, resultado: renda - despesas, quantidade }
}

/** O que ficou de fora quando o filtro é 'pagos': os previstos do período. */
export type Previstos = {
  quantidade: number
  renda: number
  devolucoes: number
  despesas: number
  /** Efeito no resultado: renda − despesas (devolução não é resultado). */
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
    efeito: renda - despesas,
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
      r.previstos.despesas > 0
        ? `${moeda(r.previstos.despesas)} em despesas`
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
    r.previstos.despesas > 0
      ? `${moeda(r.previstos.despesas)} em despesas`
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

/** Texto fixo da conta, igual em toda tela que mostra o resultado. */
export const FORMULA_RESULTADO = 'renda − despesas = resultado'

/**
 * Nota das devoluções: elas existem, são mostradas, e NÃO entram na conta.
 * Repetida onde o número aparece para não voltarem a ser somadas por engano.
 */
export function notaDevolucoes(valor: number): string {
  if (valor <= 0) return 'Sem devoluções ou estornos no período.'
  return `${moeda(valor)} em devoluções e estornos — fora do resultado (abatimento de fatura, não é receita).`
}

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
