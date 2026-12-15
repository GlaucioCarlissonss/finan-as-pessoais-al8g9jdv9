/* Tipos do Dashboard Financeiro (grid com sanfonas por fonte). */

import type { Lancamento } from '@/lib/dados'

/** Um lançamento no formato que o grid renderiza (valores já resolvidos). */
export type LancamentoGrid = {
  id: string
  data: string
  descricao: string
  valor: number
  tipo: 'receita' | 'despesa'
  categoria: string
  /** Forma de pagamento: "Cartão Itaú · 9687" / "Conta corrente". */
  destino: string
  pago: boolean
  /** URL do anexo (arquivo do PocketBase ou URL externa); null quando não tem. */
  anexo: string | null
  /** Nome do arquivo/URL para exibir (null quando não tem anexo). */
  anexoNome: string | null
  /** Crédito da fatura (estorno/desconto): compõe devoluções, não renda. */
  creditoFatura: boolean
}

/** Uma fonte (cartão ou conta) com seus lançamentos do período, somados. */
export type GrupoFonte = {
  /** `cartao:<id>` quando a linha foi no cartão; `conta:<id>` quando não. */
  id: string
  nome: string
  quantidade: number
  total: number
  /** Só na sanfona de DESPESAS: soma bruta das despesas da fonte. */
  total_bruto?: number
  /** Só na sanfona de DESPESAS: devoluções do mesmo cartão já abatidas. */
  total_devolucoes?: number
  lancamentos: LancamentoGrid[]
}

/** Uma fonte na visão anual: 12 valores mensais e os lançamentos do ano. */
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
  /** Créditos da fatura: estornos e descontos. Abatem o saldo (12/12/2026). */
  devolucoes: number
  despesas: number
  /** renda − despesas + devoluções (ordem do dono, 12/12/2026). */
  saldo: number
  rendaMes: number[]
  devolucoesMes: number[]
  despesasMes: number[]
  saldoMes: number[]
  /**
   * SALDO ACUMULADO no fim de cada mês (ordem do dono, 14/12/2026: "o valor em
   * conta de um mês seja somado com o valor do resultado no mês seguinte"). É o
   * acumulado do mês anterior + o resultado do mês, DENTRO do ano escolhido:
   * o primeiro mês com resultado começa nele próprio, os meses seguintes herdam
   * o acumulado (mesmo sem lançamentos) e null = antes do primeiro mês com
   * dados (a matriz mostra "—").
   */
  saldoAcumuladoMes: (number | null)[]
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
  /** Créditos da fatura do mês (estornos/descontos). Informativo. */
  devolucoes: number
  despesas: number
  /** renda − despesas + devoluções (ordem do dono, 12/12/2026). */
  saldo: number
  /** O mesmo número de 'saldo', com o nome que a tela usa: Resultado. */
  resultadoMes: number
  /** Texto do critério do número: este painel conta todos os lançamentos do mês. */
  criterio: string
  /** Mesmo resultado contando só os pagos (para a tela mostrar os dois). */
  resultadoPago: number
  /** Quanto os previstos mudam o resultado (renda − despesas + devoluções). */
  resultadoPrevisto: number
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
