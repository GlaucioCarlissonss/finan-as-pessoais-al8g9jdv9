/* Parser e validador de importação de lançamentos (.xlsx).
 *
 * Lê o arquivo enviado, valida LINHA A LINHA (data, tipo, descrição, valor,
 * conta/cartão existente, parcela no formato) e devolve o resultado por linha —
 * gravar fica com DialogoImportacao.tsx, que chama `criar` por linha válida.
 *
 * Correspondência de conta/cartão é POR NOME (ignora caixa e acento).
 * Categoria inexistente NÃO é erro: devolve o nome novo e a tela cria.
 *
 * Datas aceitas: 'AAAA-MM-DD', 'DD/MM/AAAA' e o número de série do Excel
 * (célula nativa de data). Valores aceitos: '1.234,56', '1234.56', 'R$ 1.234,56'.
 */
import * as XLSX from 'xlsx-js-style'
import type { Cartao, Categoria, Conta } from '@/lib/dados'
import { nomeDoCartao } from '@/lib/fatura'

export type LinhaImportada = {
  /** Número da linha NA PLANILHA (2 = primeira de dados; 1 é o cabeçalho). */
  numero: number
  data: string // 'YYYY-MM-DD'
  tipo: 'receita' | 'despesa'
  descricao: string
  valor: number
  conta_nome: string
  categoria_nome: string
  cartao_nome: string
  pago: boolean
  parcela_num?: number
  parcela_total?: number
  valor_total_compra?: number
  anexo_url?: string
}

export type ResultadoLinha = {
  numero: number
  ok: boolean
  /** Presente quando ok === false (motivo em PT-BR). */
  motivo?: string
  /** Presente quando ok === true (linha pronta para gravar). */
  dados?: LinhaImportada
}

const TIPOS: Record<string, 'receita' | 'despesa'> = {
  receita: 'receita',
  receitas: 'receita',
  despesa: 'despesa',
  despesas: 'despesa',
}

/** Valores aceitos em "Pago": Sim/Não, S/N, true/false, 1/0. Fora disso, Não. */
function booleanoDe(v: unknown): boolean {
  const s = String(v ?? '')
    .trim()
    .toLowerCase()
    .slice(0, 2)
  return s === 'si' || s === 'sí' || s === 'tr' || s === '1' || s === 's'
}

/** Número de série do Excel → 'YYYY-MM-DD' ('' quando inválido). */
function serieExcelParaIso(n: number): string {
  const d = new Date(Math.round((n - 25569) * 86400 * 1000))
  if (Number.isNaN(d.getTime())) return ''
  const y = d.getUTCFullYear()
  if (y < 1900 || y > 2200) return ''
  return d.toISOString().slice(0, 10)
}

/**
 * Datas aceitas: 'AAAA-MM-DD', 'DD/MM/AAAA' (e AAAA/MM/DD) e o número de série
 * do Excel. Retorna '' quando não reconhece; `dataValida` confere o calendário.
 */
export function dataDe(v: unknown): string {
  if (v == null || v === '') return ''
  if (typeof v === 'number') return serieExcelParaIso(v)
  const s = String(v).trim()
  const iso = /^(\d{4})[-/](\d{1,2})[-/](\d{1,2})/.exec(s)
  if (iso) {
    const [, y, m, d] = iso
    return `${y}-${m.padStart(2, '0')}-${d.padStart(2, '0')}`
  }
  const br = /^(\d{1,2})[-/](\d{1,2})[-/](\d{2,4})/.exec(s)
  if (br) {
    const [, d, m, y] = br
    const ano = Number(y) < 100 ? 2000 + Number(y) : Number(y)
    return `${ano}-${m.padStart(2, '0')}-${d.padStart(2, '0')}`
  }
  return ''
}

function dataValida(iso: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(iso)) return false
  const [y, m, d] = iso.split('-').map(Number)
  if (m < 1 || m > 12) return false
  const dt = new Date(y, m - 1, d)
  return dt.getFullYear() === y && dt.getMonth() === m - 1 && dt.getDate() === d
}

/** Aceita '1.234,56', '1234.56', 'R$ 1.234,56' e números puros. */
export function numeroDe(v: unknown): number {
  if (typeof v === 'number') return v
  const s = String(v ?? '')
    .replace(/[R$\s]/gi, '')
    .trim()
  if (!s) return NaN
  const temVirgula = s.includes(',')
  const temPonto = s.includes('.')
  let padrao = s
  if (temVirgula && temPonto) padrao = s.replace(/\./g, '').replace(',', '.')
  else if (temVirgula) padrao = s.replace(',', '.')
  return Number(padrao)
}

export function normalizarNome(s: string): string {
  return s
    .trim()
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
}

/**
 * Lê e valida a planilha enviada. NÃO grava nada.
 *
 * `contas`/`cartoes`/`categorias` são as listas do usuário. Categoria
 * inexistente não vira erro: vai no resultado como `categoria_nome` e a tela
 * cria. Uma linha totalmente vazia é ignorada em silêncio.
 */
export function validarPlanilha(
  arquivo: ArrayBuffer,
  contas: Conta[],
  cartoes: Cartao[],
): ResultadoLinha[] {
  let wb: XLSX.WorkBook
  try {
    wb = XLSX.read(arquivo, { type: 'array' })
  } catch {
    return [{ numero: 1, ok: false, motivo: 'Não consegui ler o arquivo (será que é um .xlsx?)' }]
  }
  const nome = wb.SheetNames[0]
  if (!nome) return [{ numero: 1, ok: false, motivo: 'A planilha não tem abas.' }]
  const matriz = XLSX.utils.sheet_to_json<unknown[]>(wb.Sheets[nome], { header: 1, defval: '' })
  if (matriz.length < 2)
    return [{ numero: 2, ok: false, motivo: 'A planilha está vazia: só tem o cabeçalho.' }]

  /* Cabeçalho: acha a coluna de cada campo pelos NOMES (aceita variação). */
  const cabecalho = (matriz[0] || []).map((c) => normalizarNome(String(c ?? '')))
  const indiceDe = (...nomes: string[]): number => {
    for (const n of nomes) {
      const i = cabecalho.indexOf(normalizarNome(n))
      if (i >= 0) return i
    }
    return -1
  }
  const ix = {
    data: indiceDe('data', 'data do consumo', 'data da compra', 'dia da compra'),
    tipo: indiceDe('tipo'),
    descricao: indiceDe('descrição', 'descricao', 'histórico', 'historico'),
    valor: indiceDe('valor', 'valor (r$)', 'valor da parcela'),
    conta: indiceDe('conta', 'conta ou cartão', 'conta ou cartao', 'forma de pagamento'),
    categoria: indiceDe('categoria'),
    cartao: indiceDe('cartão', 'cartao'),
    pago: indiceDe('pago', 'efetivado'),
    parcela: indiceDe('parcela'),
    total: indiceDe('valor total da compra', 'valor total', 'total'),
    anexo: indiceDe('anexo (url)', 'anexo', 'anexo_url', 'anexo url'),
  }
  if (ix.data < 0 || ix.tipo < 0 || ix.descricao < 0 || ix.valor < 0 || ix.conta < 0) {
    return [
      {
        numero: 1,
        ok: false,
        motivo:
          'Cabeçalho incompleto: preciso das colunas Data, Tipo, Descrição, Valor e Conta. Baixe o modelo.',
      },
    ]
  }

  const contaPorNome = (n: string) =>
    contas.find((c) => normalizarNome(c.nome) === normalizarNome(n))
  const cartaoPorNome = (n: string) =>
    cartoes.find((c) => normalizarNome(nomeDoCartao(c)) === normalizarNome(n))

  const resultados: ResultadoLinha[] = []

  for (let i = 1; i < matriz.length; i += 1) {
    const cel = matriz[i] || []
    const numero = i + 1 // 1-based; o cabeçalho é a linha 1

    /* Linha totalmente vazia: ignora em silêncio. */
    if (cel.every((c) => c === '' || c == null)) continue

    const celula = (campo: keyof typeof ix) => (ix[campo] >= 0 ? cel[ix[campo]] : '')
    const bruto = {
      data: celula('data'),
      tipo: celula('tipo'),
      descricao: celula('descricao'),
      valor: celula('valor'),
      conta: celula('conta'),
      categoria: celula('categoria'),
      cartao: celula('cartao'),
      pago: celula('pago'),
      parcela: celula('parcela'),
      total: celula('total'),
      anexo: celula('anexo'),
    }

    const falhas: string[] = []

    const tipoTexto = String(bruto.tipo ?? '')
      .trim()
      .toLowerCase()
    const tipo = TIPOS[tipoTexto]
    if (!tipo) falhas.push('Tipo inválido (use "Receita" ou "Despesa")')

    const iso = dataDe(bruto.data)
    if (!iso) falhas.push('Data inválida (use DD/MM/AAAA ou AAAA-MM-DD)')
    else if (!dataValida(iso)) falhas.push('Data não existe no calendário')

    const descricao = String(bruto.descricao ?? '').trim()
    if (!descricao) falhas.push('Descrição obrigatória')

    const valor = numeroDe(bruto.valor)
    if (!Number.isFinite(valor) || valor <= 0)
      falhas.push('Valor deve ser um número maior que zero')

    const contaNome = String(bruto.conta ?? '').trim()
    const cartaoNome = String(bruto.cartao ?? '').trim()
    const conta = contaNome ? contaPorNome(contaNome) : undefined
    const cartao = cartaoNome ? cartaoPorNome(cartaoNome) : undefined
    if (!conta && !cartao) {
      falhas.push(
        contaNome
          ? `Conta ou cartão "${contaNome}" não existe no app`
          : 'Conta é obrigatória (preencha com o nome de uma conta ou cartão)',
      )
    }

    let parcela_num: number | undefined
    let parcela_total: number | undefined
    const textoParcelaBruto = String(bruto.parcela ?? '').trim()
    if (textoParcelaBruto) {
      const m = /^(\d+)\s*(?:de|\/)\s*(\d+)$/i.exec(textoParcelaBruto)
      if (m) {
        const n = Number(m[1])
        const t = Number(m[2])
        if (n >= 1 && t >= 1 && n <= t) {
          parcela_num = n
          parcela_total = t
        } else {
          falhas.push(`Parcela "${textoParcelaBruto}" inválida (esperado "N de M", com N ≤ M)`)
        }
      } else {
        falhas.push(`Parcela "${textoParcelaBruto}" não está no formato "N de M"`)
      }
    }

    let valor_total_compra: number | undefined
    if (String(bruto.total ?? '').trim() !== '') {
      const t = numeroDe(bruto.total)
      if (!Number.isFinite(t) || t <= 0)
        falhas.push('Valor total da compra deve ser um número maior que zero')
      else valor_total_compra = t
    }

    if (falhas.length > 0) {
      resultados.push({ numero, ok: false, motivo: falhas.join(' · ') })
      continue
    }

    resultados.push({
      numero,
      ok: true,
      dados: {
        numero,
        data: iso,
        tipo: tipo!,
        descricao,
        valor: Math.round(valor! * 100) / 100,
        conta_nome: contaNome,
        categoria_nome: String(bruto.categoria ?? '').trim(),
        cartao_nome: cartaoNome,
        pago: booleanoDe(bruto.pago),
        parcela_num,
        parcela_total,
        valor_total_compra,
        anexo_url: String(bruto.anexo ?? '').trim() || undefined,
      },
    })
  }

  return resultados
}

/**
 * Para cada linha válida, diz onde a categoria cai: id quando já existe (mesmo
 * tipo e mesmo nome, sem acento/caixa) ou o nome novo, que a tela cria.
 */
export function conferirCategorias(
  linhas: LinhaImportada[],
  categorias: Categoria[],
): Map<number, { id?: string; novoNome?: string }> {
  const mapa = new Map<number, { id?: string; novoNome?: string }>()
  for (const l of linhas) {
    const nome = l.categoria_nome
    if (!nome) {
      mapa.set(l.numero, {})
      continue
    }
    const existente = categorias.find(
      (c) => c.tipo === l.tipo && normalizarNome(c.nome) === normalizarNome(nome),
    )
    if (existente) mapa.set(l.numero, { id: existente.id })
    else mapa.set(l.numero, { novoNome: nome })
  }
  return mapa
}
