/* Divisão de uma compra parcelada: gera as N parcelas de UMA vez.
 *
 * Pedido do dono (08/12/2026): "compra de 1.000,00 parcelado em 10 vezes,
 * dezembro valor do lançamento 100,00 — 1 de 10, valor total 1.000,00; em
 * janeiro 100,00 — 2 de 10, valor total 1.000,00".
 *
 * Regra do centavo: valor da parcela = total / N, inteiro de centavos, e o
 * RESTO (o centavo que não divide) fica na PRIMEIRA parcela — a soma das N
 * parcelas é exatamente o total. 1000/10 → 100,00 cada; 100,01/3 → 33,34 +
 * 33,34 + 33,33.
 *
 * Datas: a 1ª parcela cai na competência da compra (data_consumo + fechamento
 * do cartão, mesma regra do lançamento à vista), cada seguinte no MESMO DIA do
 * mês seguinte — o mesmo dia do mês pode encurtar (compra dia 31 em fevereiro)
 * e nesse caso a parcela cai no último dia do mês, sem pular mês. A
 * `data` de cada parcela é recalculada pela regra de competência, então a
 * parcela futura entra na fatura do mês correspondente (lib/fatura.ts).
 */
import type { Cartao, DadosLancamento } from '@/lib/dados'
import { somarMeses } from '@/lib/format'
import { dataDaCompetencia } from '@/lib/competencia'

export type ParcelaGerada = {
  /** Dados do lançamento desta parcela, pronto para `criarLancamento`. */
  dados: DadosLancamento
  /** Número da parcela, 1..N. */
  num: number
}

/**
 * Divide a compra em N parcelas.
 *
 * @param base     o lançamento da COMPRA: `data_consumo` é o dia real da
 *                 compra e `valor` traz o VALOR TOTAL.
 * @param total    valor total da compra, em reais.
 * @param parcelas quantidade de parcelas, inteiro ≥ 1.
 * @param cartao   cartão escolhido, para a regra de fechamento/competência.
 */
export function dividirCompra(
  base: DadosLancamento,
  total: number,
  parcelas: number,
  cartao?: Pick<Cartao, 'dia_fechamento'> | null,
): ParcelaGerada[] {
  const n = Math.max(1, Math.floor(parcelas))
  const t = Math.round(total * 100)
  const parcelaCentavos = Math.floor(t / n)
  const resto = t - parcelaCentavos * n

  const textoGrupo = novoGrupo()
  const consumo0 = base.data_consumo || base.data
  const saida: ParcelaGerada[] = []
  for (let i = 1; i <= n; i += 1) {
    const consumo = somarMeses(consumo0, i - 1)
    saida.push({
      num: i,
      dados: {
        ...base,
        data_consumo: consumo,
        data: dataDaCompetencia(consumo, cartao?.dia_fechamento ? cartao : null),
        valor: (parcelaCentavos + (i === 1 ? resto : 0)) / 100,
        parcela_num: n > 1 ? i : undefined,
        parcela_total: n > 1 ? n : undefined,
        parcela_texto: n > 1 ? `${i} de ${n}` : '',
        valor_total_compra: n > 1 ? total : undefined,
        grupo_parcela: n > 1 ? textoGrupo : '',
        // o anexo é da COMPRA: gruda só na 1ª parcela, não se repete nas 10
        anexo: i === 1 ? base.anexo : undefined,
        anexo_url: i === 1 ? base.anexo_url : undefined,
      },
    })
  }
  return saida
}

/** id curto para uma compra parcelada criada pelo app (mesmo formato do alcance). */
export function novoGrupo(): string {
  const aleatorio = Math.random().toString(36).slice(2, 8)
  return 'g' + Date.now().toString(36).slice(-6) + aleatorio
}
