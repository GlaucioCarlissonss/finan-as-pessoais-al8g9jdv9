/* Fatura de cartão: competência de cada lançamento, período da fatura corrente
   e totais de limite (fatura aberta × limite disponível). */
import type { Cartao, Lancamento } from '@/lib/dados'
import { deslocarMes, hoje } from '@/lib/format'

/**
 * Mês de fatura ('YYYY-MM') de uma compra: as compras feitas APÓS o
 * fechamento (dia > dia_fechamento) caem na fatura do mês seguinte.
 * Sem dia de fechamento definido, a competência é o próprio mês da compra.
 * Aceita uma data 'YYYY-MM-DD' ou um lançamento.
 */
export function mesFatura(
  l: string | Pick<Lancamento, 'data'>,
  cartao?: Pick<Cartao, 'dia_fechamento'> | null,
): string {
  const data = typeof l === 'string' ? l : l.data
  const mes = data.slice(0, 7)
  const dia = Number(data.slice(8, 10))
  const fechamento = cartao?.dia_fechamento || 0
  if (fechamento >= 1 && dia > fechamento) return deslocarMes(mes, 1)
  return mes
}

export type LinhaFatura = { mes: string; total: number; lancamentos: Lancamento[] }

/** Faturas do cartão (mês de vencimento → total), da mais recente para a mais antiga. */
export function faturasDoCartao(cartao: Cartao, lancamentos: Lancamento[]): LinhaFatura[] {
  const mapa = new Map<string, Lancamento[]>()
  for (const l of lancamentos) {
    if (l.tipo !== 'despesa' || l.cartao_id !== cartao.id) continue
    const mes = mesFatura(l, cartao)
    const lista = mapa.get(mes) || []
    lista.push(l)
    mapa.set(mes, lista)
  }
  return Array.from(mapa.entries())
    .map(([mes, lista]) => ({
      mes,
      total: lista.reduce((s, l) => s + l.valor, 0),
      lancamentos: lista,
    }))
    .sort((a, b) => b.mes.localeCompare(a.mes))
}

/** Lançamentos da fatura de um mês ('YYYY-MM') do cartão, mais recentes primeiro. */
export function lancamentosDaFatura(
  cartao: Cartao,
  lancamentos: Lancamento[],
  mes: string,
): Lancamento[] {
  return lancamentos
    .filter(
      (l) => l.tipo === 'despesa' && l.cartao_id === cartao.id && mesFatura(l, cartao) === mes,
    )
    .sort((a, b) => b.data.localeCompare(a.data))
}

export type PeriodoFatura = { inicio: string; fim: string; mes: string }

/**
 * Período da fatura corrente: o intervalo de compras que compõem a fatura que
 * cobre a data de referência (hoje por padrão). Vai do dia seguinte ao último
 * fechamento até o dia do próximo fechamento.
 */
export function periodoFaturaAtual(
  cartao: Pick<Cartao, 'dia_fechamento'>,
  refISO = hoje(),
): PeriodoFatura {
  const mes = mesFatura(refISO, cartao)
  const fechamento = cartao?.dia_fechamento || 0
  if (fechamento >= 1 && fechamento <= 28) {
    // fechamento 28 → compra no dia 30: mesFatura já cai no mês seguinte, e
    // "dia 29" do mês seguinte existe; 31 nunca é usado porque max = 28.
    const inicio = `${deslocarMes(mes, -1)}-${String(fechamento + 1).padStart(2, '0')}`
    return { inicio, fim: `${mes}-${String(fechamento).padStart(2, '0')}`, mes }
  }
  // Sem fechamento válido: o mês civil da referência.
  return { inicio: `${mes}-01`, fim: `${mes}-31`, mes }
}

/**
 * Fatura aberta: despesas do cartão dentro do período da fatura corrente
 * (definido pelo dia de fechamento) — o que vai ser pago na próxima fatura.
 */
export function faturaAberta(cartao: Cartao, lancamentos: Lancamento[], refISO = hoje()): number {
  const periodo = periodoFaturaAtual(cartao, refISO)
  return lancamentos
    .filter(
      (l) =>
        l.tipo === 'despesa' &&
        l.cartao_id === cartao.id &&
        l.data >= periodo.inicio &&
        l.data <= periodo.fim,
    )
    .reduce((s, l) => s + l.valor, 0)
}

/**
 * Limite utilizado do cartão: a fatura aberta (compras do período corrente).
 */
export function limiteUsado(cartao: Cartao, lancamentos: Lancamento[]): number {
  return faturaAberta(cartao, lancamentos)
}

export function limiteDisponivel(cartao: Cartao, lancamentos: Lancamento[]): number {
  return (cartao.limite_total || 0) - limiteUsado(cartao, lancamentos)
}
