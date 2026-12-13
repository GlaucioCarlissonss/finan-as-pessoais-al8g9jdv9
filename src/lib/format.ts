/* Formatação e helpers financeiros (pt-BR, BRL) */
import type { Lancamento } from '@/lib/dados'

export const MESES_ABREV = [
  'jan',
  'fev',
  'mar',
  'abr',
  'mai',
  'jun',
  'jul',
  'ago',
  'set',
  'out',
  'nov',
  'dez',
]

export const MESES_LONGOS = [
  'Janeiro',
  'Fevereiro',
  'Março',
  'Abril',
  'Maio',
  'Junho',
  'Julho',
  'Agosto',
  'Setembro',
  'Outubro',
  'Novembro',
  'Dezembro',
]

const brl = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' })

export function moeda(v: number): string {
  return brl.format(Number.isFinite(v) ? v : 0)
}

export function moedaCompacta(v: number): string {
  const abs = Math.abs(v)
  if (abs >= 1000000)
    return (v < 0 ? '-' : '') + 'R$ ' + (abs / 1000000).toFixed(1).replace('.', ',') + 'M'
  if (abs >= 1000)
    return (v < 0 ? '-' : '') + 'R$ ' + (abs / 1000).toFixed(1).replace('.', ',') + 'k'
  return moeda(v)
}

/** 'YYYY-MM' do mês atual (ou de uma data). */
export function mesAtual(d = new Date()): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`
}

export function deslocarMes(mes: string, delta: number): string {
  const [ano, m] = mes.split('-').map(Number)
  const d = new Date(ano, m - 1 + delta, 1)
  return mesAtual(d)
}

export function rotuloMes(mes: string): string {
  const [ano, m] = mes.split('-').map(Number)
  return `${MESES_ABREV[m - 1]}/${String(ano).slice(2)}`
}

/** Rótulo curto do mês, sem ano: 'jan', 'fev'… (para eixos de gráfico). */
export function rotuloMesCurto(mes: string): string {
  const m = Number(mes.split('-')[1])
  return MESES_ABREV[m - 1] || mes
}

/**
 * Número do banco → texto do input, no formato pt-BR (6.48 → "6,48").
 *
 * Defeito medido em 13/12/2026: `String(6.48)` = "6.48", e o parser pt-BR lia
 * 648 — a parcela de R$ 6,48 virava R$ 648,00 ao aplicar o alcance. O input tem
 * de receber a MESMA forma que o parser espera.
 */
export function valorParaTexto(v?: number | null): string {
  if (v === undefined || v === null) return ''
  const n = Number(v)
  if (!Number.isFinite(n)) return ''
  if (Number.isInteger(n)) return String(n)
  return n.toFixed(2).replace('.', ',')
}

/**
 * Texto digitado (ou vindo do banco) → número, na convenção pt-BR.
 *
 *   "6,48"     → 6.48    (vírgula é o decimal)
 *   "1.234,56" → 1234.56 (ponto é milhar)
 *   "648"      → 648
 *   "6.48"     → 6.48    (defensivo: ponto com 1–2 dígitos depois é decimal)
 *   "1.234"    → 1234    (ponto com 3 dígitos depois é milhar)
 *
 * O caso do ponto é ambíguo em pt-BR, então a decisão vem do que está DEPOIS
 * dele: 3 dígitos = milhar, 1 ou 2 = decimal. Nunca apagar a vírgula.
 */
export function numeroBr(v: string): number {
  const s = (v || '').trim().replace(/\s/g, '')
  if (!s) return NaN
  if (s.includes(',')) return Number(s.replace(/\./g, '').replace(',', '.'))
  const pontos = s.split('.').length - 1
  if (pontos === 0) return Number(s)
  if (pontos > 1) return Number(s.replace(/\./g, ''))
  const depois = s.split('.')[1] || ''
  return Number(depois.length === 3 ? s.replace('.', '') : s)
}

/** Resumo de um período: total de receitas, despesas e saldo dos lançamentos pagos. */
export function resumoMes(
  lancamentos: Lancamento[],
  inicio: string,
  fim: string,
): { receitas: number; despesas: number; saldo: number } {
  let receitas = 0
  let despesas = 0
  for (const l of lancamentos) {
    const mes = l.data.slice(0, 7)
    if (mes < inicio || mes > fim) continue
    if (l.tipo === 'receita') receitas += l.valor
    else despesas += l.valor
  }
  return { receitas, despesas, saldo: receitas - despesas }
}

export function nomeMes(mes: string): string {
  const [ano, m] = mes.split('-').map(Number)
  return `${MESES_LONGOS[m - 1]} de ${ano}`
}

/** 'YYYY-MM-DD' de hoje (fuso local). */
export function hoje(): string {
  const d = new Date()
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

export function rotuloData(iso: string): string {
  const [y, m, d] = iso.split('-').map(Number)
  if (!y || !m || !d) return iso
  return `${String(d).padStart(2, '0')} ${MESES_ABREV[m - 1]} ${String(y).slice(2)}`
}

/** Data ISO de um value de input date para o PocketBase (meio-dia UTC: não desloca). */
export function paraPocketDate(iso: string): string {
  return iso ? `${iso} 12:00:00.000Z` : iso
}

/** PocketBase date → 'YYYY-MM-DD' (o SDK devolve Date quando deserializa). */
export function dePocketDate(v: unknown): string {
  if (!v) return ''
  if (typeof v === 'string') return v.slice(0, 10)
  const d = v as Date
  return d instanceof Date ? d.toISOString().slice(0, 10) : String(v).slice(0, 10)
}

/**
 * Avança uma data ISO 'YYYY-MM-DD' em n meses, mantendo o dia do mês. Em mês
 * mais curto (compra dia 31, fevereiro), o dia cai no último do mês — a parcela
 * existe, não pula.
 */
export function somarMeses(iso: string, n: number): string {
  if (!iso) return iso
  const [y, m, d] = iso.split('-').map(Number)
  if (!y || !m || !d) return iso
  const alvo = new Date(y, m - 1 + n, 1)
  const ultimoDia = new Date(alvo.getFullYear(), alvo.getMonth() + 1, 0).getDate()
  const dia = Math.min(d, ultimoDia)
  return `${alvo.getFullYear()}-${String(alvo.getMonth() + 1).padStart(2, '0')}-${String(dia).padStart(2, '0')}`
}

export function pct(v: number): string {
  if (!Number.isFinite(v)) return '—'
  return (v * 100).toFixed(0).replace('.', ',') + '%'
}

export type CorSemaforo = 'verde' | 'amarelo' | 'vermelho'

/** Semáforo de orçamento: verde < 70%, amarelo 70–100%, vermelho > 100%. */
export function semaforo(realizado: number, limite: number): CorSemaforo {
  if (limite <= 0) return realizado > 0 ? 'vermelho' : 'verde'
  const r = realizado / limite
  if (r <= 0.7) return 'verde'
  if (r <= 1) return 'amarelo'
  return 'vermelho'
}

export function baixarCsv(nomeArquivo: string, linhas: (string | number)[][]) {
  const conteudo = linhas
    .map((l) =>
      l
        .map((c) => {
          const s = String(c ?? '')
          return /[";\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s
        })
        .join(';'),
    )
    .join('\n')
  const blob = new Blob(['\uFEFF' + conteudo], { type: 'text/csv;charset=utf-8' })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = nomeArquivo
  a.click()
  URL.revokeObjectURL(url)
}
