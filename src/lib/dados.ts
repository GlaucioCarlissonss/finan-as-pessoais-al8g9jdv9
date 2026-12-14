/* Tipos e acesso a dados do app novo (coleções por usuário). */
import pb from '@/lib/pocketbase/client'
import { paraPocketDate, dePocketDate } from '@/lib/format'
import { registrarMarcacao, type OrigemLog, type AlvoLog } from '@/lib/logs'

export type Usuario = { id: string; email: string; name?: string }

export type Conta = {
  id: string
  nome: string
  tipo: 'corrente' | 'poupanca' | 'carteira' | 'outros'
  cor: string
  icone: string
  saldo_inicial: number
  excluir_dos_totais: boolean
}

export type Categoria = {
  id: string
  nome: string
  tipo: 'receita' | 'despesa'
  cor: string
  icone: string
  ordem: number
  padrao: boolean
  pai_id?: string
}

export type Cartao = {
  id: string
  nome: string
  titular?: string
  final?: string
  limite_total: number
  dia_fechamento: number
  dia_vencimento: number
  cor: string
  icone: string
}

export type Lancamento = {
  id: string
  data: string // 'YYYY-MM-DD'
  data_consumo?: string // 'YYYY-MM-DD' — dia real da compra (cartão)
  descricao: string
  valor: number
  tipo: 'receita' | 'despesa'
  categoria_id: string
  conta_id: string
  cartao_id: string
  pago: boolean
  tags: string
  observacao: string
  anexo?: string // nome do arquivo (upload pelo app)
  anexo_url?: string // URL externa (ex.: N8N)
  parcela_num?: number
  parcela_total?: number
  parcela_texto?: string // "3 de 10"
  valor_total_compra?: number
  /** Id da compra parcelada a que esta parcela pertence ('' = sem grupo). */
  grupo_parcela?: string
  /** Modelo recorrente que gerou este lançamento ('' = manual). */
  recorrente_id?: string
  /** De onde o lançamento veio: 'whatsapp', 'importacao' etc. ('' = tela). */
  fonte?: string
  expand?: {
    categoria_id?: Categoria
    conta_id?: Conta
    cartao_id?: Cartao
  }
}

export type Orcamento = {
  id: string
  categoria_id: string
  valor_limite: number
  mes: string // '' = recorrente
  expand?: { categoria_id?: Categoria }
}

export type Objetivo = {
  id: string
  nome: string
  emoji: string
  valor_alvo: number
  valor_guardado: number
  prazo: string
  cor: string
}

const DADOS = [
  'contas',
  'categorias_user',
  'cartoes_fatura',
  'lancamentos_user',
  'orcamentos',
  'objetivos',
] as const
export type ColecaoDado = (typeof DADOS)[number]

function dono(): string {
  const u = pb.authStore.model as { id?: string } | null
  if (!u?.id) throw new Error('Usuário não autenticado')
  return u.id
}

export async function listar<T>(
  colecao: ColecaoDado,
  opcoes: { sort?: string; filter?: string; expand?: string } = {},
): Promise<T[]> {
  const filtro = [`user_id = "${dono()}"`, opcoes.filter].filter(Boolean).join(' && ')
  return (await pb.collection(colecao).getFullList({
    filter: filtro,
    sort: opcoes.sort || '-created',
    expand: opcoes.expand,
  })) as unknown as T[]
}

export async function criar<T>(colecao: ColecaoDado, dados: Record<string, unknown>): Promise<T> {
  return (await pb.collection(colecao).create({ ...dados, user_id: dono() })) as unknown as T
}

export async function atualizar<T>(
  colecao: ColecaoDado,
  id: string,
  dados: Record<string, unknown>,
): Promise<T> {
  return (await pb.collection(colecao).update(id, dados)) as unknown as T
}

export async function remover(colecao: ColecaoDado, id: string): Promise<void> {
  await pb.collection(colecao).delete(id)
}

// ---- Lançamentos (com data no formato do PocketBase) ----

export type DadosLancamento = {
  data: string
  data_consumo?: string
  descricao: string
  valor: number
  tipo: 'receita' | 'despesa'
  categoria_id?: string
  conta_id?: string
  cartao_id?: string
  pago: boolean
  tags?: string
  observacao?: string
  parcela_num?: number
  parcela_total?: number
  parcela_texto?: string
  valor_total_compra?: number
  grupo_parcela?: string
  fonte?: string // 'whatsapp', 'importacao' etc. ('' / undefined = tela)
  anexo?: File | null // File = enviar arquivo; null = remover; undefined = não mexer
  anexo_url?: string // '' = remover a URL externa; undefined = não mexer
}

/** Monta o corpo da requisição, virando FormData quando há arquivo novo. */
function corpoLancamento(d: DadosLancamento) {
  const base: Record<string, unknown> = {
    ...d,
    data: paraPocketDate(d.data),
    categoria_id: d.categoria_id || '',
    conta_id: d.conta_id || '',
    cartao_id: d.cartao_id || '',
  }
  if (d.data_consumo !== undefined) {
    base.data_consumo = d.data_consumo ? paraPocketDate(d.data_consumo) : ''
  }
  delete base.anexo
  delete base.anexo_url

  if (d.anexo instanceof File) {
    const fd = new FormData()
    for (const [k, v] of Object.entries(base)) {
      if (v !== undefined && v !== null) fd.append(k, String(v))
    }
    fd.append('anexo', d.anexo)
    if (d.anexo_url !== undefined) fd.append('anexo_url', d.anexo_url)
    return fd
  }

  if (d.anexo === null) {
    // remover o arquivo atual (PocketBase limpa campo file com null)
    return { ...base, anexo: null }
  }
  if (d.anexo_url !== undefined) {
    return { ...base, anexo_url: d.anexo_url }
  }
  return base
}

export async function criarLancamento(d: DadosLancamento) {
  return criar<Lancamento>('lancamentos_user', corpoLancamento(d) as Record<string, unknown>)
}

export async function atualizarLancamento(id: string, d: DadosLancamento) {
  return atualizar<Lancamento>(
    'lancamentos_user',
    id,
    corpoLancamento(d) as Record<string, unknown>,
  )
}

/**
 * Atualiza VÁRIAS parcelas de uma vez (alcance da edição de parcelado).
 *
 * Vai pelo PocketBase em série, não em paralelo: escritas concorrentes na mesma
 * coleção disputam o banco e a segunda pode cair com "database is locked", e
 * aqui a ordem importa (a mensagem de retorno diz quantas entraram).
 * Devolve quantas foram gravadas e as falhas, para a tela não dizer "salvo"
 * quando metade não entrou.
 */
export async function atualizarParcelas(
  ids: string[],
  dados: Partial<DadosLancamento>,
): Promise<{ gravadas: number; falhas: string[] }> {
  /* Corpo PARCIAL de verdade: só os campos recebidos. Passar pelo
     `corpoLancamento` aqui zeraria conta_id/cartao_id/categoria_id não enviados
     (ele preenche '' nos vazios, o que serve ao create e destrói no update de
     um campo só). */
  const parcial: Record<string, unknown> = {}
  for (const [k, v] of Object.entries(dados)) {
    if (k === 'anexo' || k === 'anexo_url') continue
    if (v === undefined) continue
    if (k === 'data') {
      parcial.data = paraPocketDate(String(v))
      continue
    }
    parcial[k] = v
  }
  let gravadas = 0
  const falhas: string[] = []
  for (const id of ids) {
    try {
      await pb.collection('lancamentos_user').update(id, parcial)
      gravadas += 1
    } catch (err) {
      falhas.push(String((err as Error)?.message || err).slice(0, 120))
    }
  }
  return { gravadas, falhas }
}

/**
 * MARCA OU DESMARCA pago/recebido e GRAVA A TRILHA (ordem do dono, 14/12/2026:
 * "ativar e desativar o recebimento e grava a data e hora na tela de logs!
 * Registrando o usuário e o lançamento com a ação que foi feita").
 *
 * Um caminho ÚNICO para as três telas (Início, Dashboard Financeiro e
 * Lançamentos) e para a edição: assim a trilha não depende de qual tela a pessoa
 * usou, e nenhuma delas pode gravar sem registrar.
 *
 * Devolve o que aconteceu em cada parte — a tela precisa poder dizer "marquei 3,
 * a trilha falhou" em vez de mentir "tudo certo".
 */
export async function marcarPago(
  alvos: AlvoLog[],
  pago: boolean,
  origem: OrigemLog,
): Promise<{ gravadas: number; falhas: string[]; logGravado: number; logFalhas: string[] }> {
  if (alvos.length === 0) {
    return { gravadas: 0, falhas: [], logGravado: 0, logFalhas: [] }
  }
  const r = await atualizarParcelas(
    alvos.map((a) => a.id),
    { pago },
  )
  /* A trilha registra só o que de fato mudou. A atualização vai em série, então
     os `gravadas` primeiros entraram; se nada falhou, entraram todos. */
  const efetivados = r.falhas.length === 0 ? alvos : alvos.slice(0, r.gravadas)
  const log = await registrarMarcacao(efetivados, pago, origem)
  return {
    gravadas: r.gravadas,
    falhas: r.falhas,
    logGravado: log.gravadas,
    logFalhas: log.falhas,
  }
}

/** URL para abrir o anexo de um lançamento ('' quando não tem). */
export function urlAnexo(l: Pick<Lancamento, 'anexo' | 'anexo_url' | 'id'>): string {
  if (l.anexo_url) return l.anexo_url
  if (l.anexo) {
    return pb.files.getURL(l as unknown as Record<string, unknown>, l.anexo)
  }
  return ''
}

export async function listarLancamentos(): Promise<Lancamento[]> {
  const lista = await listar<Lancamento>('lancamentos_user', {
    sort: '-data,created',
    expand: 'categoria_id,conta_id,cartao_id',
  })
  for (const l of lista) {
    l.data = dePocketDate(l.data)
    if (l.data_consumo) l.data_consumo = dePocketDate(l.data_consumo)
  }
  return lista
}

// ---- Categorias padrão (primeiro uso) ----

type CatPadrao = { nome: string; tipo: 'receita' | 'despesa'; cor: string; icone: string }

export const CATEGORIAS_PADRAO: CatPadrao[] = [
  { nome: 'Moradia', tipo: 'despesa', cor: '#3b82f6', icone: '🏠' },
  { nome: 'Alimentação', tipo: 'despesa', cor: '#ef4444', icone: '🍽️' },
  { nome: 'Transporte', tipo: 'despesa', cor: '#f59e0b', icone: '🚗' },
  { nome: 'Lazer', tipo: 'despesa', cor: '#8b5cf6', icone: '🎬' },
  { nome: 'Saúde', tipo: 'despesa', cor: '#10b981', icone: '💊' },
  { nome: 'Educação', tipo: 'despesa', cor: '#6366f1', icone: '📚' },
  { nome: 'Assinaturas e Serviços', tipo: 'despesa', cor: '#ec4899', icone: '📱' },
  { nome: 'Compras', tipo: 'despesa', cor: '#f97316', icone: '🛍️' },
  { nome: 'Outros', tipo: 'despesa', cor: '#64748b', icone: '📦' },
  { nome: 'Salário', tipo: 'receita', cor: '#22c55e', icone: '💼' },
  { nome: 'Investimentos', tipo: 'receita', cor: '#14b8a6', icone: '📈' },
  { nome: 'Outras receitas', tipo: 'receita', cor: '#84cc16', icone: '💵' },
]

export async function garantirCategoriasPadrao(): Promise<Categoria[]> {
  const atuais = await listar<Categoria>('categorias_user', { sort: 'ordem,nome' })
  if (atuais.length > 0) return atuais
  let i = 0
  for (const c of CATEGORIAS_PADRAO) {
    try {
      await criar<Categoria>('categorias_user', { ...c, ordem: i++, padrao: true })
    } catch (_) {
      /* já existe */
    }
  }
  return listar<Categoria>('categorias_user', { sort: 'ordem,nome' })
}
