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
  anexo: string | null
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
