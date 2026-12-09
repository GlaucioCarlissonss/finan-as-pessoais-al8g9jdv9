/* Fatura de cartão: a fatura é o MÊS DE COMPETÊNCIA, e ela é LÍQUIDA.
 *
 * DEFEITO MEDIDO (09/12/2026, conta do dono): a tela de Cartões mostrava
 * "fatura 208,14" no Cartão Itaú e "fatura 718,43 / disponível -628,43" no
 * Carrefour, números que não existem na conta dele. Causa: a fatura era somada
 * pela JANELA DE COMPRAS (`data_consumo` entre o último fechamento e o
 * próximo), e o `dia_fechamento` é 0 (não informado) em quase todos os cartões —
 * com fechamento 0 a janela caía no mês civil e pegava 3 compras do Itaú
 * (208,14) e 15 do Carrefour (718,43).
 *
 * A competência, ao contrário, JÁ ESTÁ GRAVADA em `data` (1º dia do mês), pela
 * regra de `@/lib/competencia`. É ela que a tela de Lançamentos, o Início e o
 * Dashboard Financeiro usam. Aqui não se recalcula competência: seria uma
 * segunda verdade, e a tela diria uma coisa e a fatura outra.
 *
 * Os números que o dono espera em dez/2026, por competência e LÍQUIDOS:
 *   Cartão Itaú             8.093,09  (12.895,69 de compras − 4.802,60 de estornos)
 *   Cartão Nubank (esposa)  1.994,77
 *   Cartão Nubank (Glaucio)   644,21
 *   Cartão Bradesco           597,26
 *   Cartão Carrefour          311,08
 *
 * LÍQUIDA = compras − créditos daquele cartão no mês. O estorno abate a fatura;
 * ele nunca é receita (ver `@/lib/ajustes`) e nunca entra no resultado do mês.
 */
import type { Cartao, Lancamento } from '@/lib/dados'
import { deslocarMes, hoje, mesAtual } from '@/lib/format'
import { competenciaDe, diaDoConsumo } from '@/lib/competencia'

/** 'YYYY-MM' da fatura de um lançamento: o mês da `data` (competência). */
export function mesFatura(l: string | Pick<Lancamento, 'data'>): string {
  const data = typeof l === 'string' ? l : l.data
  return data.slice(0, 7)
}

export type LinhaFatura = { mes: string; total: number; lancamentos: Lancamento[] }

/** Faturas do cartão (mês de competência → total líquido), da mais recente para a mais antiga. */
export function faturasDoCartao(cartao: Cartao, lancamentos: Lancamento[]): LinhaFatura[] {
  const mapa = new Map<string, Lancamento[]>()
  for (const l of lancamentos) {
    if (l.cartao_id !== cartao.id) continue
    if (l.tipo !== 'despesa' && !ehCreditoDoCartao(l)) continue
    const mes = mesFatura(l)
    const lista = mapa.get(mes) || []
    lista.push(l)
    mapa.set(mes, lista)
  }
  return Array.from(mapa.entries())
    .map(([mes, lista]) => ({ mes, total: totalDaLinha(lista), lancamentos: lista }))
    .sort((a, b) => b.mes.localeCompare(a.mes))
}

/** Crédito que abate a fatura deste cartão (receita lançada no cartão). */
export function ehCreditoDoCartao(l: Pick<Lancamento, 'tipo' | 'cartao_id'>): boolean {
  return l.tipo === 'receita' && Boolean(l.cartao_id)
}

/** Total líquido de um conjunto de linhas de fatura: compras − créditos. */
export function totalDaLinha(lista: Lancamento[]): number {
  let total = 0
  for (const l of lista) {
    if (l.tipo === 'despesa') total += l.valor
    else if (ehCreditoDoCartao(l)) total -= l.valor
  }
  return Math.round(total * 100) / 100
}

/**
 * Lançamentos de uma fatura de competência ('YYYY-MM'): compras E créditos do
 * cartão naquele mês. Os créditos entram porque a fatura que o banco cobra é
 * líquida — esconder o estorno faria o total da lista não fechar com o número.
 * Compra mais recente primeiro; crédito no topo (é o que mais chama atenção).
 */
export function lancamentosDaFatura(
  cartao: Cartao,
  lancamentos: Lancamento[],
  mes: string,
): Lancamento[] {
  return lancamentos
    .filter(
      (l) =>
        l.cartao_id === cartao.id &&
        mesFatura(l) === mes &&
        (l.tipo === 'despesa' || ehCreditoDoCartao(l)),
    )
    .sort((a, b) => {
      if (a.tipo !== b.tipo) return a.tipo === 'receita' ? -1 : 1
      return diaDoConsumo(b).localeCompare(diaDoConsumo(a))
    })
}

/** A fatura de um mês: o número que a tela mostra, com as partes que o formam. */
export type FaturaMes = {
  mes: string
  /** Soma das compras do mês. */
  compras: number
  /** Soma dos estornos/descontos do mês (abatimento). */
  creditos: number
  /** compras − creditos: o que a fatura cobra. */
  liquido: number
  /** Compras + créditos, na ordem da fatura (créditos primeiro). */
  lancamentos: Lancamento[]
  quantidade: number
  quantidadeCreditos: number
}

export function faturaDoMes(cartao: Cartao, lancamentos: Lancamento[], mes: string): FaturaMes {
  const lista = lancamentosDaFatura(cartao, lancamentos, mes)
  let compras = 0
  let creditos = 0
  let quantidadeCreditos = 0
  for (const l of lista) {
    if (l.tipo === 'despesa') compras += l.valor
    else {
      creditos += l.valor
      quantidadeCreditos += 1
    }
  }
  return {
    mes,
    compras: Math.round(compras * 100) / 100,
    creditos: Math.round(creditos * 100) / 100,
    liquido: Math.round((compras - creditos) * 100) / 100,
    lancamentos: lista,
    quantidade: lista.length,
    quantidadeCreditos,
  }
}

/**
 * Mês da fatura em aberto do cartão: o MÊS CORRENTE.
 *
 * Não é `competenciaDe(hoje)`: a competência de cada lançamento JÁ ESTÁ GRAVADA
 * em `data` (migração 0041). Recalcular a competência de hoje devolvia a fatura
 * do mês SEGUINTE sempre que o dia do mês passasse do fechamento — medido em
 * 09/12/2026 no Nubank da esposa (fechamento 2): a tela mostrava fatura
 * R$ 0,00 com R$ 1.994,77 de compras em dezembro. O mês corrente é a fatura que
 * ainda está aberta; as próximas ficam no seletor de fatura do detalhe.
 */
export function mesDaFaturaAtual(
  _cartao: Pick<Cartao, 'dia_fechamento'>,
  _refISO = hoje(),
): string {
  return mesAtual()
}

export type PeriodoFatura = { inicio: string; fim: string; mes: string }

/**
 * Janela de COMPRAS que alimenta a fatura corrente. Continua existindo só como
 * informação de tela ("compras de X a Y") — NÃO é a conta da fatura, porque com
 * `dia_fechamento` 0 ela vira o mês civil e mente (defeito de 09/12/2026).
 */
export function periodoFaturaAtual(
  cartao: Pick<Cartao, 'dia_fechamento'>,
  refISO = hoje(),
): PeriodoFatura {
  const mes = mesDaFaturaAtual(cartao, refISO)
  const fechamento = cartao?.dia_fechamento || 0
  if (fechamento >= 1 && fechamento <= 28) {
    const inicio = `${deslocarMes(mes, -1)}-${String(fechamento + 1).padStart(2, '0')}`
    return { inicio, fim: `${mes}-${String(fechamento).padStart(2, '0')}`, mes }
  }
  return { inicio: `${mes}-01`, fim: `${mes}-31`, mes }
}

/**
 * Lançamentos que formam a fatura aberta: os mesmos da competência corrente.
 * O nome é mantido porque o Início usa esta lista no painel do card de cartão —
 * e o painel tem de fechar EXATAMENTE com o número do card.
 */
export function lancamentosDaFaturaAberta(
  cartao: Cartao,
  lancamentos: Lancamento[],
  refISO = hoje(),
): Lancamento[] {
  return lancamentosDaFatura(cartao, lancamentos, mesDaFaturaAtual(cartao, refISO))
}

/** Fatura atual (competência de hoje), LÍQUIDA. */
export function faturaAberta(cartao: Cartao, lancamentos: Lancamento[], refISO = hoje()): number {
  return faturaDoMes(cartao, lancamentos, mesDaFaturaAtual(cartao, refISO)).liquido
}

/**
 * Limite utilizado = fatura atual líquida. Compra menos estorno, porque o
 * estorno devolve limite de verdade.
 */
export function limiteUsado(cartao: Cartao, lancamentos: Lancamento[]): number {
  return faturaAberta(cartao, lancamentos)
}

export function limiteDisponivel(cartao: Cartao, lancamentos: Lancamento[]): number {
  return (cartao.limite_total || 0) - limiteUsado(cartao, lancamentos)
}

/** Nome do cartão como o dono pediu na tela: "Cartão Itaú · 9687". */
export function nomeDoCartao(c: Pick<Cartao, 'nome' | 'final'>): string {
  const nome = String(c.nome || '').trim() || 'Cartão'
  const final = String(c.final || '').trim()
  return final ? `${nome} · ${final}` : nome
}
