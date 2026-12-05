/* Fatura de cartão: competência de cada lançamento e totais por mês. */
import type { Cartao, Lancamento } from '@/lib/dados'
import { deslocarMes } from '@/lib/format'

/**
 * Mês de fatura ('YYYY-MM') de uma compra: as compras feitas APÓS o
 * fechamento (dia > dia_fechamento) caem na fatura do mês seguinte.
 * Sem dia de fechamento definido, a competência é o próprio mês da compra.
 */
export function mesFatura(
  l: Pick<Lancamento, 'data'>,
  cartao?: Pick<Cartao, 'dia_fechamento'> | null,
): string {
  const mes = l.data.slice(0, 7)
  const dia = Number(l.data.slice(8, 10))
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

/** Total aberto da fatura corrente/futura: compras não pagas do cartão. */
export function faturaAberta(cartao: Cartao, lancamentos: Lancamento[]): number {
  return lancamentos
    .filter((l) => l.tipo === 'despesa' && l.cartao_id === cartao.id && !l.pago)
    .reduce((s, l) => s + l.valor, 0)
}

/**
 * Limite utilizado do cartão: compras de faturas não pagas integralmente.
 * Aqui usamos a fatura aberta (compras ainda não quitadas) como limite usado.
 */
export function limiteUsado(cartao: Cartao, lancamentos: Lancamento[]): number {
  return faturaAberta(cartao, lancamentos)
}

export function limiteDisponivel(cartao: Cartao, lancamentos: Lancamento[]): number {
  return (cartao.limite_total || 0) - limiteUsado(cartao, lancamentos)
}
