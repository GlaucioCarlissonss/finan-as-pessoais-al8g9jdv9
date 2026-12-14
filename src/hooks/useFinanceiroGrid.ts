/* Dashboard Financeiro: grid tipo planilha com sanfonas por FONTE (cartão ou conta).
   Carrega os dados do usuário, assina realtime de lancamentos_user e agrega
   por fonte dentro do mês escolhido.

   REGRA DE DINHEIRO (dono, 12/12/2026, mantida): a conta é LÍQUIDA — o crédito
   de fatura abate a despesa. Desde 13/12/2026 ele não é mais um número na tela:
   entra dentro de "Despesas" (`despesasLiquidas()`) e a conta escrita passa a
   ser renda − despesas = resultado. Em dez/2026, todos os lançamentos:
   27.852,00 − 15.190,41 = R$ 12.661,59 (bruta 20.537,63 menos 5.347,22).

   SANFONA DE DESPESAS: a fonte CARTÃO mostra LÍQUIDA (despesas − créditos do
   mesmo cartão no mês), porque a fatura se paga líquida; a fonte CONTA segue
   bruta (não há crédito de fatura em conta). A lista da sanfona continua com a
   linha de crédito, para a soma das linhas fechar com o total do grupo.

   FONTE (defeito de 09/12/2026): as sanfonas agrupavam por `conta_id` e todas as
   linhas de cartão também carregam a conta padrão — 26 devoluções de 6 cartões
   apareciam todas em "Conta corrente". Agora a chave é o cartão quando existe. */
import { useCallback, useEffect, useMemo, useState } from 'react'
import pb from '@/lib/pocketbase/client'
import { useRealtime } from '@/hooks/use-realtime'
import { listar, listarLancamentos, urlAnexo, type Conta, type Lancamento } from '@/lib/dados'
import { dePocketDate, mesAtual } from '@/lib/format'
import { nomeDestino } from '@/components/pecas'
import { nomeDoCartao } from '@/lib/fatura'
import { ehCreditoDeFatura, resumoPeriodo, rotuloCriterio, despesasLiquidas } from '@/lib/ajustes'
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

/** "Forma de pagamento": o cartão (com o final) ou a conta do lançamento. */
function nomeDestinoGrid(l: Lancamento, contas: Conta[], cartoes: Cartao[] = []): string {
  /* DEFEITO MEDIDO (09/12/2026, print do dono "QUAL CARTÃO???"): aqui havia uma
     SEGUNDA implementação de nomeDestino que devolvia só `cartoes.nome` e caía
     no literal "Cartão" quando o id não estava na lista. O cartao_id existia em
     284 das 284 despesas de dez/2026 — o dado era descartado na renderização.
     Agora delega para a peça única, que inclui o final. */
  return nomeDestino(l, contas, cartoes)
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

/**
 * Fonte real de um lançamento: o CARTÃO quando a linha foi no cartão, senão a
 * CONTA. É a chave usada nas sanfonas e na matriz anual. Devolução de fatura
 * tem os dois campos preenchidos (cartão + conta padrão), e agrupar por conta
 * juntava 6 cartões num bloco só — defeito de 09/12/2026.
 */
function chaveFonte(l: Lancamento): string {
  if (l.cartao_id) return `cartao:${l.cartao_id}`
  if (l.conta_id) return `conta:${l.conta_id}`
  return 'sem-fonte'
}

/** Nome legível de uma chave de fonte ("Cartão Itaú · 9687", "Conta corrente"). */
function nomeFonte(chave: string, contas: Conta[], cartoes: Cartao[]): string {
  if (chave.startsWith('cartao:')) {
    const id = chave.slice(7)
    const c = cartoes.find((x) => x.id === id)
    return c ? nomeDoCartao(c) : `Cartão não cadastrado · ${id.slice(0, 6)}…`
  }
  if (chave.startsWith('conta:')) {
    const id = chave.slice(6)
    return contas.find((c) => c.id === id)?.nome || 'Sem conta'
  }
  return 'Sem conta ou cartão'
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
  const totalDespesasBruto = useMemo(
    () => despesasDoMes.reduce((s, l) => s + l.valor, 0),
    [despesasDoMes],
  )
  /* Despesa LÍQUIDA (13/12/2026): o crédito de fatura já abatido. É o número
     que a tela mostra, para `renda − despesas = resultado` fechar. */
  const totalDespesas = Math.round((totalDespesasBruto - totalDevolucoes) * 100) / 100

  /* Critério do número (ordem do dono, 08/12/2026): este dashboard conta TODOS
     os lançamentos do mês, pagos e previstos, e diz isso na tela. O RESULTADO
     vem de resumoPeriodo() — renda − despesas + devoluções (12/12/2026). */
  const resumoMes = useMemo(() => resumoPeriodo(lancamentos, mes, mes), [lancamentos, mes])
  const criterio = rotuloCriterio('todos', resumoMes)
  const resultadoPago = resumoMes.pagos.resultado
  const resultadoMes = resumoMes.todos.resultado
  const resultadoPrevisto = resumoMes.previstos.efeito

  const grupos = useMemo(() => {
    const montar = (de: Lancamento[]): GrupoFonte[] => {
      const mapa = new Map<string, Lancamento[]>()
      for (const l of de) {
        const fonteId = chaveFonte(l)
        const lista = mapa.get(fonteId) || []
        lista.push(l)
        mapa.set(fonteId, lista)
      }
      const out: GrupoFonte[] = []
      for (const [fonteId, ls] of mapa) {
        const ordenados = [...ls].sort((a, b) => b.data.localeCompare(a.data))
        out.push({
          id: fonteId,
          nome: nomeFonte(fonteId, contas, cartoes),
          quantidade: ordenados.length,
          total: ordenados.reduce((s, l) => s + l.valor, 0),
          lancamentos: ordenados.map((l) => paraLancamentoGrid(l, contas, cartoes, categorias)),
        })
      }
      return out.sort((a, b) => b.total - a.total)
    }

    /* DESPESAS POR FONTE, LÍQUIDAS NO CARTÃO (ordem do dono, 12/12/2026).
       A fatura do cartão se paga líquida: o crédito/estorno que veio nela abate
       a despesa daquele mesmo cartão no mês. Mostrar a despesa bruta ao lado de
       um resultado líquido fazia a soma das fontes não fechar com o card de
       Despesas.
         · fonte CARTÃO  -> líquida: despesas − devoluções do MESMO cartão/mês;
         · fonte CONTA   -> bruta: não existe crédito de fatura em conta.
       A lista da sanfona traz as devoluções como linha de crédito junto das
       despesas, então a soma das linhas fecha com o total do grupo.
       A sanfona "Devoluções e estornos por cartão" continua BRUTA. */
    const despesasPorFonte = (): GrupoFonte[] => {
      const devolucoesPorCartao = new Map<string, Lancamento[]>()
      for (const l of devolucoesDoMes) {
        if (!l.cartao_id) continue
        const k = `cartao:${l.cartao_id}`
        const lista = devolucoesPorCartao.get(k) || []
        lista.push(l)
        devolucoesPorCartao.set(k, lista)
      }
      const mapa = new Map<string, Lancamento[]>()
      for (const l of despesasDoMes) {
        const fonteId = chaveFonte(l)
        const lista = mapa.get(fonteId) || []
        lista.push(l)
        mapa.set(fonteId, lista)
      }
      const out: GrupoFonte[] = []
      for (const [fonteId, ls] of mapa) {
        const creditos = fonteId.startsWith('cartao:') ? devolucoesPorCartao.get(fonteId) || [] : []
        const ordenados = [...ls, ...creditos].sort((a, b) => b.data.localeCompare(a.data))
        const bruto = ls.reduce((s, l) => s + l.valor, 0)
        const abatido = creditos.reduce((s, l) => s + l.valor, 0)
        out.push({
          id: fonteId,
          nome: nomeFonte(fonteId, contas, cartoes),
          quantidade: ordenados.length,
          total: bruto - abatido,
          total_bruto: bruto,
          total_devolucoes: abatido,
          lancamentos: ordenados.map((l) => paraLancamentoGrid(l, contas, cartoes, categorias)),
        })
      }
      return out.sort((a, b) => b.total - a.total)
    }
    return {
      renda: montar(renda),
      devolucoes: montar(devolucoesDoMes),
      despesas: despesasPorFonte(),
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
        const fonteId = chaveFonte(l)
        const lista = mapa.get(fonteId) || []
        lista.push(l)
        mapa.set(fonteId, lista)
      }
      const fontes: FonteAnual[] = []
      for (const [fonteId, ls] of mapa) {
        const meses = Array.from({ length: 12 }, () => 0)
        for (const l of ls) meses[indiceMes(l.data)] += l.valor
        const ordenados = [...ls].sort((a, b) => b.data.localeCompare(a.data))
        fontes.push({
          id: fonteId,
          nome: nomeFonte(fonteId, contas, cartoes),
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
    const saldoMes = rendaMes.map((r, i) => r - despesasMes[i] + devolucoesMes[i])
    /* CAIXA ACUMULADO (ordem do dono, 14/12/2026: "o valor positivo precisa
       refletir no mês seguinte, seja positivo ou negativo, e tem que estar
       explícito que se trata do valor de caixa").
       Regra: caixa do mês = caixa do mês anterior + resultado do mês. O sinal
       carrega — um mês negativo derruba o acumulado e ele continua de lá para
       o mês seguinte.
       Caixa no início do ano = saldos iniciais das contas + resultado de TUDO
       que veio antes do ano escolhido. Assim o acumulado não recomeça do zero
       quando a tela troca de ano. */
    const caixaInicial =
      Math.round(
        (contas.reduce((s, c) => s + (c.saldo_inicial || 0), 0) +
          lancamentos
            .filter((l) => l.data.slice(0, 4) < ano)
            .reduce(
              (s, l) =>
                s + (l.tipo === 'despesa' ? -l.valor : ehCreditoDeFatura(l) ? l.valor : l.valor),
              0,
            )) *
          100,
      ) / 100
    const caixaMes: number[] = []
    let acumulado = caixaInicial
    for (let i = 0; i < 12; i++) {
      acumulado = Math.round((acumulado + saldoMes[i]) * 100) / 100
      caixaMes.push(acumulado)
    }
    return {
      renda,
      devolucoes,
      despesas,
      /* Resultado LÍQUIDO do ano: renda − despesas + devoluções (12/12/2026). */
      saldo: renda - despesas + devolucoes,
      rendaMes,
      devolucoesMes,
      despesasMes,
      saldoMes,
      caixaMes,
      caixaInicial,
      fontesRenda: montar(rendaAno),
      fontesDevolucoes: montar(devolucoesAno),
      fontesDespesas: montar(despesasAno),
    }
  }, [doAno, contas, cartoes, categorias, lancamentos, ano])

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
    /* Resultado LÍQUIDO (renda − despesas + devoluções), ordem de 12/12/2026. */
    saldo: resultadoMes,
    resultadoMes,
    resultadoPago,
    resultadoPrevisto,
    criterio,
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
