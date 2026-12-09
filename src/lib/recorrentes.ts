/* Dados e CRUD dos modelos de lançamentos recorrentes (coleção recorrentes).
   A GERAÇÃO dos lançamentos é feita pelo cron do backend — o frontend só
   gerencia os modelos.

   JANELA DE MESES (pedido do dono, 09/12/2026): o modelo tem `mes_inicio` e
   `mes_fim` ('AAAA-MM'; fim vazio = nunca termina), inclusive nos dois.
   `data_inicial` guarda o DIA do lançamento. A próxima geração é a primeira
   data da janela que ainda não passou.

   DEFEITO CORRIGIDO AQUI (09/12/2026): `criarRecorrente` não enviava
   `proxima_geracao`, e o cron filtra `proxima_geracao <= hoje` — campo vazio
   nunca casa, então as recorrências criadas pela tela nunca geraram nada.
   `proxima_geracao` agora sai calculada no create e é recalculada no update
   quando data_inicial, frequência ou a janela mudam. O hook da coleção
   (pocketbase/hooks/recorrentes_colecao.pb.js) aplica a MESMA regra no
   servidor, para a tela não ser a única guardiã. */
import { useCallback, useEffect, useState } from 'react'
import pb from '@/lib/pocketbase/client'
import { criar, atualizar, remover, listar, type ColecaoDado } from '@/lib/dados'
import { dePocketDate, paraPocketDate } from '@/lib/format'
import { useRealtime } from '@/hooks/use-realtime'

export type Recorrente = {
  id: string
  descricao: string
  valor: number
  tipo: 'receita' | 'despesa'
  frequencia: 'semanal' | 'mensal' | 'anual'
  data_inicial: string // 'YYYY-MM-DD' — o DIA do lançamento
  mes_inicio: string // 'YYYY-MM' — primeiro mês em que gera
  mes_fim: string // 'YYYY-MM' — último mês; '' = nunca
  proxima_geracao: string // 'YYYY-MM-DD' ('' quando a janela terminou)
  ativo: boolean
  categoria_id: string
  conta_id: string
  cartao_id: string
  expand?: {
    categoria_id?: { nome: string; icone: string }
    conta_id?: { nome: string }
  }
}

export type DadosRecorrente = {
  descricao: string
  valor: number
  tipo: 'receita' | 'despesa'
  frequencia: 'semanal' | 'mensal' | 'anual'
  data_inicial: string
  mes_inicio: string
  mes_fim: string
  ativo: boolean
  conta_id?: string
  categoria_id?: string
}

/** 'YYYY-MM-DD' de um valor de data do PocketBase (string ISO ou Date). */
function soData(v: unknown): string {
  return dePocketDate(v)
}

/** 'AAAA-MM' de uma data 'AAAA-MM-DD…' ('' quando vazia). */
export function mesDaData(iso: string): string {
  return iso ? iso.slice(0, 7) : ''
}

/** 'AAAA-MM-DD' a partir de ano/mês/dia, com o dia limitado ao último do mês. */
function dataNoMes(ano: number, mes: number, dia: number): string {
  const ultimoDia = new Date(Date.UTC(ano, mes, 0)).getUTCDate()
  const d = Math.min(dia, ultimoDia)
  return `${ano}-${String(mes).padStart(2, '0')}-${String(d).padStart(2, '0')}`
}

/** Avança uma data conforme a frequência (semanal +7d, mensal +1 mês, anual +1 ano). */
export function avancarData(iso: string, frequencia: Recorrente['frequencia']): string {
  const [ano, mes, dia] = iso.slice(0, 10).split('-').map(Number)
  if (frequencia === 'semanal') {
    const d = new Date(Date.UTC(ano, mes - 1, dia))
    d.setUTCDate(d.getUTCDate() + 7)
    return d.toISOString().slice(0, 10)
  }
  if (frequencia === 'anual') return dataNoMes(ano + 1, mes, dia)
  const proxMes = mes === 12 ? 1 : mes + 1
  return dataNoMes(mes === 12 ? ano + 1 : ano, proxMes, dia)
}

/**
 * Primeira geração que ainda NÃO foi feita, dentro da janela [mesInicio, mesFim]
 * — inclusive nos dois; mesFim '' = sem limite. '' quando a janela terminou.
 *
 * É a MESMA regra de pocketbase/hooks/recorrentes_regras.js: nunca antes de
 * data_inicial, pula o que já foi gerado (`ultimo`) e para no fim da janela.
 */
export function proximaGeracao(
  dataInicial: string,
  mesInicio: string,
  mesFim: string,
  ultimo = '',
  frequencia: Recorrente['frequencia'] = 'mensal',
): string {
  if (!dataInicial) return ''
  const inicio = mesInicio || mesDaData(dataInicial)
  let atual = dataInicial.slice(0, 10)
  let passos = 0
  while (mesDaData(atual) < inicio) {
    if (++passos > 4000) return ''
    atual = avancarData(atual, frequencia)
  }
  while (ultimo !== '' && atual <= ultimo.slice(0, 10)) {
    if (++passos > 4000) return ''
    atual = avancarData(atual, frequencia)
  }
  if (mesFim && mesDaData(atual) > mesFim) return ''
  return atual
}

/** Janela válida: meses AAAA-MM (vazios permitidos) e fim nunca antes do início. */
export function janelaValida(mesInicio: string, mesFim: string): boolean {
  const formato = /^\d{4}-(0[1-9]|1[0-2])$/
  if (mesInicio && !formato.test(mesInicio)) return false
  if (mesFim && !formato.test(mesFim)) return false
  if (mesInicio && mesFim && mesFim < mesInicio) return false
  return true
}

/** Lista os modelos do usuário logado, ordenados pela próxima geração. */
export async function listarRecorrentes(): Promise<Recorrente[]> {
  const colecao = 'recorrentes' as ColecaoDado
  const lista = await listar<Recorrente>(colecao, {
    sort: 'proxima_geracao,created',
    expand: 'categoria_id,conta_id',
  })
  for (const r of lista) {
    r.data_inicial = soData(r.data_inicial)
    r.proxima_geracao = soData(r.proxima_geracao)
    r.mes_inicio = r.mes_inicio || mesDaData(r.data_inicial)
    r.mes_fim = r.mes_fim || ''
  }
  return lista
}

export function criarRecorrente(d: DadosRecorrente) {
  const mesInicio = d.mes_inicio || mesDaData(d.data_inicial)
  const mesFim = d.mes_fim || ''
  return criar<Recorrente>('recorrentes' as ColecaoDado, {
    ...d,
    data_inicial: paraPocketDate(d.data_inicial),
    mes_inicio: mesInicio,
    mes_fim: mesFim,
    // O que faltava: sem este campo o cron nunca alcançava o modelo.
    proxima_geracao: paraPocketDate(
      proximaGeracao(d.data_inicial, mesInicio, mesFim, '', d.frequencia),
    ),
    categoria_id: d.categoria_id || '',
    conta_id: d.conta_id || '',
    cartao_id: '',
  })
}

/**
 * Atualiza o modelo. Quando `data_inicial`, `frequencia`, `mes_inicio` ou
 * `mes_fim` vêm no corpo, `proxima_geracao` é recalculada aqui — e o hook da
 * coleção recalcula de novo no servidor com o último lançamento gerado.
 * `ultimoGerado` (opcional) é a data do último lançamento já criado, quando a
 * tela a conhece; sem ele o cálculo parte do início da janela.
 */
export function atualizarRecorrente(id: string, d: Partial<DadosRecorrente>, ultimoGerado = '') {
  const corpo: Record<string, unknown> = { ...d }
  if (d.data_inicial) corpo.data_inicial = paraPocketDate(d.data_inicial)
  if (d.mes_fim !== undefined) corpo.mes_fim = d.mes_fim || ''
  if (d.categoria_id !== undefined) corpo.categoria_id = d.categoria_id || ''
  if (d.conta_id !== undefined) corpo.conta_id = d.conta_id || ''

  const mudouRegra =
    d.data_inicial !== undefined ||
    d.frequencia !== undefined ||
    d.mes_inicio !== undefined ||
    d.mes_fim !== undefined
  if (mudouRegra && d.data_inicial && d.frequencia) {
    corpo.proxima_geracao = paraPocketDate(
      proximaGeracao(
        d.data_inicial,
        d.mes_inicio || '',
        d.mes_fim || '',
        ultimoGerado,
        d.frequencia,
      ),
    )
  }
  return atualizar<Recorrente>('recorrentes' as ColecaoDado, id, corpo)
}

export function removerRecorrente(id: string) {
  return remover('recorrentes' as ColecaoDado, id)
}

/** Estados da carga inicial da lista. */
export type EstadoRecorrentes = 'carregando' | 'pronto' | 'erro'

/**
 * Mantém a lista de modelos recorrentes do usuário: carga inicial,
 * atualização em tempo real e reordenação por próxima geração.
 */
export function useRecorrentes() {
  const [recorrentes, setRecorrentes] = useState<Recorrente[]>([])
  const [estado, setEstado] = useState<EstadoRecorrentes>('carregando')

  const recarregar = useCallback(async () => {
    setEstado('carregando')
    try {
      const lista = await listarRecorrentes()
      setRecorrentes(lista)
      setEstado('pronto')
    } catch {
      setEstado('erro')
    }
  }, [])

  useEffect(() => {
    if (!pb.authStore.isValid) return
    void recarregar()
  }, [recarregar])

  useRealtime('recorrentes', () => {
    void recarregar()
  })

  return { recorrentes, estado, recarregar }
}
