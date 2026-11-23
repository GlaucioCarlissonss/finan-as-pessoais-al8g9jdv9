/* Cartões: limite, juros e parcelas futuras — extraídos da auditoria das
   faturas de setembro/2026. Fonte: painel "Família G&B" (10/11/2026). */

export type CartaoInfo = {
  nome: string
  titular: string
  final: string
  limite_total: number
  limite_usado: number
  parcelas_futuras: number
  juros_mes: number
  cet_ano: number
  fatura_set: number
  vencimento_dia: number
  fatura_anexada: boolean
  observacao: string
}

export const CARTOES_BASE: CartaoInfo[] = [
  {
    nome: 'Cartão Itaú',
    titular: 'Glaucio',
    final: '9687',
    limite_total: 58051,
    limite_usado: 27023.67,
    parcelas_futuras: 19762.05,
    juros_mes: 15.23,
    cet_ano: 461.1,
    fatura_set: 7137.54,
    vencimento_dia: 10,
    fatura_anexada: true,
    observacao: 'Maior crédito da carteira e maior uso. 45% do limite comprometido.',
  },
  {
    nome: 'Cartão Bradesco',
    titular: 'Glaucio',
    final: '1095/6514',
    limite_total: 23600,
    limite_usado: 5793.44,
    parcelas_futuras: 2876.02,
    juros_mes: 14.99,
    cet_ano: 0,
    fatura_set: 2917.42,
    vencimento_dia: 10,
    fatura_anexada: true,
    observacao: 'Menos de 25% do limite usado: folga. Concentra assinaturas digitais.',
  },
  {
    nome: 'Cartão Nubank (esposa)',
    titular: 'Beatriz',
    final: '',
    limite_total: 6900,
    limite_usado: 5222.61,
    parcelas_futuras: 3862,
    juros_mes: 16.1,
    cet_ano: 503.15,
    fatura_set: 1360.62,
    vencimento_dia: 9,
    fatura_anexada: true,
    observacao: '76% do limite comprometido e o maior saldo em aberto da carteira (R$ 3.862).',
  },
  {
    nome: 'Cartão Renner',
    titular: 'Beatriz',
    final: '2150',
    limite_total: 2400,
    limite_usado: 788.62,
    parcelas_futuras: 589.76,
    juros_mes: 18.99,
    cet_ano: 705.61,
    fatura_set: 198.84,
    vencimento_dia: 10,
    fatura_anexada: true,
    observacao: 'Juro mais caro da carteira: 705% ao ano. Quitar e encerrar.',
  },
  {
    nome: 'Cartão C&A',
    titular: 'Beatriz',
    final: '3504',
    limite_total: 1900,
    limite_usado: 139.85,
    parcelas_futuras: 139.85,
    juros_mes: 18.99,
    cet_ano: 0,
    fatura_set: 138.36,
    vencimento_dia: 12,
    fatura_anexada: true,
    observacao: 'Em desmobilização: sem compras novas. Saldo a vencer encerra em nov/26.',
  },
  {
    nome: 'Cartão Nubank (Glaucio)',
    titular: 'Glaucio',
    final: '',
    limite_total: 0,
    limite_usado: 0,
    parcelas_futuras: 0,
    juros_mes: 0,
    cet_ano: 0,
    fatura_set: 289.51,
    vencimento_dia: 0,
    fatura_anexada: false,
    observacao: 'Fatura não anexada — valor apenas da planilha. Pendência documental.',
  },
  {
    nome: 'Cartão Carrefour',
    titular: 'Glaucio',
    final: '',
    limite_total: 0,
    limite_usado: 0,
    parcelas_futuras: 0,
    juros_mes: 0,
    cet_ano: 0,
    fatura_set: 204.13,
    vencimento_dia: 14,
    fatura_anexada: false,
    observacao: 'Fatura não anexada — valor apenas da planilha. Pendência documental.',
  },
]

/** Assinaturas digitais recorrentes identificadas nas faturas. */
export const ASSINATURAS = [
  {
    nome: 'Anthropic Claude Team',
    valor: 276.0,
    cartao: 'Cartão Bradesco',
    obs: 'Câmbio 1:1 a confirmar',
  },
  {
    nome: 'Bradesco Aut (débito automático)',
    valor: 107.83,
    cartao: 'Cartão Bradesco',
    obs: 'Varia a cada mês',
  },
  { nome: 'Apple.com/Bill', valor: 75.98, cartao: 'Cartão Nubank (esposa)', obs: '2 assinaturas' },
  { nome: 'Hostinger', valor: 64.42, cartao: 'Cartão Bradesco', obs: 'Possível duplicidade' },
  { nome: 'Netflix', valor: 57.8, cartao: 'Cartão Nubank (esposa)', obs: 'Streaming' },
]
