/* Alcance de uma edição em compra parcelada.
 *
 * Pedido do dono (08/12/2026): ao editar uma parcela, perguntar ANTES de salvar
 * se a mudança vale só para ela, para ela e as seguintes, ou para todas —
 * mostrando quantos lançamentos serão afetados.
 *
 * A identidade do grupo vive em `grupo_parcela` (text), não em descrição nem em
 * chave_externa: duas compras iguais em dias diferentes têm o mesmo texto e
 * mesmo valor, e juntá-las alteraria a compra errada. A importação de fatura
 * grava `wa:<mensagem>` (prefixo exato da chave_externa); o manual gera um id
 * próprio e o dono pode corrigir pelo campo no modal.
 *
 * Regra de segurança: sem `grupo_parcela` não existe alcance. Nesse caso só a
 * própria parcela pode ser alterada, e a tela diz isso — nunca adivinha.
 */
import type { Lancamento } from '@/lib/dados'
import { rotuloMes } from '@/lib/format'

export type Alcance = 'esta' | 'seguintes' | 'todas'

/**
 * Parcelas da mesma compra, ordenadas por número da parcela.
 * Devolve sempre ao menos a própria parcela.
 */
export function grupoDaParcela(original: Lancamento, todos: Lancamento[]): Lancamento[] {
  const grupo = (original.grupo_parcela || '').trim()
  const irmas =
    grupo === ''
      ? []
      : todos.filter(
          (l) =>
            l.id !== original.id &&
            (l.grupo_parcela || '').trim() === grupo &&
            (l.parcela_total || 0) > 1,
        )
  const lista = [original].concat(irmas)
  return lista.sort(
    (a, b) => (a.parcela_num || 0) - (b.parcela_num || 0) || a.data.localeCompare(b.data),
  )
}

/** Parcelas que a opção escolhida alcança. */
export function escopoDoAlcance(
  original: Lancamento,
  grupo: Lancamento[],
  alcance: Alcance,
): Lancamento[] {
  if (alcance === 'esta') return grupo.filter((l) => l.id === original.id)
  if (alcance === 'todas') return grupo.slice()
  const num = original.parcela_num || 0
  // Sem número da parcela não há "seguintes": cai em "só esta", nunca em tudo.
  if (num < 1) return grupo.filter((l) => l.id === original.id)
  return grupo.filter((l) => (l.parcela_num || 0) >= num)
}

export type ResumoAlcance = {
  quantidade: number
  primeiro: string // 'YYYY-MM' da competência mais antiga
  ultimo: string
  fechados: number // quantos caem em mês anterior ao atual
  texto: string // "9 lançamentos: jan/27 a set/27"
}

/** Resumo para a pergunta: quantos, de que mês a que mês, quantos já fechados. */
export function resumoDoAlcance(escopo: Lancamento[], mesAtual: string): ResumoAlcance {
  const meses = escopo.map((l) => l.data.slice(0, 7)).sort()
  const primeiro = meses[0] || ''
  const ultimo = meses[meses.length - 1] || ''
  let fechados = 0
  for (const m of meses) if (m < mesAtual) fechados += 1
  const n = escopo.length
  const onde =
    n === 0
      ? ''
      : primeiro === ultimo
        ? rotuloMes(primeiro)
        : rotuloMes(primeiro) + ' a ' + rotuloMes(ultimo)
  const texto = `${n} ${n === 1 ? 'lançamento' : 'lançamentos'}${onde ? ': ' + onde : ''}`
  return { quantidade: n, primeiro, ultimo, fechados, texto }
}

/** id curto para uma compra parcelada criada pelo app. */
export function novoGrupoParcela(): string {
  const aleatorio = Math.random().toString(36).slice(2, 8)
  return 'g' + Date.now().toString(36).slice(-6) + aleatorio
}
