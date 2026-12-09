/* Dashboard Financeiro: grid tipo planilha com sanfonas por fonte (conta).
   Carrega os dados do usuário, assina realtime de lancamentos_user e agrega
   por fonte dentro do mês escolhido.

   CORREÇÃO DE DINHEIRO (08/12/2026): estorno/desconto de fatura entrava como
   RECEITA (o crédito chega positivo na fatura e era gravado com tipo receita).
   Agora as receitas do mês são separadas em RENDA (receita de verdade) e
   DEVOLUÇÕES/ESTORNOS (crédito da fatura), e o resultado é
   renda − despesas + devoluções. Nenhum dado é alterado: é classificação de
   apresentação, vinda de `@/lib/ajustes`. */
import { useCallback, useEffect, useMemo, useState } from 'react'
import pb from '@/lib/pocketbase/client'
import { useRealtime } from '@/hooks/use-realtime'
import { listar, listarLancamentos, urlAnexo, type Conta, type Lancamento } from '@/lib/dados'
import { dePocketDate, mesAtual } from '@/lib/format'
import { ehCreditoDeFatura, resumoPeriodo, rotuloCriterio } from '@/lib/ajustes'
import type { Categoria, Cartao } from '@/lib/dados'
import type {
  EstadoGrid,
  FonteAnual,
  GrupoFonte,
  LancamentoGrid,
  ResumoAnual,
} from '@/types/financeiro'

/** Nome da categoria de um lançamento (via categoria_id). */
function nomeCategoriaGrid(l: Lancamento, categorias: Categoria[]): string {
  return categorias.find((c) => c.id === l.categoria_id)?.nome || 'Sem categoria'
}

/** "Forma de pagamento": o cartão ou a conta do lançamento. */
function nomeDestinoGrid(l: Lancamento, contas: Conta[], cartoes: Cartao[] = []): string {
  if (l.cartao_id) return cartoes.find((c) => c.id === l.cartao_id)?.nome || 'Cartão'
  if (l.conta_id) return contas.find((c) => c.id === l.conta_id)?.nome || 'Conta'
  return '—'
}

/** URL do anexo de um lançamento (null quando não tem). */
function anexoDe(l: Lancamento): string | null {
  const url = urlAnexo(l)
  return url === '' ? null : url
}

/** Nome amigável do anexo (o arquivo ou a própria URL); null quando não tem. */
function anexoNomeDe(l: Lancamento): string | null {
  if (l.anexo) return l.anexo
  if (l.anexo_url) return l.anexo_url
  return null
}

/** Índice do mês (0 = janeiro) de uma data 'YYYY-MM-DD'. */
function indiceMes(data: string): number {
  return Number(data.slice(5, 7)) - 1
}

/** Converte um lançamento para o formato que as tabelas renderizam. */
function paraLancamentoGrid(
  l: Lancamento,
  contas: Conta[],
  cartoes: Cartao[],
  categorias: Categoria[],
): LancamentoGrid {
  return {
    id: l.id,
    data: l.data,
    descricao: l.descricao,
    valor: l.valor,
    tipo: l.tipo,
    categoria: nomeCategoriaGrid(l, categorias),
    destino: nomeDestinoGrid(l, contas, cartoes),
    pago: l.pago,
    anexo: anexoDe(l),
    anexoNome: anexoNomeDe(l),
    creditoFatura: ehCreditoDeFatura(l),
  }
}

export function useFinanceiroGrid(): EstadoGrid {
  const [carregando, setCarregando] = useState(true)
  const [erro, setErro] = useState(false)
  const [pronto, setPronto] = useState(false)
  const [contas, setContas] = useState<Conta[]>([])
  const [cartoes, setCartoes] = useState<Cartao[]>([])
  const [categorias, setCategorias] = useState<Categoria[]>([])
  const [lancamentos, setLancamentos] = useState<Lancamento[]>([])
  const [mes, setMes] = useState(mesAtual())
  const [ano, setAno] = useState(mesAtual().slice(0, 4))

  const carregar = useCallback(async () => {
    setCarregando(true)
    setErro(false)
    try {
      const [cs, cats, ks, ls] = await Promise.all([
        listar<Conta>('contas', { sort: 'nome' }),
        listar<Categoria>('categorias_user', { sort: 'nome' }),
        listar<Cartao>('cartoes_fatura', { sort: 'nome' }),
        listarLancamentos(),
      ])
      setContas(cs)
      setCategorias(cats)
      setCartoes(ks)
      setLancamentos(ls)
      setPronto(true)
    } catch (_) {
      setErro(true)
      setPronto(false)
    } finally {
      setCarregando(false)
    }
  }, [])

  useEffect(() => {
    if (!pb.authStore.isValid) return
    carregar()
  }, [carregar])

  // Realtime: INSERT, UPDATE (e DELETE, que também muda os totais). Aplica
  // direto no estado local, sem recarregar; unsubscribe fica no useRealtime.
  const aplicarEvento = useCallback((e: { action: string; record: Record<string, unknown> }) => {
    setLancamentos((atuais) => {
      if (e.action === 'delete') return atuais.filter((l) => l.id !== e.record.id)
      const bruto = e.record as unknown as Lancamento
      const novo: Lancamento = {
        ...bruto,
        data: dePocketDate(bruto.data),
      }
      const i = atuais.findIndex((l) => l.id === novo.id)
      if (i >= 0) {
        const copia = [...atuais]
        copia[i] = { ...copia[i], ...novo }
        return copia
      }
      return [novo, ...atuais]
    })
  }, [])
  useRealtime('lancamentos_user', aplicarEvento)

  const meses = useMemo(() => {
    const s = new Set<string>()
    for (const l of lancamentos) s.add(l.data.slice(0, 7))
    const lista = [...s].sort().reverse()
    const atual = mesAtual()
    if (!lista.includes(atual)) lista.unshift(atual)
    return lista
  }, [lancamentos])

  const doMes = useMemo(
    () => lancamentos.filter((l) => l.data.slice(0, 7) === mes),
    [lancamentos, mes],
  )

  /* Três naturezas (ver `@/lib/ajustes`): renda, devoluções/estornos, despesas. */
  const renda = useMemo(
    () => doMes.filter((l) => l.tipo === 'receita' && !ehCreditoDeFatura(l)),
    [doMes],
  )
  const devolucoesDoMes = useMemo(() => doMes.filter((l) => ehCreditoDeFatura(l)), [doMes])
  const despesasDoMes = useMemo(() => doMes.filter((l) => l.tipo === 'despesa'), [doMes])

  const totalRenda = useMemo(() => renda.reduce((s, l) => s + l.valor, 0), [renda])
  const totalDevolucoes = useMemo(
    () => devolucoesDoMes.reduce((s, l) => s + l.valor, 0),
    [devolucoesDoMes],
  )
  const totalDespesas = useMemo(
    () => despesasDoMes.reduce((s, l) => s + l.valor, 0),
    [despesasDoMes],
  )

  /* Critério do número (ordem do dono, 08/12/2026): este dashboard conta TODOS
     os lançamentos do mês, pagos e previstos, e diz isso na tela. */
  const resumoMes = useMemo(() => resumoPeriodo(lancamentos, mes, mes), [lancamentos, mes])
  const criterio = rotuloCriterio('todos', resumoMes)
  const resultadoPago = resumoMes.pagos.resultado

  const grupos = useMemo(() => {
    const montar = (de: Lancamento[]): GrupoFonte[] => {
      const mapa = new Map<string, Lancamento[]>()
      for (const l of de) {
        const fonteId = l.conta_id || 'sem-fonte'
        const lista = mapa.get(fonteId) || []
        lista.push(l)
        mapa.set(fonteId, lista)
      }
      const out: GrupoFonte[] = []
      for (const [fonteId, ls] of mapa) {
        const ordenados = [...ls].sort((a, b) => b.data.localeCompare(a.data))
        const conta = contas.find((c) => c.id === fonteId)
        out.push({
          id: fonteId,
          nome: conta?.nome || 'Sem conta',
          quantidade: ordenados.length,
          total: ordenados.reduce((s, l) => s + l.valor, 0),
          lancamentos: ordenados.map((l) => paraLancamentoGrid(l, contas, cartoes, categorias)),
        })
      }
      return out.sort((a, b) => b.total - a.total)
    }
    return {
      renda: montar(renda),
      devolucoes: montar(devolucoesDoMes),
      despesas: montar(despesasDoMes),
    }
  }, [renda, devolucoesDoMes, despesasDoMes, contas, cartoes, categorias])

  // Visão anual: mesmos lançamentos (e mesmo realtime), agregados por mês do ano.
  const anos = useMemo(() => {
    const s = new Set<string>([mesAtual().slice(0, 4)])
    for (const l of lancamentos) s.add(l.data.slice(0, 4))
    return [...s].sort().reverse()
  }, [lancamentos])

  const doAno = useMemo(
    () => lancamentos.filter((l) => l.data.slice(0, 4) === ano),
    [lancamentos, ano],
  )

  const anual = useMemo((): ResumoAnual => {
    const rendaMes = Array.from({ length: 12 }, () => 0)
    const devolucoesMes = Array.from({ length: 12 }, () => 0)
    const despesasMes = Array.from({ length: 12 }, () => 0)

    const rendaAno = doAno.filter((l) => l.tipo === 'receita' && !ehCreditoDeFatura(l))
    const devolucoesAno = doAno.filter((l) => ehCreditoDeFatura(l))
    const despesasAno = doAno.filter((l) => l.tipo === 'despesa')

    const montar = (de: Lancamento[]): FonteAnual[] => {
      const mapa = new Map<string, Lancamento[]>()
      for (const l of de) {
        const fonteId = l.conta_id || 'sem-fonte'
        const lista = mapa.get(fonteId) || []
        lista.push(l)
        mapa.set(fonteId, lista)
      }
      const fontes: FonteAnual[] = []
      for (const [fonteId, ls] of mapa) {
        const meses = Array.from({ length: 12 }, () => 0)
        for (const l of ls) meses[indiceMes(l.data)] += l.valor
        const conta = contas.find((c) => c.id === fonteId)
        const ordenados = [...ls].sort((a, b) => b.data.localeCompare(a.data))
        fontes.push({
          id: fonteId,
          nome: conta?.nome || 'Sem conta',
          quantidade: ls.length,
          total: meses.reduce((s, v) => s + v, 0),
          meses,
          lancamentos: ordenados.map((l) => paraLancamentoGrid(l, contas, cartoes, categorias)),
        })
      }
      return fontes.sort((a, b) => b.total - a.total)
    }

    for (const l of rendaAno) rendaMes[indiceMes(l.data)] += l.valor
    for (const l of devolucoesAno) devolucoesMes[indiceMes(l.data)] += l.valor
    for (const l of despesasAno) despesasMes[indiceMes(l.data)] += l.valor

    const renda = rendaMes.reduce((s, v) => s + v, 0)
    const devolucoes = devolucoesMes.reduce((s, v) => s + v, 0)
    const despesas = despesasMes.reduce((s, v) => s + v, 0)
    return {
      renda,
      devolucoes,
      despesas,
      saldo: renda - despesas + devolucoes,
      rendaMes,
      devolucoesMes,
      despesasMes,
      saldoMes: rendaMes.map((r, i) => r - despesasMes[i] + devolucoesMes[i]),
      fontesRenda: montar(rendaAno),
      fontesDevolucoes: montar(devolucoesAno),
      fontesDespesas: montar(despesasAno),
    }
  }, [doAno, contas, cartoes, categorias])

  const estadoAnual: EstadoGrid['estado'] = erro
    ? 'erro'
    : carregando && !pronto
      ? 'carregando'
      : pronto && doAno.length === 0
        ? 'vazio'
        : 'pronto'

  const estado: EstadoGrid['estado'] = erro
    ? 'erro'
    : carregando && !pronto
      ? 'carregando'
      : pronto && doMes.length === 0
        ? 'vazio'
        : 'pronto'

  return {
    estado,
    meses,
    mes,
    setMes,
    renda: totalRenda,
    devolucoes: totalDevolucoes,
    despesas: totalDespesas,
    saldo: totalRenda - totalDespesas + totalDevolucoes,
    criterio,
    resultadoPago,
    fontesRenda: grupos.renda,
    fontesDevolucoes: grupos.devolucoes,
    fontesDespesas: grupos.despesas,
    tentarNovamente: carregar,
    anos,
    ano,
    setAno,
    anual,
    estadoAnual,
  }
}

export default useFinanceiroGrid
