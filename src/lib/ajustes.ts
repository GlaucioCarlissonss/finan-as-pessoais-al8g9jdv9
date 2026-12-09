/* Estorno, desconto e crédito de fatura NÃO são receita.
 *
 * Defeito medido na conta do dono em 08/12/2026: o card "Receitas" de dez/2026
 * mostrava R$ 15.347,22, mas só R$ 10.000,00 era salário. Os outros
 * R$ 5.347,22 eram créditos da própria fatura (23 estornos + 3 descontos
 * Carrefour) que a importação gravou como `tipo = 'receita'` porque chegavam
 * com valor positivo. Resultado: o mês fechava em −R$ 1.640,41 quando o
 * resultado real era −R$ 2.771,40.
 *
 * A regra é de APRESENTAÇÃO: o dado não muda. Um crédito na fatura abate a
 * dívida do cartão — nunca aumenta a renda. A conta que o app mostra é:
 *
 *     renda − despesas + devoluções = resultado
 *
 * Naturezas:
 *   renda       receita que entrou de verdade (salário, aluguel recebido…);
 *   devolução   crédito/estorno/desconto da fatura, com ou sem cartão;
 *   despesa     saída.
 *
 * Como reconhecer: é devolução toda receita ligada a um cartão (o crédito veio
 * na fatura) e toda receita cujo texto começa pelo rótulo que a importação usa
 * ("[Estorno] …", "[Desconto] …", ou sem colchete). Renda sem cartão e sem esse
 * rótulo segue sendo renda.
 */
import type { Lancamento } from '@/lib/dados'

const ROTULO_CREDITO = /^\s*\[?\s*(estorno|desconto)\b/i

/** A receita é, na verdade, crédito da fatura (abatimento de dívida)? */
export function ehCreditoDeFatura(
  l: Pick<Lancamento, 'tipo' | 'cartao_id' | 'descricao'>,
): boolean {
  if (l.tipo !== 'receita') return false
  if (l.cartao_id) return true
  return ROTULO_CREDITO.test(l.descricao || '')
}

export type TotaisPeriodo = {
  /** Receita de verdade (renda). */
  renda: number
  /** Créditos da fatura: estornos, descontos, devoluções. */
  devolucoes: number
  despesas: number
  /** renda − despesas + devoluções. */
  resultado: number
}

/** Soma um período por natureza. `inicio`/`fim` são 'YYYY-MM' (inclusive). */
export function totaisDoPeriodo(
  lancamentos: Lancamento[],
  inicio?: string,
  fim?: string,
): TotaisPeriodo {
  let renda = 0
  let devolucoes = 0
  let despesas = 0
  for (const l of lancamentos) {
    const mes = l.data.slice(0, 7)
    if (inicio && mes < inicio) continue
    if (fim && mes > fim) continue
    if (l.tipo === 'despesa') despesas += l.valor
    else if (ehCreditoDeFatura(l)) devolucoes += l.valor
    else renda += l.valor
  }
  return { renda, devolucoes, despesas, resultado: renda - despesas + devolucoes }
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
