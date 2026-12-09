/* Tipos do Dashboard Financeiro (grid com sanfonas). */

import type { Lancamento } from '@/lib/dados'

/** Um lançamento no formato que o grid renderiza (valores já resolvidos). */
export type LancamentoGrid = {
  id: string
  data: string
  descricao: string
  valor: number
  tipo: 'receita' | 'despesa'
  categoria: string
  destino: string
  pago: boolean
  /** URL do anexo (arquivo do PocketBase ou URL externa); null quando não tem. */
  anexo: string | null
  /** Nome do arquivo/URL para exibir (null quando não tem anexo). */
  anexoNome: string | null
  /** Crédito da fatura (estorno/desconto): compõe devoluções, não renda. */
  creditoFatura: boolean
}

/** Uma fonte (conta) com seus lançamentos do mês, somados. */
export type GrupoFonte = {
  id: string
  nome: string
  quantidade: number
  total: number
  lancamentos: LancamentoGrid[]
}

/** Uma fonte (conta) na visão anual: 12 valores mensais e os lançamentos do ano. */
export type FonteAnual = {
  id: string
  nome: string
  quantidade: number
  total: number
  /** Valor por mês (índice 0 = janeiro). */
  meses: number[]
  lancamentos: LancamentoGrid[]
}

/** Totais do ano por mês, para a visão anual. */
export type ResumoAnual = {
  /** Receita de verdade (não inclui crédito de fatura). */
  renda: number
  /** Créditos da fatura: estornos e descontos. */
  devolucoes: number
  despesas: number
  /** renda − despesas + devoluções. */
  saldo: number
  rendaMes: number[]
  devolucoesMes: number[]
  despesasMes: number[]
  saldoMes: number[]
  fontesRenda: FonteAnual[]
  fontesDevolucoes: FonteAnual[]
  fontesDespesas: FonteAnual[]
}

/** Visão do dashboard: mês a mês (sanfonas) ou ano (matriz por mês). */
export type Visao = 'mensal' | 'anual'

/** O que o hook useFinanceiroGrid entrega para a página. */
export type EstadoGrid = {
  estado: 'carregando' | 'vazio' | 'erro' | 'pronto'
  meses: string[]
  mes: string
  setMes: (m: string) => void
  /** Receita de verdade do mês (sem crédito de fatura). */
  renda: number
  /** Créditos da fatura do mês (estornos/descontos). */
  devolucoes: number
  despesas: number
  /** renda − despesas + devoluções. */
  saldo: number
  /** Texto do critério do número: este painel conta todos os lançamentos do mês. */
  criterio: string
  /** Mesmo resultado contando só os pagos (para a tela mostrar os dois). */
  resultadoPago: number
  fontesRenda: GrupoFonte[]
  fontesDevolucoes: GrupoFonte[]
  fontesDespesas: GrupoFonte[]
  tentarNovamente: () => void
  /** Anos com lançamentos (inclui o atual), do mais novo para o mais antigo. */
  anos: string[]
  /** Ano selecionado ('YYYY') na visão anual. */
  ano: string
  setAno: (a: string) => void
  anual: ResumoAnual
  estadoAnual: EstadoGrid['estado']
}
