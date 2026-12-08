/* Fatura de cartão: período da fatura corrente e totais de limite.
 *
 * A competência de cada lançamento agora é GRAVADA em `data` (1º dia do mês),
 * pela regra de `@/lib/competencia`. Aqui não se recalcula competência: seria
 * uma segunda verdade, e a tela diria uma coisa e a fatura outra.
 */
import type { Cartao, Lancamento } from '@/lib/dados'
import { deslocarMes, hoje } from '@/lib/format'
import { competenciaDe, diaDoConsumo } from '@/lib/competencia'

/** 'YYYY-MM' da fatura de um lançamento: o mês da `data` (competência). */
export function mesFatura(l: string | Pick<Lancamento, 'data'>): string {
  const data = typeof l === 'string' ? l : l.data
  return data.slice(0, 7)
}

export type LinhaFatura = { mes: string; total: number; lancamentos: Lancamento[] }

/** Faturas do cartão (mês de competência → total), da mais recente para a mais antiga. */
export function faturasDoCartao(cartao: Cartao, lancamentos: Lancamento[]): LinhaFatura[] {
  const mapa = new Map<string, Lancamento[]>()
  for (const l of lancamentos) {
    if (l.tipo !== 'despesa' || l.cartao_id !== cartao.id) continue
    const mes = mesFatura(l)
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

/** Lançamentos de uma fatura ('YYYY-MM') do cartão, compra mais recente primeiro. */
export function lancamentosDaFatura(
  cartao: Cartao,
  lancamentos: Lancamento[],
  mes: string,
): Lancamento[] {
  return lancamentos
    .filter((l) => l.tipo === 'despesa' && l.cartao_id === cartao.id && mesFatura(l) === mes)
    .sort((a, b) => diaDoConsumo(b).localeCompare(diaDoConsumo(a)))
}

export type PeriodoFatura = { inicio: string; fim: string; mes: string }

/**
 * Período da fatura corrente: o intervalo de COMPRAS (dias reais) que compõem
 * a fatura que cobre a data de referência. Vai do dia seguinte ao último
 * fechamento até o dia do próximo fechamento.
 */
export function periodoFaturaAtual(
  cartao: Pick<Cartao, 'dia_fechamento'>,
  refISO = hoje(),
): PeriodoFatura {
  // A competência da referência: compra feita depois do fechamento já é da
  // fatura seguinte.
  const mes = competenciaDe(refISO, cartao)
  const fechamento = cartao?.dia_fechamento || 0
  if (fechamento >= 1 && fechamento <= 28) {
    const inicio = `${deslocarMes(mes, -1)}-${String(fechamento + 1).padStart(2, '0')}`
    return { inicio, fim: `${mes}-${String(fechamento).padStart(2, '0')}`, mes }
  }
  return { inicio: `${mes}-01`, fim: `${mes}-31`, mes }
}

/**
 * Lançamentos que formam a fatura aberta: despesas do cartão cuja COMPRA caiu
 * dentro do período da fatura corrente.
 *
 * Usa o dia real da compra (data_consumo), não o mês de competência: senão a
 * compra de 30/12 (competência 01/2027, fechamento 28) apareceria no período
 * de janeiro, quando ela foi feita em dezembro.
 *
 * Existe separado de `faturaAberta` porque o painel do Início precisa da LISTA
 * e do mesmo número do card (revisão de 08/12/2026): o painel somava os
 * lançamentos do mês e o card somava o período da fatura, e o aviso de "não
 * fecha" aparecia sem haver defeito nenhum.
 */
export function lancamentosDaFaturaAberta(
  cartao: Cartao,
  lancamentos: Lancamento[],
  refISO = hoje(),
): Lancamento[] {
  const periodo = periodoFaturaAtual(cartao, refISO)
  return lancamentos.filter((l) => {
    if (l.tipo !== 'despesa' || l.cartao_id !== cartao.id) return false
    const dia = diaDoConsumo(l)
    return dia >= periodo.inicio && dia <= periodo.fim
  })
}

/** Fatura aberta: soma das compras do período corrente. */
export function faturaAberta(cartao: Cartao, lancamentos: Lancamento[], refISO = hoje()): number {
  return lancamentosDaFaturaAberta(cartao, lancamentos, refISO).reduce((s, l) => s + l.valor, 0)
}

/** Limite utilizado do cartão: a fatura aberta (compras do período corrente). */
export function limiteUsado(cartao: Cartao, lancamentos: Lancamento[]): number {
  return faturaAberta(cartao, lancamentos)
}

export function limiteDisponivel(cartao: Cartao, lancamentos: Lancamento[]): number {
  return (cartao.limite_total || 0) - limiteUsado(cartao, lancamentos)
}
