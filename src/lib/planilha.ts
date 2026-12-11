/* Exportação de lançamentos para planilha (.xlsx) com cabeçalho estilizado.
 *
 * Pedido do dono (11/12/2026), literal: "Preciso que crie uma opção de exportar
 * os dados lançados e também de importar com base em um modelo completo,
 * apontando os campos obrigatórios nas colunas destacando em vermelho!"
 *
 * OBRIGATÓRIOS (cabeçalho com FUNDO VERMELHO e fonte branca no modelo):
 *   Data, Tipo, Descrição, Valor e Conta — Categoria é opcional.
 *
 * Duas planilhas saem daqui:
 *   1. `planilhaExportacao` — TODOS os lançamentos do dono, mesmas colunas do
 *      modelo, para reimportar ou levar para outro lugar;
 *   2. `planilhaModelo` — cabeçalho + UMA linha de exemplo, obrigatórios em
 *      vermelho.
 *
 * Biblioteca: xlsx-js-style (SheetJS + estilos). Sem ela não há como pintar a
 * célula do cabeçalho de vermelho — .xlsx é um zip de XML.
 */
import * as XLSX from 'xlsx-js-style'
import type { Cartao, Categoria, Conta, Lancamento } from '@/lib/dados'
import { diaDoConsumo, textoParcela, valorTotalCompra } from '@/lib/competencia'
import { nomeDoCartao } from '@/lib/fatura'

/* ------------------------------------------------------------------ */
/* Colunas (também usadas pelo validador de importação)                */
/* ------------------------------------------------------------------ */

export type ColunaPlanilha =
  | 'Data'
  | 'Tipo'
  | 'Descrição'
  | 'Valor'
  | 'Conta'
  | 'Categoria'
  | 'Cartão'
  | 'Pago'
  | 'Parcela'
  | 'Valor total da compra'
  | 'Anexo (URL)'

export const OBRIGATORIAS: ColunaPlanilha[] = ['Data', 'Tipo', 'Descrição', 'Valor', 'Conta']

const COLUNAS: ColunaPlanilha[] = [
  'Data',
  'Tipo',
  'Descrição',
  'Valor',
  'Conta',
  'Categoria',
  'Cartão',
  'Pago',
  'Parcela',
  'Valor total da compra',
  'Anexo (URL)',
]

/** Larguras de coluna (em caracteres) para o arquivo abrir legível. */
const LARGURAS: Record<ColunaPlanilha, number> = {
  Data: 12,
  Tipo: 9,
  Descrição: 34,
  Valor: 12,
  Conta: 18,
  Categoria: 18,
  Cartão: 18,
  Pago: 7,
  Parcela: 9,
  'Valor total da compra': 16,
  'Anexo (URL)': 30,
}

/* ------------------------------------------------------------------ */
/* Exportação                                                          */
/* ------------------------------------------------------------------ */

/** Uma linha de lançamento nos formatos que a planilha carrega. */
function linhaDoLancamento(
  l: Lancamento,
  categorias: Categoria[],
  contas: Conta[],
  cartoes: Cartao[],
): (string | number)[] {
  const categoria = categorias.find((c) => c.id === l.categoria_id)
  const conta = contas.find((c) => c.id === l.conta_id)
  const cartao = cartoes.find((c) => c.id === l.cartao_id)
  return [
    diaDoConsumo(l) || l.data, // data de consumo (dia real da compra)
    l.tipo === 'receita' ? ('Receita' as const) : ('Despesa' as const),
    l.descricao || '',
    l.valor,
    conta ? conta.nome : cartao ? nomeDoCartao(cartao) : '',
    categoria?.nome || '',
    cartao ? nomeDoCartao(cartao) : '',
    l.pago ? 'Sim' : 'Não',
    textoParcela(l.parcela_num, l.parcela_total),
    valorTotalCompra(l) || '',
    l.anexo_url || '',
  ]
}

/**
 * Planilha com TODOS os lançamentos do dono.
 * A primeira linha é o cabeçalho (com os obrigatórios em vermelho, para o
 * arquivo exportado servir de modelo também).
 */
export function planilhaExportacao(
  lancamentos: Lancamento[],
  categorias: Categoria[],
  contas: Conta[],
  cartoes: Cartao[],
): XLSX.WorkBook {
  const linhas = lancamentos.map((l) => linhaDoLancamento(l, categorias, contas, cartoes))
  return montarAwb(linhas)
}

/** Planilha-modelo: cabeçalho com obrigatórios em vermelho + 1 linha exemplo. */
export function planilhaModelo(contas: Conta[], cartoes: Cartao[]): XLSX.WorkBook {
  const conta = contas[0]
  const cartao = cartoes[0]
  const exemplo: (string | number)[] = [
    '05/12/2026',
    'Despesa',
    'Exemplo: mercado',
    123.45,
    conta ? conta.nome : cartao ? nomeDoCartao(cartao) : 'Conta corrente',
    'Alimentação',
    '',
    'Sim',
    '',
    '',
    '',
  ]
  return montarAwb([exemplo])
}

/* ------------------------------------------------------------------ */
/* Montagem do arquivo (estilos incluídos)                             */
/* ------------------------------------------------------------------ */

const AZUL_ESCURO = '1E2A4A'

const ESTILO_OBRIGATORIO: XLSX.CellStyle = {
  font: { bold: true, color: { rgb: 'FFFFFF' } },
  fill: { patternType: 'solid', fgColor: { rgb: 'DC2626' } }, // vermelho 600
  alignment: { vertical: 'center', wrapText: true },
}

const ESTILO_OPCIONAL: XLSX.CellStyle = {
  font: { bold: true, color: { rgb: 'FFFFFF' } },
  fill: { patternType: 'solid', fgColor: { rgb: AZUL_ESCURO } },
  alignment: { vertical: 'center', wrapText: true },
}

const ESTILO_EXEMPLO: XLSX.CellStyle = {
  font: { italic: true, color: { rgb: '6B7280' } },
}

function montarAwb(linhas: (string | number)[][]): XLSX.WorkBook {
  const ws = XLSX.utils.aoa_to_sheet([COLUNAS, ...linhas])
  ws['!cols'] = COLUNAS.map((c) => ({ wch: LARGURAS[c] }))

  /* Cabeçalho: obrigatórias vermelhas, opcionais azul-escuro. */
  for (let c = 0; c < COLUNAS.length; c += 1) {
    const ref = XLSX.utils.encode_cell({ r: 0, c })
    if (!ws[ref]) ws[ref] = { t: 's', v: COLUNAS[c] }
    ws[ref].s = OBRIGATORIAS.includes(COLUNAS[c]) ? ESTILO_OBRIGATORIO : ESTILO_OPCIONAL
  }
  /* Linha de exemplo (quando é o modelo) em cinza-itálico. */
  if (linhas.length === 1) {
    for (let c = 0; c < COLUNAS.length; c += 1) {
      const ref = XLSX.utils.encode_cell({ r: 1, c })
      if (ws[ref]) ws[ref].s = ESTILO_EXEMPLO
      else ws[ref] = { t: 's', v: '', s: ESTILO_EXEMPLO }
    }
  }

  const wb = XLSX.utils.book_new()
  XLSX.utils.book_append_sheet(wb, ws, 'Lançamentos')
  return wb
}

/** Gera os bytes do .xlsx e dispara o download no navegador. */
export function baixarPlanilha(wb: XLSX.WorkBook, nomeArquivo: string): void {
  const saida = XLSX.write(wb, { bookType: 'xlsx', type: 'array' })
  const blob = new Blob([saida], {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = nomeArquivo
  a.click()
  URL.revokeObjectURL(url)
}
