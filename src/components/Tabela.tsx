/* TABELA DE TELA LARGA — largura de coluna previsivel, numero a direita.
 *
 * Pedido do dono (09/12/2026), sobre o print de Lancamentos no computador:
 *
 *   "a coluna Conta ou cartao alarga e empurra Valor e Acoes para a direita,
 *    sobrando espaco em branco a esquerda."
 *
 * A causa era `table-layout: auto` (o padrao): o navegador mede o conteudo de
 * cada celula e distribui a largura pelo texto mais longo. Uma descricao de
 * cartao comprida alarga a coluna dela, empurra as seguintes para a direita e,
 * como a tabela e `w-full`, o resto sobra como espaco vazio antes do primeiro
 * campo — que e o desalinhamento que ele viu.
 *
 * Aqui a regra e outra, e vale para toda tabela da aplicacao:
 *
 *   1. `table-layout: fixed` com um `<colgroup>` de larguras em porcentagem:
 *      a largura de cada coluna e DECIDIDA, nao medida do texto.
 *   2. As colunas de dinheiro e a de acoes ficam ancoradas a direita, sempre
 *      com `tabular-nums` para os digitos cairem na mesma coluna vertical.
 *   3. A coluna de texto principal fica sem largura declarada e absorve a
 *      sobra — cresce quando a tela cresce, em vez de transbordar.
 *   4. Texto que nao couber e cortado com reticencias e o valor inteiro vai no
 *      `title` (passar o mouse mostra tudo). Numero NUNCA e cortado nem
 *      quebrado.
 *
 * `Colunas` recebe uma entrada por coluna: string em % (ex.: '25%'),
 * `undefined` para a coluna que absorve a sobra, ou `{ width, oculta }` para
 * uma coluna que desaparece em telas menores (`oculta` e uma classe do
 * Tailwind, ex.: 'hidden lg:table-column'). A celula correspondente precisa da
 * classe de exibicao equivalente (ex.: 'hidden lg:table-cell').
 */
import type { ReactNode } from 'react'
import { cn } from '@/lib/utils'

/** Classe base de toda tabela de tela larga da aplicacao. */
export const TABELA_LARGA = 'w-full table-fixed border-collapse text-left'

export type LarguraColuna = string | undefined | { width?: string; oculta?: string }

/** `<colgroup>` com uma largura por coluna. `undefined` = absorve a sobra. */
export function Colunas({ larguras }: { larguras: LarguraColuna[] }) {
  return (
    <colgroup>
      {larguras.map((w, i) => {
        const obj: { width?: string; oculta?: string } =
          typeof w === 'object' && w !== null ? w : { width: w as string | undefined }
        return (
          <col
            key={i}
            className={obj.oculta}
            style={obj.width ? { width: obj.width } : undefined}
          />
        )
      })}
    </colgroup>
  )
}

/** Celula de dinheiro/quantidade: a direita, sem quebrar e com digitos alinhados. */
export const CELULA_NUMERO = 'whitespace-nowrap text-right tabular-nums'

/** Celula de texto que pode ser cortada; use junto de `title` com o texto inteiro. */
export const CELULA_CORTADA = 'min-w-0 truncate'

/** Cabecalho de uma coluna de numero. */
export function ThNumero({
  children,
  className,
  ...rest
}: { children?: ReactNode; className?: string } & React.ThHTMLAttributes<HTMLTableCellElement>) {
  return (
    <th scope="col" className={cn('py-1.5 pr-3 text-right font-medium', className)} {...rest}>
      {children}
    </th>
  )
}
