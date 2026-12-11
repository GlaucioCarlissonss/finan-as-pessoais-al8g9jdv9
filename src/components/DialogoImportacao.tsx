/* Diálogo de importação de lançamentos por modelo (.xlsx).
 *
 * Fluxo pedido pelo dono (11/12/2026):
 *   1. baixar o modelo completo, com as colunas OBRIGATÓRIAS destacadas em
 *      VERMELHO (fundo vermelho + fonte branca) — sai de planilha.ts;
 *   2. enviar a planilha preenchida → validarPlanilha() valida linha a linha;
 *   3. a tela mostra o resultado por linha (sucesso e erro com motivo em
 *      PT-BR) e grava SÓ as linhas válidas — nada é gravado antes de o dono
 *      conferir e clicar em "Importar N lançamentos".
 *
 * A conta/cartão precisa existir no app (match por nome, sem acento/caixa).
 * Categoria inexistente é criada na hora (mesmo tipo da linha, cor neutra) e
 * todas as linhas que citam a mesma categoria nova apontam para o MESMO id.
 *
 * Gravação em SÉRIE, não em paralelo: escritas concorrentes na mesma coleção
 * disputam o banco (mesma regra de atualizarParcelas em dados.ts).
 */
import { useRef, useState } from 'react'
import type { Cartao, Categoria, Conta, Lancamento } from '@/lib/dados'
import { criar, criarLancamento } from '@/lib/dados'
import { normalizarNome, validarPlanilha, type LinhaImportada } from '@/lib/planilhaImportacao'
import { baixarPlanilha, planilhaModelo } from '@/lib/planilha'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { useToast } from '@/hooks/use-toast'
import { cn } from '@/lib/utils'
import { CheckCircle2, Download, FileUp, Loader2, XCircle } from 'lucide-react'

type Props = {
  aberto: boolean
  onAberto: (v: boolean) => void
  categorias: Categoria[]
  contas: Conta[]
  cartoes: Cartao[]
  onRecarregar: () => Promise<void>
}

type Resultado = { numero: number; ok: boolean; motivo: string; dados?: LinhaImportada }

export function DialogoImportacao({
  aberto,
  onAberto,
  categorias,
  contas,
  cartoes,
  onRecarregar,
}: Props) {
  const inputArquivo = useRef<HTMLInputElement>(null)
  const [resultados, setResultados] = useState<Resultado[] | null>(null)
  const [lendo, setLendo] = useState(false)
  const [gravando, setGravando] = useState(false)
  const [erroLeitura, setErroLeitura] = useState('')
  const [novasCategorias, setNovasCategorias] = useState<string[]>([])
  const { toast } = useToast()

  const validas = resultados?.filter((r) => r.ok).map((r) => r.dados!) ?? []
  const comErro = resultados?.filter((r) => !r.ok) ?? []

  function baixarModelo() {
    baixarPlanilha(planilhaModelo(contas, cartoes), 'modelo-importacao-lancamentos.xlsx')
  }

  function escolherArquivo() {
    inputArquivo.current?.click()
  }

  async function aoEscolher(ev: React.ChangeEvent<HTMLInputElement>) {
    const arquivo = ev.target.files?.[0]
    ev.target.value = '' // permite reenviar o mesmo arquivo depois de corrigir
    if (!arquivo) return
    setErroLeitura('')
    setLendo(true)
    try {
      const buffer = await arquivo.arrayBuffer()
      const rs = validarPlanilha(buffer, contas, cartoes)
      setResultados(rs)
      setNovasCategorias([])
    } catch {
      setErroLeitura('Não consegui ler o arquivo. Confira se é um .xlsx válido.')
    } finally {
      setLendo(false)
    }
  }

  async function gravar() {
    if (validas.length === 0) return
    setGravando(true)
    try {
      /* Categorias novas primeiro, dedupe por nome+tipo (sem acento/caixa):
         linhas diferentes podem citar a mesma categoria nova — todas apontam
         para o MESMO id criado aqui. */
      const idsDeNovas = new Map<string, string>() // chave: tipo|nome normalizado
      const novas: string[] = []
      for (const linha of validas) {
        if (!linha.categoria_nome) continue
        const jaExiste = categorias.some(
          (c) =>
            c.tipo === linha.tipo &&
            normalizarNome(c.nome) === normalizarNome(linha.categoria_nome),
        )
        if (jaExiste) continue
        const chave = `${linha.tipo}|${normalizarNome(linha.categoria_nome)}`
        if (idsDeNovas.has(chave)) continue
        const cat = await criar<Categoria>('categorias_user', {
          nome: linha.categoria_nome,
          tipo: linha.tipo,
          cor: '#94a3b8',
          icone: '📦',
          pai_id: '',
        })
        idsDeNovas.set(chave, cat.id)
        novas.push(linha.categoria_nome)
      }

      /* Linhas em série, pela mesma razão de atualizarParcelas (dados.ts). */
      let gravadas = 0
      const falhas: string[] = []
      for (const linha of validas) {
        const conta = contas.find(
          (c) => normalizarNome(c.nome) === normalizarNome(linha.conta_nome),
        )
        const cartaoId = linha.cartao_nome
          ? cartoes.find((c) => normalizarNome(c.nome) === normalizarNome(linha.cartao_nome))?.id
          : ''
        const chaveCategoria = `${linha.tipo}|${normalizarNome(linha.categoria_nome)}`
        const idNova = idsDeNovas.get(chaveCategoria)
        /* Categoria existente: acha o id na lista atual; nova: o id criado acima. */
        const categoriaExistente = categorias.find(
          (c) =>
            c.tipo === linha.tipo &&
            normalizarNome(c.nome) === normalizarNome(linha.categoria_nome),
        )
        try {
          await criarLancamento({
            data: linha.data,
            descricao: linha.descricao,
            valor: linha.valor,
            tipo: linha.tipo,
            categoria_id: idNova || categoriaExistente?.id || '',
            conta_id: conta?.id || '',
            cartao_id: cartaoId || '',
            pago: linha.pago,
            parcela_num: linha.parcela_num,
            parcela_total: linha.parcela_total,
            parcela_texto:
              linha.parcela_num && linha.parcela_total
                ? `${linha.parcela_num} de ${linha.parcela_total}`
                : undefined,
            valor_total_compra: linha.valor_total_compra,
            anexo_url: linha.anexo_url,
            fonte: 'importacao',
          })
          gravadas += 1
        } catch {
          falhas.push(`Linha ${linha.numero}: não gravou`)
        }
      }

      setResultados(
        resultados!.map((r) =>
          r.ok && falhas.some((f) => f.startsWith(`Linha ${r.numero}:`))
            ? { ...r, ok: false, motivo: 'Erro ao gravar no banco. Tente novamente.' }
            : r,
        ),
      )
      setNovasCategorias(novas)
      toast({
        title: gravadas === 1 ? '1 lançamento importado' : `${gravadas} lançamentos importados`,
        description: novas.length
          ? `Categorias criadas: ${novas.join(', ')}.`
          : falhas.length
            ? `${falhas.length} linha(s) não gravaram.`
            : undefined,
      })
      await onRecarregar()
      onAberto(false)
      setResultados(null)
    } finally {
      setGravando(false)
    }
  }

  function resetar() {
    setResultados(null)
    setErroLeitura('')
    setNovasCategorias([])
  }

  return (
    <Dialog open={aberto} onOpenChange={(v) => !v && onAberto(false)}>
      <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-lg">
        <DialogHeader>
          <DialogTitle className="pr-6">Importar lançamentos</DialogTitle>
          <DialogDescription>
            Baixe o modelo, preencha e envie. As colunas obrigatórias do modelo estão em vermelho:
            Data, Tipo, Descrição, Valor e Conta.
          </DialogDescription>
        </DialogHeader>

        {!resultados && (
          <div className="space-y-3">
            <Button type="button" variant="outline" className="w-full" onClick={baixarModelo}>
              <Download aria-hidden="true" />
              Baixar modelo (.xlsx)
            </Button>

            <input
              ref={inputArquivo}
              type="file"
              accept=".xlsx"
              className="hidden"
              onChange={aoEscolher}
              aria-label="Enviar planilha de lançamentos"
            />
            <Button type="button" className="w-full" onClick={escolherArquivo} disabled={lendo}>
              {lendo ? (
                <Loader2 aria-hidden="true" className="animate-spin" />
              ) : (
                <FileUp aria-hidden="true" />
              )}
              {lendo ? 'Lendo a planilha…' : 'Enviar planilha preenchida'}
            </Button>

            {erroLeitura && (
              <p role="alert" className="text-sm font-medium text-red-600">
                {erroLeitura}
              </p>
            )}

            <p className="text-xs text-slate-500">
              A conta (ou cartão) precisa existir no app — a comparação é pelo nome, sem diferenciar
              maiúsculas e acentos. Categoria que não existe ainda é criada automaticamente.
            </p>
          </div>
        )}

        {resultados && (
          <div className="space-y-3">
            <div className="flex flex-wrap gap-2 text-sm">
              <span className="rounded-full bg-emerald-100 px-2.5 py-1 font-semibold text-emerald-700">
                {validas.length} {validas.length === 1 ? 'linha válida' : 'linhas válidas'}
              </span>
              {comErro.length > 0 && (
                <span className="rounded-full bg-red-100 px-2.5 py-1 font-semibold text-red-700">
                  {comErro.length} {comErro.length === 1 ? 'com erro' : 'com erros'}
                </span>
              )}
            </div>

            {novasCategorias.length > 0 && (
              <p className="rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs text-emerald-800">
                Categorias criadas durante a importação: {novasCategorias.join(', ')}.
              </p>
            )}

            {validas.length > 0 && !gravando && (
              <Button type="button" className="w-full" onClick={gravar}>
                <CheckCircle2 aria-hidden="true" />
                {validas.length === 1
                  ? 'Importar 1 lançamento'
                  : `Importar ${validas.length} lançamentos`}
              </Button>
            )}
            {gravando && (
              <Button type="button" className="w-full" disabled>
                <Loader2 aria-hidden="true" className="animate-spin" />
                Gravando…
              </Button>
            )}

            <ul className="max-h-64 space-y-1 overflow-y-auto rounded-lg border border-slate-200 p-2">
              {resultados.map((r) => (
                <li
                  key={r.numero}
                  className={cn(
                    'flex items-start gap-2 rounded px-2 py-1.5 text-xs',
                    r.ok ? 'bg-emerald-50 text-emerald-900' : 'bg-red-50 text-red-900',
                  )}
                >
                  {r.ok ? (
                    <CheckCircle2
                      aria-hidden="true"
                      className="mt-0.5 size-3.5 shrink-0 text-emerald-600"
                    />
                  ) : (
                    <XCircle aria-hidden="true" className="mt-0.5 size-3.5 shrink-0 text-red-600" />
                  )}
                  <span>
                    <strong>Linha {r.numero}</strong>
                    {r.ok
                      ? `${r.dados?.tipo === 'receita' ? ' · receita' : ' · despesa'} · ${r.dados?.descricao ?? ''}`
                      : ` — ${r.motivo}`}
                  </span>
                </li>
              ))}
            </ul>

            <Button type="button" variant="outline" className="w-full" onClick={resetar}>
              {comErro.length > 0
                ? 'Enviar outra planilha (corrija os erros nela)'
                : 'Enviar outra planilha'}
            </Button>
          </div>
        )}
      </DialogContent>
    </Dialog>
  )
}
