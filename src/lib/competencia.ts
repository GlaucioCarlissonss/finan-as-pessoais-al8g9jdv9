/* Competência de fatura: a regra em UM lugar só.
 *
 * Regra do dono (08/12/2026): o dia real da compra vive em `data_consumo`; a
 * `data` do lançamento é o 1º dia do mês da COMPETÊNCIA. Se a compra foi feita
 * até o dia de fechamento do cartão, a competência é o mês da compra; se foi
 * depois, é o mês seguinte.
 *
 *   compra 05/12, fechamento 28 -> competência 12/2026 -> data 2026-12-01
 *   compra 30/12, fechamento 28 -> competência 01/2027 -> data 2027-01-01
 *
 * Sem cartão, ou cartão sem fechamento, a competência é o próprio mês.
 *
 * Parcela N de M numa fatura de competência C:
 *   competência da parcela N = C + (N - parcela_atual)
 * (quando a fatura traz a parcela 3 de 10, a 3ª é a desta fatura e as outras
 * 7 já são as próximas).
 */
import type { Cartao, Lancamento } from '@/lib/dados'
import { deslocarMes } from '@/lib/format'

type SoFechamento = Pick<Cartao, 'dia_fechamento'> | null | undefined

/** 'YYYY-MM' da competência de uma compra feita em `dataConsumo`. */
export function competenciaDe(dataConsumo: string, cartao?: SoFechamento): string {
  if (!dataConsumo) return ''
  const mes = dataConsumo.slice(0, 7)
  const dia = Number(dataConsumo.slice(8, 10))
  const fechamento = cartao?.dia_fechamento || 0
  if (fechamento >= 1 && dia > fechamento) return deslocarMes(mes, 1)
  return mes
}

/** Primeiro dia do mês da competência, no formato do campo `data`. */
export function dataDaCompetencia(dataConsumo: string, cartao?: SoFechamento): string {
  const comp = competenciaDe(dataConsumo, cartao)
  return comp ? `${comp}-01` : ''
}

/** Competência da parcela N de M, a partir da competência da fatura atual. */
export function competenciaDaParcela(
  competenciaFatura: string,
  parcelaNum: number,
  parcelaAtual: number,
): string {
  if (!competenciaFatura || !parcelaNum || !parcelaAtual) return competenciaFatura
  return deslocarMes(competenciaFatura, parcelaNum - parcelaAtual)
}

/**
 * "3 de 10" — texto do campo `parcela_texto`, calculado quando faltar.
 *
 * Quando o número passa do total ("parcela 18 de 1", medido na tela Início em
 * 08/12/2026 num item cujo total veio zerado/errado da importação), dizer
 * "18 de 1" é mentira: mostra-se só o número. O dado não muda — é rótulo.
 */
export function textoParcela(num?: number, total?: number): string {
  if (!num || num < 1) return ''
  if (!total || total < 1 || num > total) return String(num)
  return `${num} de ${total}`
}

/** Rótulo completo, para onde a linha não tem coluna "Parcela": "parcela 3 de 10". */
export function rotuloParcela(num?: number, total?: number): string {
  if (!num || num < 1) return ''
  if (!total || total < 1 || num > total) return `parcela ${num}`
  return `parcela ${num} de ${total}`
}

/** Valor cheio da compra: o campo, ou parcela × quantidade. */
export function valorTotalCompra(
  l: Pick<Lancamento, 'valor_total_compra' | 'parcela_total' | 'valor'>,
): number {
  if (l.valor_total_compra && l.valor_total_compra > 0) return l.valor_total_compra
  if (l.parcela_total && l.parcela_total > 1) return l.valor * l.parcela_total
  return 0
}

/**
 * Dia real da compra para exibir. Lançamento convertido tem `data_consumo`;
 * os antigos, que ainda não passaram pela migração, mostram a própria `data`
 * (era o dia da compra no desenho anterior).
 */
export function diaDoConsumo(l: Pick<Lancamento, 'data' | 'data_consumo'>): string {
  return l.data_consumo || l.data
}
