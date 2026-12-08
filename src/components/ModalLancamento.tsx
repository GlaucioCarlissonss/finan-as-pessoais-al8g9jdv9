/* Modal de criar/editar lançamento (receita ou despesa).
 *
 * Regra de competência (pedido do dono, 08/12/2026): a pessoa informa o DIA DA
 * COMPRA. O mês do lançamento é calculado: até o fechamento do cartão fica no
 * mês da compra, depois dele cai no mês seguinte. O modal mostra a competência
 * calculada — calcular e não mostrar faria o lançamento "sumir" do mês em que a
 * pessoa o procurou.
 *
 * Compra parcelada: N de M e o valor TOTAL da compra. O total é derivado
 * (parcela × quantidade) quando a pessoa não digita outro.
 */
import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react'
import {
  criarLancamento,
  atualizarLancamento,
  type Cartao,
  type Categoria,
  type Conta,
  type Lancamento,
} from '@/lib/dados'
import { hoje, nomeMes } from '@/lib/format'
import { competenciaDaParcela, dataDaCompetencia, diaDoConsumo } from '@/lib/competencia'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { Switch } from '@/components/ui/switch'
import { Link2, Loader2, Paperclip, X } from 'lucide-react'
import { cn } from '@/lib/utils'
import { urlAnexo } from '@/lib/dados'

type Props = {
  aberto: boolean
  onAberto: (v: boolean) => void
  categorias: Categoria[]
  contas: Conta[]
  cartoes: Cartao[]
  original?: Lancamento | null
  tipoInicial?: 'receita' | 'despesa'
  onSalvo?: () => void
}

type Erros = Partial<Record<'descricao' | 'valor' | 'data' | 'destino' | 'parcela', string>>

const numeroBr = (v: string) => Number(v.replace(/\./g, '').replace(',', '.'))

export function ModalLancamento({
  aberto,
  onAberto,
  categorias,
  contas,
  cartoes,
  original,
  tipoInicial,
  onSalvo,
}: Props) {
  const editando = Boolean(original)
  const [tipo, setTipo] = useState<'receita' | 'despesa'>('despesa')
  const [descricao, setDescricao] = useState('')
  const [valor, setValor] = useState('')
  const [dataConsumo, setDataConsumo] = useState(hoje())
  const [categoriaId, setCategoriaId] = useState('')
  const [destino, setDestino] = useState('') // 'conta:<id>' | 'cartao:<id>'
  const [tags, setTags] = useState('')
  const [pago, setPago] = useState(true)
  const [parcelaNum, setParcelaNum] = useState('')
  const [parcelaTotal, setParcelaTotal] = useState('')
  const [valorTotal, setValorTotal] = useState('')
  const [anexo, setAnexo] = useState<File | null>(null) // arquivo escolhido (novo)
  const [removerAnexo, setRemoverAnexo] = useState(false) // remove o arquivo salvo
  const [erros, setErros] = useState<Erros>({})
  const [salvando, setSalvando] = useState(false)
  const inputArquivoRef = useRef<HTMLInputElement>(null)

  const anexoAtual = original?.anexo || ''
  const urlAnexoAtual = original ? urlAnexo(original) : ''

  const categoriasDoTipo = useMemo(
    () => categorias.filter((c) => c.tipo === tipo),
    [categorias, tipo],
  )

  const cartaoEscolhido = destino.startsWith('cartao:')
    ? cartoes.find((c) => c.id === destino.slice(7))
    : undefined

  /* Competência que este lançamento vai ter. É a MESMA função que a migração
     usa — uma regra só, não duas. */
  const competencia = useMemo(() => {
    if (!dataConsumo) return ''
    return dataDaCompetencia(dataConsumo, cartaoEscolhido?.dia_fechamento ? cartaoEscolhido : null)
  }, [dataConsumo, cartaoEscolhido])

  const nNum = Number(parcelaNum) || 0
  const nTotal = Number(parcelaTotal) || 0
  const valorNum = numeroBr(valor) || 0
  const totalDerivado = nTotal > 1 && valorNum > 0 ? Math.round(valorNum * nTotal * 100) / 100 : 0

  useEffect(() => {
    if (!aberto) return
    setErros({})
    if (original) {
      setTipo(original.tipo)
      setDescricao(original.descricao || '')
      setValor(String(original.valor))
      setDataConsumo(diaDoConsumo(original))
      setCategoriaId(original.categoria_id || '')
      setDestino(
        original.cartao_id
          ? `cartao:${original.cartao_id}`
          : original.conta_id
            ? `conta:${original.conta_id}`
            : '',
      )
      setTags(original.tags || '')
      setPago(original.pago)
      setParcelaNum(original.parcela_num ? String(original.parcela_num) : '')
      setParcelaTotal(original.parcela_total ? String(original.parcela_total) : '')
      setValorTotal(original.valor_total_compra ? String(original.valor_total_compra) : '')
      setAnexo(null)
      setRemoverAnexo(false)
    } else {
      setTipo(tipoInicial || 'despesa')
      setDescricao('')
      setValor('')
      setDataConsumo(hoje())
      setCategoriaId('')
      setDestino(contas[0] ? `conta:${contas[0].id}` : cartoes[0] ? `cartao:${cartoes[0].id}` : '')
      setTags('')
      setPago(true)
      setParcelaNum('')
      setParcelaTotal('')
      setValorTotal('')
      setAnexo(null)
      setRemoverAnexo(false)
    }
  }, [aberto, original, tipoInicial, contas, cartoes])

  function validar(): boolean {
    const e: Erros = {}
    if (!descricao.trim()) e.descricao = 'Informe uma descrição.'
    const v = numeroBr(valor)
    if (!valor.trim() || !Number.isFinite(v) || v <= 0) e.valor = 'Informe um valor maior que zero.'
    if (!dataConsumo) e.data = 'Informe o dia da compra.'
    if (!destino) e.destino = 'Escolha uma conta ou cartão.'
    if (nNum > 0 && nTotal > 0 && nNum > nTotal)
      e.parcela = 'A parcela não pode ser maior que o total.'
    if (nNum > 0 !== nTotal > 0)
      e.parcela = 'Preencha a parcela e o total, ou deixe os dois vazios.'
    setErros(e)
    return Object.keys(e).length === 0
  }

  async function salvar(ev: FormEvent) {
    ev.preventDefault()
    if (salvando) return
    if (!validar()) return
    setSalvando(true)
    const ehCartao = destino.startsWith('cartao:')
    const cartaoId = ehCartao ? destino.slice(7) : ''
    const cartaoDoDestino = ehCartao ? cartoes.find((c) => c.id === cartaoId) : undefined

    /* Mês de competência: calculado aqui de novo, com o cartão já resolvido —
       o `competencia` do render pode ter sido calculado antes de a pessoa
       trocar o destino. */
    const data = dataDaCompetencia(
      dataConsumo,
      cartaoDoDestino?.dia_fechamento ? cartaoDoDestino : null,
    )

    /* Parcela N de M numa fatura futura: se a pessoa informar o mês pelo dia
       da compra, a competência é a da compra; a parcela desloca a fatura em
       (N - parcela atual). Aqui não há "parcela atual" separada: o dia da
       compra é da parcela, então a competência segue a própria compra. */
    let total = valorTotal.trim() ? numeroBr(valorTotal) : 0
    if (!total && nTotal > 1) total = Math.round(valorNum * nTotal * 100) / 100

    const dados = {
      data,
      data_consumo: dataConsumo,
      descricao: descricao.trim(),
      valor: numeroBr(valor),
      tipo,
      categoria_id: categoriaId,
      conta_id: ehCartao ? '' : destino.slice(6),
      cartao_id: cartaoId,
      pago,
      tags: tags.trim(),
      observacao: original?.observacao || '',
      parcela_num: nNum || undefined,
      parcela_total: nTotal || undefined,
      parcela_texto: nNum && nTotal ? `${nNum} de ${nTotal}` : '',
      valor_total_compra: total || undefined,
      // arquivo novo vence; sem arquivo novo, "remover" limpa o salvo
      anexo: anexo ?? (removerAnexo ? null : undefined),
      anexo_url: anexo || removerAnexo ? '' : undefined,
    }
    try {
      if (editando && original) await atualizarLancamento(original.id, dados)
      else await criarLancamento(dados)
      onAberto(false)
      onSalvo?.()
    } catch {
      setErros((p) => ({ ...p, valor: 'Não foi possível salvar. Tente novamente.' }))
    } finally {
      setSalvando(false)
    }
  }

  const competenciaExibida = competencia ? `${nomeMes(competencia)}` : 'informe o dia da compra'

  return (
    <Dialog open={aberto} onOpenChange={onAberto}>
      <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-md">
        <DialogHeader>
          <DialogTitle>
            {editando ? 'Editar lançamento' : tipo === 'receita' ? 'Nova receita' : 'Nova despesa'}
          </DialogTitle>
          <DialogDescription>
            {tipo === 'receita'
              ? 'Registre o dinheiro que entrou (ou vai entrar).'
              : 'Registre o dinheiro que saiu (ou vai sair).'}
          </DialogDescription>
        </DialogHeader>

        <form noValidate onSubmit={salvar} className="space-y-4">
          <div className="grid grid-cols-2 gap-2" role="group" aria-label="Tipo do lançamento">
            {(['despesa', 'receita'] as const).map((t) => (
              <button
                key={t}
                type="button"
                aria-pressed={tipo === t}
                onClick={() => {
                  setTipo(t)
                  setCategoriaId('')
                }}
                className={cn(
                  'min-h-11 rounded-lg border px-3 text-sm font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                  tipo === t
                    ? t === 'receita'
                      ? 'border-emerald-500 bg-emerald-50 text-emerald-700'
                      : 'border-rose-500 bg-rose-50 text-rose-700'
                    : 'border-slate-200 text-slate-500 hover:bg-slate-50',
                )}
              >
                {t === 'receita' ? 'Receita' : 'Despesa'}
              </button>
            ))}
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="l-desc">Descrição</Label>
            <Input
              id="l-desc"
              value={descricao}
              onChange={(e) => setDescricao(e.target.value)}
              placeholder="Ex.: Mercado, Salário…"
              aria-invalid={Boolean(erros.descricao)}
              required
            />
            {erros.descricao && (
              <p className="text-xs font-medium text-red-600">{erros.descricao}</p>
            )}
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <Label htmlFor="l-valor">Valor da parcela (R$)</Label>
              <Input
                id="l-valor"
                inputMode="decimal"
                value={valor}
                onChange={(e) => setValor(e.target.value.replace(/[^\d.,]/g, ''))}
                placeholder="0,00"
                aria-invalid={Boolean(erros.valor)}
                required
              />
              {erros.valor && <p className="text-xs font-medium text-red-600">{erros.valor}</p>}
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="l-data">Dia da compra</Label>
              <Input
                id="l-data"
                type="date"
                value={dataConsumo}
                onChange={(e) => setDataConsumo(e.target.value)}
                aria-invalid={Boolean(erros.data)}
                required
              />
              {erros.data && <p className="text-xs font-medium text-red-600">{erros.data}</p>}
            </div>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="l-categoria">Categoria</Label>
            <Select value={categoriaId} onValueChange={setCategoriaId}>
              <SelectTrigger id="l-categoria" aria-invalid={false}>
                <SelectValue placeholder="Sem categoria" />
              </SelectTrigger>
              <SelectContent>
                {categoriasDoTipo.map((c) => (
                  <SelectItem key={c.id} value={c.id}>
                    {c.icone ? c.icone + ' ' : ''}
                    {c.nome}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="l-destino">{tipo === 'receita' ? 'Recebeu em' : 'Pagou com'}</Label>
            <Select value={destino} onValueChange={setDestino}>
              <SelectTrigger id="l-destino">
                <SelectValue placeholder="Escolha…" />
              </SelectTrigger>
              <SelectContent>
                {contas.length > 0 && (
                  <SelectItem value="conta:nenhuma" disabled hidden>
                    Contas
                  </SelectItem>
                )}
                {contas.map((c) => (
                  <SelectItem key={c.id} value={`conta:${c.id}`}>
                    {c.nome}
                  </SelectItem>
                ))}
                {cartoes.length > 0 && contas.length > 0 && (
                  <SelectItem value="sep" disabled className="h-px bg-slate-100 p-0" />
                )}
                {cartoes.length > 0 && (
                  <SelectItem value="cartao:nenhuma" disabled hidden>
                    Cartões
                  </SelectItem>
                )}
                {cartoes.map((c) => (
                  <SelectItem key={c.id} value={`cartao:${c.id}`}>
                    {c.nome} (cartão)
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            {erros.destino && <p className="text-xs font-medium text-red-600">{erros.destino}</p>}
          </div>

          {/* Competência calculada: a pessoa vê em que mês o lançamento cai. */}
          <div className="rounded-lg border border-sky-200 bg-sky-50 px-3 py-2.5 text-sm">
            <p className="font-medium text-sky-900">
              Cai em: <strong>{competenciaExibida}</strong>
            </p>
            <p className="mt-0.5 text-xs text-sky-800">
              {cartaoEscolhido
                ? `Fechamento do ${cartaoEscolhido.nome} no dia ${cartaoEscolhido.dia_fechamento || '—'}. Compra depois do fechamento entra na fatura seguinte.`
                : tipo === 'despesa'
                  ? 'Sem cartão escolhido: o lançamento fica no mês da compra.'
                  : 'Receita fica no mês em que o dinheiro entrou.'}
            </p>
          </div>

          <div className="grid grid-cols-3 gap-3">
            <div className="space-y-1.5">
              <Label htmlFor="l-pnum">Parcela</Label>
              <Input
                id="l-pnum"
                inputMode="numeric"
                value={parcelaNum}
                onChange={(e) => setParcelaNum(e.target.value.replace(/\D/g, ''))}
                placeholder="3"
                aria-invalid={Boolean(erros.parcela)}
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="l-ptot">de</Label>
              <Input
                id="l-ptot"
                inputMode="numeric"
                value={parcelaTotal}
                onChange={(e) => setParcelaTotal(e.target.value.replace(/\D/g, ''))}
                placeholder="10"
                aria-invalid={Boolean(erros.parcela)}
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="l-vtotal">Total (R$)</Label>
              <Input
                id="l-vtotal"
                inputMode="decimal"
                value={valorTotal}
                onChange={(e) => setValorTotal(e.target.value.replace(/[^\d.,]/g, ''))}
                placeholder={totalDerivado ? totalDerivado.toFixed(2).replace('.', ',') : '0,00'}
              />
            </div>
          </div>
          {erros.parcela && <p className="text-xs font-medium text-red-600">{erros.parcela}</p>}
          {nTotal > 1 && nNum > 0 && competencia && (
            <p className="text-xs text-slate-500">
              Esta é a parcela {nNum} de {nTotal}. A fatura desta parcela é{' '}
              <strong>{nomeMes(competenciaDaParcela(competencia, nNum, nNum))}</strong>
              {totalDerivado > 0 && (
                <>
                  {' '}
                  · total da compra{' '}
                  {totalDerivado.toLocaleString('pt-BR', {
                    style: 'currency',
                    currency: 'BRL',
                  })}
                </>
              )}
              .
            </p>
          )}

          <div className="space-y-1.5">
            <Label htmlFor="l-tags">Tags (opcional)</Label>
            <Input
              id="l-tags"
              value={tags}
              onChange={(e) => setTags(e.target.value)}
              placeholder="ex.: casa, reforma"
            />
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="l-anexo">Anexo (opcional)</Label>
            <input
              ref={inputArquivoRef}
              id="l-anexo"
              type="file"
              className="sr-only"
              tabIndex={-1}
              aria-hidden="true"
              accept="image/*,application/pdf,.txt,.csv,.doc,.docx,.xls,.xlsx,.ppt,.pptx"
              onChange={(e) => {
                setAnexo(e.target.files?.[0] || null)
                setRemoverAnexo(false)
              }}
            />
            {anexo ? (
              <div className="flex items-center justify-between gap-2 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2">
                <span className="flex min-w-0 items-center gap-2 text-sm text-slate-700">
                  <Paperclip aria-hidden="true" className="size-4 shrink-0 text-slate-400" />
                  <span className="truncate">{anexo.name}</span>
                </span>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  aria-label="Remover anexo escolhido"
                  onClick={() => {
                    setAnexo(null)
                    setRemoverAnexo(false)
                    if (inputArquivoRef.current) inputArquivoRef.current.value = ''
                  }}
                >
                  <X aria-hidden="true" />
                </Button>
              </div>
            ) : removerAnexo && anexoAtual ? (
              <div className="flex items-center justify-between gap-2 rounded-lg border border-dashed border-slate-200 px-3 py-2">
                <span className="text-sm text-slate-400 line-through">{anexoAtual}</span>
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  onClick={() => setRemoverAnexo(false)}
                >
                  Desfazer
                </Button>
              </div>
            ) : (
              <div className="flex flex-wrap items-center gap-2">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => inputArquivoRef.current?.click()}
                >
                  <Paperclip aria-hidden="true" />
                  {anexoAtual ? 'Trocar arquivo' : 'Escolher arquivo'}
                </Button>
                {anexoAtual && urlAnexoAtual && (
                  <a
                    href={urlAnexoAtual}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex min-h-11 items-center gap-1.5 rounded text-sm font-medium text-blue-600 underline-offset-2 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring sm:min-h-0"
                  >
                    <Link2 aria-hidden="true" className="size-4" />
                    Abrir atual
                  </a>
                )}
              </div>
            )}
            <p className="text-xs text-slate-500">Imagem, PDF ou documento até 5&nbsp;MB.</p>
          </div>

          <div className="flex items-center justify-between rounded-lg border border-slate-200 px-3 py-2.5">
            <div>
              <Label htmlFor="l-pago" className="text-sm font-medium">
                {tipo === 'receita' ? 'Recebido' : 'Pago'}
              </Label>
              <p className="text-xs text-slate-500">Desligue para deixar como previsto.</p>
            </div>
            <Switch id="l-pago" checked={pago} onCheckedChange={setPago} />
          </div>

          <DialogFooter className="gap-2">
            <Button type="button" variant="outline" onClick={() => onAberto(false)}>
              Cancelar
            </Button>
            <Button type="submit" aria-disabled={salvando}>
              {salvando && <Loader2 aria-hidden="true" className="animate-spin" />}
              {salvando ? 'Salvando…' : 'Salvar'}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}
