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
}

/** Um fonte (conta) com seus lançamentos do mês, somados. */
export type GrupoFonte = {
  id: string
  nome: string
  quantidade: number
  total: number
  lancamentos: LancamentoGrid[]
}

/** O que o hook useFinanceiroGrid entrega para a página. */
export type EstadoGrid = {
  estado: 'carregando' | 'vazio' | 'erro' | 'pronto'
  meses: string[]
  mes: string
  setMes: (m: string) => void
  receitas: number
  despesas: number
  saldo: number
  fontesReceitas: GrupoFonte[]
  fontesDespesas: GrupoFonte[]
  tentarNovamente: () => void
}
