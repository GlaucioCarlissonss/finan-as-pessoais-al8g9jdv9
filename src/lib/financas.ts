/* Utilidades de formatação e cálculo financeiro */

export type Lancamento = {
  id: string
  data: string
  competencia: string
  descricao: string
  valor: number
  tipo: 'receita' | 'despesa'
  fluxo: 'R' | 'E' | 'D'
  categoria: string
  cartao: string
  pago: boolean
  expand?: { categoria?: Categoria }
}

export type Categoria = {
  id: string
  nome: string
  grupo: string
  tipo: 'fixa' | 'variavel'
}

export type Teto = {
  id: string
  cartao: string
  valor: number
  ativo: boolean
}

export const MESES: { key: string; label: string }[] = [
  { key: '2026-01', label: 'jan/26' },
  { key: '2026-02', label: 'fev/26' },
  { key: '2026-03', label: 'mar/26' },
  { key: '2026-04', label: 'abr/26' },
  { key: '2026-05', label: 'mai/26' },
  { key: '2026-06', label: 'jun/26' },
  { key: '2026-07', label: 'jul/26' },
  { key: '2026-08', label: 'ago/26' },
  { key: '2026-09', label: 'set/26' },
  { key: '2026-10', label: 'out/26' },
  { key: '2026-11', label: 'nov/26' },
  { key: '2026-12', label: 'dez/26' },
]

export function nomeMes(key: string): string {
  const m = MESES.find((x) => x.key === key)
  return m ? m.label : key
}

const brl = new Intl.NumberFormat('pt-BR', {
  style: 'currency',
  currency: 'BRL',
  maximumFractionDigits: 2,
})

export function moeda(v: number): string {
  return brl.format(Number.isFinite(v) ? v : 0)
}

export function moedaCurta(v: number): string {
  const abs = Math.abs(v)
  if (abs >= 1000) {
    return (v < 0 ? '-' : '') + 'R$ ' + (abs / 1000).toFixed(1).replace('.', ',') + ' mil'
  }
  return moeda(v)
}

export function pct(v: number): string {
  if (!Number.isFinite(v)) return '—'
  return (v * 100).toFixed(1).replace('.', ',') + '%'
}

export type Resumo = {
  receitaPrevisivel: number
  entradasEventuais: number
  despesa: number
  saldo: number
  deficitEstrutural: number
  cobertura: number
  totalCartao: number
}

export function resumoDe(lanc: Lancamento[]): Resumo {
  let receitaPrevisivel = 0
  let entradasEventuais = 0
  let despesa = 0
  let totalCartao = 0
  for (const l of lanc) {
    if (l.fluxo === 'R') receitaPrevisivel += l.valor
    else if (l.fluxo === 'E') entradasEventuais += l.valor
    else if (l.fluxo === 'D') {
      despesa += l.valor
      if (l.cartao) totalCartao += l.valor
    }
  }
  return {
    receitaPrevisivel,
    entradasEventuais,
    despesa,
    saldo: receitaPrevisivel + entradasEventuais - despesa,
    deficitEstrutural: receitaPrevisivel - despesa,
    cobertura: despesa > 0 ? receitaPrevisivel / despesa : 0,
    totalCartao,
  }
}

export function porCategoria(lanc: Lancamento[]): { nome: string; grupo: string; valor: number }[] {
  const mapa = new Map<string, { nome: string; grupo: string; valor: number }>()
  for (const l of lanc) {
    if (l.fluxo !== 'D') continue
    const nome = l.expand?.categoria?.nome || l.descricao || 'Sem categoria'
    const grupo = l.expand?.categoria?.grupo || 'Outros'
    const atual = mapa.get(nome) || { nome, grupo, valor: 0 }
    atual.valor += l.valor
    mapa.set(nome, atual)
  }
  return Array.from(mapa.values()).sort((a, b) => b.valor - a.valor)
}

export function porCartao(lanc: Lancamento[]): Map<string, number> {
  const mapa = new Map<string, number>()
  for (const l of lanc) {
    if (l.fluxo !== 'D' || !l.cartao) continue
    mapa.set(l.cartao, (mapa.get(l.cartao) || 0) + l.valor)
  }
  return mapa
}

export const CORES = ['#1f3864', '#c00000', '#2e75b6', '#7f6000', '#548235', '#7030a0', '#bf8f00']

export function corDoGrupo(grupo: string): string {
  const mapa: Record<string, string> = {
    Renda: '#548235',
    Moradia: '#1f3864',
    Alimentação: '#c00000',
    Casa: '#2e75b6',
    Saúde: '#7030a0',
    Educação: '#bf8f00',
    Transporte: '#7f6000',
    Vestuário: '#a05195',
    Impostos: '#595959',
    Dívidas: '#8b0000',
    Outros: '#808080',
  }
  return mapa[grupo] || '#808080'
}
