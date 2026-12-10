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
 *
 * ALCANCE DA EDIÇÃO (pedido do dono, 08/12/2026): ao editar a parcela de uma
 * compra parcelada, o modal NÃO grava direto. Ele abre o diálogo de alcance e a
 * pessoa escolhe: só esta, esta e as seguintes, ou todas. Vale para valor,
 * categoria, cartão, descrição e pago; `data_consumo` e `parcela_num` nunca
 * mudam por alcance, porque são a identidade da parcela. Se o valor mudar,
 * `valor_total_compra` é reescrito em TODAS as parcelas do grupo (novo valor ×
 * quantidade). Sem grupo identificado, a edição fica na própria parcela e o
 * diálogo diz o motivo.
 *
 * REPETIR AO SALVAR (pedido do dono, 09/12/2026: "no momento de salvar eu
 * preciso da recorrência"): logo abaixo do Pago existe "Repetir este
 * lançamento", desligado por padrão. Ligado, pede frequência, mês de início (o
 * mês da competência deste lançamento) e mês de fim (vazio = Nunca, com o botão
 * Full que limpa o fim). Ao salvar, o lançamento entra E o modelo nasce com a
 * data DESTE lançamento e `proxima_geracao` na data seguinte — o mês salvo não
 * é gerado de novo pelo cron. Lançamento que já veio de uma recorrência mostra
 * de qual modelo veio e não deixa criar outro.
 */
import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react'
import {
  criarLancamento,
  atualizarLancamento,
  atualizarParcelas,
  type Cartao,
  type Categoria,
  type Conta,
  type DadosLancamento,
  type Lancamento,
} from '@/lib/dados'
import { deslocarMes, hoje, moeda, nomeMes, rotuloData, rotuloMesCurto } from '@/lib/format'
import { competenciaDaParcela, dataDaCompetencia, diaDoConsumo } from '@/lib/competencia'
import { dividirCompra } from '@/lib/parcelamento'
import {
  grupoDaParcela,
  escopoDoAlcance,
  novoGrupoParcela,
  resumoDoAlcance,
  type Alcance,
} from '@/lib/alcance'
import {
  buscarRecorrente,
  criarRecorrenciaDoLancamento,
  janelaValida,
  mesDaData,
  type Recorrente,
} from '@/lib/recorrentes'
import { DialogoAlcance } from '@/components/DialogoAlcance'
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
import { CalendarClock, Link2, Loader2, Paperclip, Repeat as InfinityIcon, X } from 'lucide-react'
import { cn } from '@/lib/utils'
import { urlAnexo } from '@/lib/dados'
import { useToast } from '@/hooks/use-toast'

type Props = {
  aberto: boolean
  onAberto: (v: boolean) => void
  categorias: Categoria[]
  contas: Conta[]
  cartoes: Cartao[]
  original?: Lancamento | null
  /** Todos os lançamentos do usuário: o alcance precisa das irmãs do grupo. */
  lancamentos?: Lancamento[]
  tipoInicial?: 'receita' | 'despesa'
  onSalvo?: () => void
  /**
   * Camada da pilha (ordem do dono, 08/12/2026): quando este modal abre POR CIMA
   * de outra tela flutuante, precisa ficar acima dela. 0 = z-index padrão do
   * Dialog (50). 40 = 90, acima da lista (51) e do detalhe (52).
   */
  nivel?: number
}
type Erros = Partial<
  Record<'descricao' | 'valor' | 'data' | 'destino' | 'parcela' | 'parcelas' | 'mesFim', string>
>

type Frequencia = Recorrente['frequencia']

const FREQUENCIAS: { valor: Frequencia; rotulo: string }[] = [
  { valor: 'mensal', rotulo: 'Mensal' },
  { valor: 'semanal', rotulo: 'Semanal' },
  { valor: 'anual', rotulo: 'Anual' },
]

const numeroBr = (v: string) => Number(v.replace(/\./g, '').replace(',', '.'))

export function ModalLancamento({
  aberto,
  onAberto,
  categorias,
  contas,
  cartoes,
  original,
  lancamentos,
  tipoInicial,
  onSalvo,
  nivel = 0,
}: Props) {
  const { toast } = useToast()
  const editando = Boolean(original)
  const recorrenteId = original?.recorrente_id || ''
  const viaRecorrencia = recorrenteId !== ''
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
  const [parcelas, setParcelas] = useState('') // NOVO: em quantas vezes (1 = à vista)
  const [grupo, setGrupo] = useState('')
  const [anexo, setAnexo] = useState<File | null>(null) // arquivo escolhido (novo)
  const [removerAnexo, setRemoverAnexo] = useState(false) // remove o arquivo salvo
  const [erros, setErros] = useState<Erros>({})
  const [salvando, setSalvando] = useState(false)
  const [perguntando, setPerguntando] = useState(false) // diálogo de alcance aberto
  const [pendente, setPendente] = useState<DadosLancamento | null>(null)
  const [aviso, setAviso] = useState('')
  const inputArquivoRef = useRef<HTMLInputElement>(null)

  /* ---- "Repetir este lançamento" ---- */
  const [repetir, setRepetir] = useState(false)
  const [frequencia, setFrequencia] = useState<Frequencia>('mensal')
  const [mesFim, setMesFim] = useState('') // vazio = nunca
  const [mesInicioEscolhido, setMesInicioEscolhido] = useState('') // vazio = mês deste lançamento
  /* Modelo de origem, quando este lançamento veio de uma recorrência. */
  const [modeloOrigem, setModeloOrigem] = useState<Recorrente | null>(null)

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

  /* Mês de início da repetição: o escolhido ou, por padrão, o mês da
     competência DESTE lançamento — a recorrência começa onde ele começa. */
  const mesInicioDaRepeticao = mesInicioEscolhido || (competencia ? competencia.slice(0, 7) : '')
  /* CRIAÇÃO: um campo só — em quantas vezes. 1 (ou vazio) = sem parcelamento,
     e o valor digitado é o da parcela. Acima de 1, o valor digitado é o TOTAL
     da compra e o app divide (pedido do dono, 08/12/2026). */
  const qtdParcelas = Math.max(1, Math.floor(Number(parcelas) || 1))
  const parcelando = !editando && qtdParcelas > 1
  const podeRepetir = !viaRecorrencia && !parcelando
  const mostrarJanela = repetir && podeRepetir
  /* Dia que o modelo vai repetir: o DESTE lançamento (a mesma `data` que o cron
     confere). É o que impede o mês salvo de nascer duas vezes. */
  const dadosDataExibida =
    original?.data || (dataConsumo ? dataDaCompetencia(dataConsumo, cartaoEscolhido || null) : '')

  const nNum = Number(parcelaNum) || 0
  const nTotal = Number(parcelaTotal) || 0
  const valorNum = numeroBr(valor) || 0
  const totalDerivado = nTotal > 1 && valorNum > 0 ? Math.round(valorNum * nTotal * 100) / 100 : 0
  const valorDaParcela = parcelando ? Math.round((valorNum / qtdParcelas) * 100) / 100 : valorNum
  const competenciaDaUltima =
    parcelando && competencia ? deslocarMes(competencia.slice(0, 7), qtdParcelas - 1) : ''

  useEffect(() => {
    if (!aberto) return
    setErros({})
    setAviso('')
    setPerguntando(false)
    setPendente(null)
    setRepetir(false)
    setFrequencia('mensal')
    setMesFim('')
    setMesInicioEscolhido('')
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
      setGrupo(original.grupo_parcela || '')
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
      setParcelas('')
      setGrupo('')
      setAnexo(null)
      setRemoverAnexo(false)
    }
  }, [aberto, original, tipoInicial, contas, cartoes])

  /* Lançamento gerado por recorrência: mostra DE QUAL modelo veio. Só leitura —
     o modelo se edita na tela de Recorrentes, que é onde a janela de meses e a
     pausa vivem. */
  useEffect(() => {
    const id = original?.recorrente_id || ''
    if (!aberto || id === '') {
      setModeloOrigem(null)
      return
    }
    let vivo = true
    setModeloOrigem(null)
    ;(async () => {
      const m = await buscarRecorrente(id)
      if (vivo) setModeloOrigem(m)
    })()
    return () => {
      vivo = false
    }
  }, [aberto, original])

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
    if (parcelas.trim() !== '' && (!Number.isInteger(Number(parcelas)) || Number(parcelas) < 1))
      e.parcelas = 'Informe um número de parcelas inteiro (1 ou mais).'
    if (mostrarJanela && mesInicioDaRepeticao && mesFim) {
      if (mesFim < mesInicioDaRepeticao) {
        e.mesFim = 'O mês de fim não pode ser anterior ao mês de início.'
      } else if (!janelaValida(mesInicioDaRepeticao, mesFim)) {
        e.mesFim = 'Use o formato mês/ano.'
      }
    }
    setErros(e)
    return Object.keys(e).length === 0
  }

  /** Monta o corpo que será gravado, com a competência já recalculada. */
  function montarDados(): DadosLancamento {
    const ehCartao = destino.startsWith('cartao:')
    const cartaoId = ehCartao ? destino.slice(7) : ''
    const cartaoDoDestino = ehCartao ? cartoes.find((c) => c.id === cartaoId) : undefined
    const data = dataDaCompetencia(
      dataConsumo,
      cartaoDoDestino?.dia_fechamento ? cartaoDoDestino : null,
    )

    let total = valorTotal.trim() ? numeroBr(valorTotal) : 0
    if (!total && nTotal > 1) total = Math.round(valorNum * nTotal * 100) / 100

    // Compra parcelada sem código de grupo: cria um, senão a compra nasce sem
    // como ser editada em bloco depois.
    let codigo = grupo.trim()
    if (!codigo && nTotal > 1) codigo = novoGrupoParcela()

    return {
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
      grupo_parcela: codigo,
      // arquivo novo vence; sem arquivo novo, "remover" limpa o salvo
      anexo: anexo ?? (removerAnexo ? null : undefined),
      anexo_url: anexo || removerAnexo ? '' : undefined,
    }
  }

  /** Texto do que mudou, para o diálogo de alcance. */
  function descreverMudanca(d: DadosLancamento): string {
    if (!original) return ''
    const partes: string[] = []
    if (d.valor !== original.valor)
      partes.push(`valor de ${moeda(original.valor)} para ${moeda(d.valor)}`)
    if ((d.descricao || '') !== (original.descricao || '')) partes.push('descrição')
    if ((d.categoria_id || '') !== (original.categoria_id || '')) partes.push('categoria')
    const destinoAtual = original.cartao_id
      ? `cartao:${original.cartao_id}`
      : original.conta_id
        ? `conta:${original.conta_id}`
        : ''
    if (destino !== destinoAtual) partes.push('conta/cartão')
    if (Boolean(d.pago) !== Boolean(original.pago)) partes.push(d.pago ? 'pago' : 'previsto')
    if (partes.length === 0) return 'Nenhum campo alterado.'
    return partes.join(', ')
  }

  /** Precisou escolher alcance? Só quando é edição de parcela e algo mudou. */
  function precisaPerguntar(d: DadosLancamento): boolean {
    if (!original) return false
    if ((original.parcela_total || 0) <= 1) return false
    return descreverMudanca(d) !== 'Nenhum campo alterado.'
  }

  /**
   * Cria a recorrência depois de o lançamento existir, com a `data` que ele
   * REALMENTE ficou — a competência, não o dia da compra. É a mesma data que o
   * cron confere, e é o que impede o mês salvo de ser gerado de novo.
   */
  async function aplicarRecorrencia(lancamentoId: string, dados: DadosLancamento) {
    const { proxima } = await criarRecorrenciaDoLancamento(
      {
        id: lancamentoId,
        data: dados.data,
        descricao: dados.descricao,
        valor: dados.valor,
        tipo: dados.tipo,
        categoria_id: dados.categoria_id,
        conta_id: dados.conta_id,
        cartao_id: dados.cartao_id,
      },
      {
        frequencia,
        mes_inicio: mesInicioDaRepeticao,
        mes_fim: mesFim,
      },
    )
    toast({
      title: 'Lançamento salvo e repetição criada.',
      description: proxima
        ? `A próxima é ${rotuloData(proxima)}.`
        : 'A janela escolhida terminou neste mês: não há próxima.',
    })
  }

  async function salvar(ev: FormEvent) {
    ev.preventDefault()
    if (salvando) return
    if (!validar()) return

    const dados = montarDados()

    if (precisaPerguntar(dados)) {
      // Não grava nada ainda: primeiro o alcance.
      setPendente(dados)
      setPerguntando(true)
      return
    }

    setSalvando(true)
    try {
      let id = original?.id || ''
      let dataSalva = dados.data
      if (editando && original) {
        await atualizarLancamento(original.id, dados)
      } else if (parcelando) {
        // Compra parcelada: o valor digitado é o TOTAL e todas as parcelas
        // nascem agora — 1ª na competência da compra, +1 mês cada, e o centavo
        // que não divide fica na 1ª (lib/parcelamento.ts).
        const geradas = dividirCompra(dados, valorNum, qtdParcelas, cartaoEscolhido || null)
        let ultima: Lancamento | null = null
        for (const p of geradas) ultima = (await criarLancamento(p.dados)) as Lancamento
        id = ultima?.id || ''
        dataSalva = (ultima?.data || dados.data).slice(0, 10)
        toast({
          title: `Compra parcelada em ${qtdParcelas}×.`,
          description: `${qtdParcelas} lançamentos criados · total da compra ${moeda(valorNum)}.`,
        })
      } else {
        const novo = (await criarLancamento(dados)) as Lancamento
        id = novo.id
        dataSalva = (novo.data || dados.data).slice(0, 10)
      }
      if (mostrarJanela && id) {
        // Falha aqui NÃO desfaz o lançamento: ele está salvo, e o aviso diz o
        // que faltou para a pessoa repetir sem perder o dado.
        try {
          await aplicarRecorrencia(id, { ...dados, data: dataSalva })
        } catch {
          setAviso('Lançamento salvo, mas a repetição NÃO foi criada. Abra de novo e marque.')
          await onSalvo?.()
          return
        }
      }
      await onSalvo?.()
      onAberto(false)
    } catch {
      setErros((p) => ({ ...p, valor: 'Não foi possível salvar. Tente novamente.' }))
    } finally {
      setSalvando(false)
    }
  }

  /** Executa a escolha do alcance: grava a parcela aberta e espalha o resto. */
  async function aplicarAlcance(alcance: Alcance) {
    if (!original || !pendente) return
    setPerguntando(false)
    setSalvando(true)
    const grupoTodo = grupoDaParcela(original, lancamentos || [])
    const escopo = escopoDoAlcance(original, grupoTodo, alcance)
    const outras = escopo.filter((l) => l.id !== original.id)

    /* valor_total_compra: se o valor mudou, TODAS as parcelas do grupo passam a
       ter novo_valor × parcela_total — inclusive as que não foram alteradas, que
       é o que o dono pediu (o total da compra é um número só). */
    const totalCompra =
      original.parcela_total && pendente.valor
        ? Math.round(pendente.valor * original.parcela_total * 100) / 100
        : pendente.valor_total_compra

    try {
      // 1) a parcela aberta leva o corpo completo (competência recalculada)
      await atualizarLancamento(original.id, { ...pendente, valor_total_compra: totalCompra })

      // 2) as demais do escopo: só os campos de conteúdo. data, data_consumo e
      //    parcela_num NUNCA mudam por alcance — são a identidade da parcela.
      const res =
        outras.length > 0
          ? await atualizarParcelas(
              outras.map((l) => l.id),
              {
                descricao: pendente.descricao,
                categoria_id: pendente.categoria_id,
                cartao_id: pendente.cartao_id,
                conta_id: pendente.conta_id,
                pago: pendente.pago,
                tags: pendente.tags,
                valor: pendente.valor,
                valor_total_compra: totalCompra,
              },
            )
          : { gravadas: 0, falhas: [] as string[] }

      // 3) o total da compra vale para o grupo inteiro, inclusive para as
      //    parcelas fora do escopo (o total não é "alcance", é a compra).
      const foraDoEscopoComTotalVelho =
        totalCompra && original.parcela_total
          ? grupoTodo.filter(
              (l) => l.id !== original.id && (l.valor_total_compra || 0) !== totalCompra,
            )
          : []
      const faltam = foraDoEscopoComTotalVelho.filter((l) => !outras.some((o) => o.id === l.id))
      if (faltam.length > 0) {
        await atualizarParcelas(
          faltam.map((l) => l.id),
          { valor_total_compra: totalCompra },
        )
      }

      const r = resumoDoAlcance(escopo, original.data.slice(0, 7))
      setAviso(
        `Alterado ${r.texto}${res.falhas.length ? ` · ${res.falhas.length} não gravou` : ''}.`,
      )
      await onSalvo?.()
      onAberto(false)
    } catch {
      setErros((p) => ({ ...p, valor: 'Não foi possível salvar. Tente novamente.' }))
    } finally {
      setSalvando(false)
      setPendente(null)
    }
  }

  const competenciaExibida = competencia ? `${nomeMes(competencia)}` : 'informe o dia da compra'
  const ehParcelada = (original?.parcela_total || 0) > 1

  return (
    <>
      <Dialog open={aberto && !perguntando} onOpenChange={onAberto}>
        <DialogContent
          className="max-h-[90dvh] overflow-y-auto sm:max-w-md"
          style={nivel > 0 ? { zIndex: 50 + nivel } : undefined}
        >
          <DialogHeader>
            <DialogTitle>
              {editando
                ? 'Editar lançamento'
                : tipo === 'receita'
                  ? 'Nova receita'
                  : 'Nova despesa'}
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

            {/* Código da compra (só edição): é o que liga as parcelas e habilita o alcance. */}
            {editando && (ehParcelada || grupo !== '') && (
              <div className="space-y-1.5">
                <Label htmlFor="l-grupo">Código da compra</Label>
                <Input
                  id="l-grupo"
                  value={grupo}
                  onChange={(e) => setGrupo(e.target.value.slice(0, 60))}
                  placeholder="preenchido automaticamente"
                />
                <p className="text-xs text-slate-500">
                  Liga as parcelas desta mesma compra. É por ele que o app sabe quais lançamentos
                  alterar quando você edita uma parcela. Vazio = a compra é tratada como uma parcela
                  só.
                </p>
              </div>
            )}
            {editando && parcela && (
              <p className="text-xs text-slate-500">
                Esta é a parcela {parcela} de {nomeMes(competencia)}.
                {valorTotalCompra(original) > 0 &&
                  ` A compra inteira é de ${moeda(valorTotalCompra(original))}.`}
              </p>
            )}

            <div className="space-y-1.5">
              <Label htmlFor="l-tags">Tags (opcional)</Label>
=======
            <div className="space-y-1.5">
=======
            {/* Código da compra (só edição): é o que liga as parcelas e habilita o alcance. */}
            {editando && (ehParcelada || grupo !== '') && (
              <div className="space-y-1.5">
                <Label htmlFor="l-grupo">Código da compra</Label>
                <Input
                  id="l-grupo"
                  value={grupo}
                  onChange={(e) => setGrupo(e.target.value.slice(0, 60))}
                  placeholder="preenchido automaticamente"
                />
                <p className="text-xs text-slate-500">
                  Liga as parcelas desta mesma compra. É por ele que o app sabe quais lançamentos
                  alterar quando você edita uma parcela. Vazio = a compra é tratada como uma parcela
                  só.
                </p>
              </div>
            )}
            {editando && parcela && (
              <p className="text-xs text-slate-500">
                Esta é a parcela {parcela} de {nomeMes(competencia)}.
                {valorTotalCompra(original) > 0 &&
                  ` A compra inteira é de ${moeda(valorTotalCompra(original))}.`}
              </p>
            )}
            <input type="hidden" value={parcelaNum} aria-hidden="true" />
            <input type="hidden" value={parcelaTotal} aria-hidden="true" />
            <input type="hidden" value={valorTotal} aria-hidden="true" />
            <input type="hidden" value={totalDerivado} aria-hidden="true" />

            <div className="space-y-1.5">
              <Label htmlFor="l-tags">Tags (opcional)</Label>
=======
            <div className="space-y-1.5">
              <Label htmlFor="l-tags">Tags (opcional)</Label>
              <Label htmlFor="l-desc">Descrição</Label>
=======
            <div className="space-y-1.5">
              <Label htmlFor="l-desc">Descrição</Label>
=======
            {/* Código da compra (só edição): é o que liga as parcelas e habilita o alcance. */}
            {editando && (ehParcelada || grupo !== '') && (
              <div className="space-y-1.5">
                <Label htmlFor="l-grupo">Código da compra</Label>
                <Input
                  id="l-grupo"
                  value={grupo}
                  onChange={(e) => setGrupo(e.target.value.slice(0, 60))}
                  placeholder="preenchido automaticamente"
                />
                <p className="text-xs text-slate-500">
                  Liga as parcelas desta mesma compra. É por ele que o app sabe quais lançamentos
                  alterar quando você edita uma parcela. Vazio = a compra é tratada como uma parcela
                  só.
                </p>
              </div>
            )}
            {editando && parcela && (
              <p className="text-xs text-slate-500">
                Esta é a parcela {parcela} de {nomeMes(competencia)}.
                {valorTotalCompra(original) > 0 &&
                  ` A compra inteira é de ${moeda(valorTotalCompra(original))}.`}
              </p>
            )}

            <div className="space-y-1.5">
              <Label htmlFor="l-tags">Tags (opcional)</Label>
=======
            <div className="space-y-1.5">
=======
            {/* Código da compra (só edição): é o que liga as parcelas e habilita o alcance. */}
            {editando && (ehParcelada || grupo !== '') && (
              <div className="space-y-1.5">
                <Label htmlFor="l-grupo">Código da compra</Label>
                <Input
                  id="l-grupo"
                  value={grupo}
                  onChange={(e) => setGrupo(e.target.value.slice(0, 60))}
                  placeholder="preenchido automaticamente"
                />
                <p className="text-xs text-slate-500">
                  Liga as parcelas desta mesma compra. É por ele que o app sabe quais lançamentos
                  alterar quando você edita uma parcela. Vazio = a compra é tratada como uma parcela
                  só.
                </p>
              </div>
            )}
            {editando && parcela && (
              <p className="text-xs text-slate-500">
                Esta é a parcela {parcela} de {nomeMes(competencia)}.
                {valorTotalCompra(original) > 0 &&
                  ` A compra inteira é de ${moeda(valorTotalCompra(original))}.`}
              </p>
            )}
            <input type="hidden" value={parcelaNum} aria-hidden="true" />
            <input type="hidden" value={parcelaTotal} aria-hidden="true" />
            <input type="hidden" value={valorTotal} aria-hidden="true" />
            <input type="hidden" value={totalDerivado} aria-hidden="true" />

            <div className="space-y-1.5">
              <Label htmlFor="l-tags">Tags (opcional)</Label>
=======
            <div className="space-y-1.5">
              <Label htmlFor="l-tags">Tags (opcional)</Label>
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
                <Label htmlFor="l-valor">
                  {parcelando
                    ? 'Valor total (R$)'
                    : ehParcelada
                      ? 'Valor da parcela (R$)'
                      : 'Valor (R$)'}
                </Label>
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

            {/* CRIAÇÃO: campo único "Parcelas" — 1 (ou vazio) é à vista; acima de
                1, o VALOR digitado é o TOTAL da compra e todas as parcelas nascem
                ao salvar (pedido do dono, 08/12/2026). EDIÇÃO: os campos ficam
                como leitura — quem parcelou usou o campo de cima. */}
            {!editando ? (
              <div className="space-y-1.5">
                <Label htmlFor="l-parcelas">Parcelas</Label>
                <Input
                  id="l-parcelas"
                  inputMode="numeric"
                  value={parcelas}
                  onChange={(e) => setParcelas(e.target.value.replace(/\D/g, ''))}
                  placeholder="1"
                  aria-invalid={Boolean(erros.parcelas)}
                />
                {erros.parcelas && (
                  <p className="text-xs font-medium text-red-600">{erros.parcelas}</p>
                )}
                <p className="text-xs text-slate-500">
                  {qtdParcelas > 1
                    ? `Compra em ${qtdParcelas}× de ${moeda(valorDaParcela)}${
                        competenciaDaUltima
                          ? ` · última parcela em ${nomeMes(competenciaDaUltima)}`
                          : ''
                      }. O valor de cima é o TOTAL; o app gera os ${qtdParcelas} lançamentos ao salvar.`
                    : 'Em quantas vezes: 1 é à vista. Acima de 1, o valor de cima vira o TOTAL da compra e as parcelas são geradas mês a mês.'}
                </p>
              </div>
            ) : (
              ((original?.parcela_num || 0) > 0 ||
                (original?.parcela_total || 0) > 1 ||
                grupo !== '') && (
                <div className="space-y-1.5">
                  <Label htmlFor="l-grupo">Código da compra</Label>
                  <Input
                    id="l-grupo"
                    value={grupo}
                    onChange={(e) => setGrupo(e.target.value.slice(0, 60))}
                    placeholder="preenchido automaticamente"
                  />
                  <p className="text-xs text-slate-500">
                    Liga as parcelas desta mesma compra. É por ele que o app sabe quais lançamentos
                    alterar quando você edita uma parcela. Vazio = a compra é tratada como uma
                    parcela só.
                  </p>
                </div>
              )
            )}
            {/* Código da compra (só edição): é o que liga as parcelas e habilita o alcance. */}
            {editando && (ehParcelada || grupo !== '') && (
              <div className="space-y-1.5">
                <Label htmlFor="l-grupo">Código da compra</Label>
                <Input
                  id="l-grupo"
                  value={grupo}
                  onChange={(e) => setGrupo(e.target.value.slice(0, 60))}
                  placeholder="preenchido automaticamente"
                />
                <p className="text-xs text-slate-500">
                  Liga as parcelas desta mesma compra. É por ele que o app sabe quais lançamentos
                  alterar quando você edita uma parcela. Vazio = a compra é tratada como uma parcela
                  só.
                </p>
              </div>
            )}
            {editando && parcela && (
              <p className="text-xs text-slate-500">
                Esta é a parcela {parcela} de {nomeMes(competencia)}.
                {valorTotalCompra(original) > 0 &&
                  ` A compra inteira é de ${moeda(valorTotalCompra(original))}.`}
              </p>
            )}
            <div className="space-y-1.5">
=======
            {/* Código da compra (só edição): é o que liga as parcelas e habilita o alcance. */}
            {editando && (ehParcelada || grupo !== '') && (
              <div className="space-y-1.5">
                <Label htmlFor="l-grupo">Código da compra</Label>
                <Input
                  id="l-grupo"
                  value={grupo}
                  onChange={(e) => setGrupo(e.target.value.slice(0, 60))}
                  placeholder="preenchido automaticamente"
                />
                <p className="text-xs text-slate-500">
                  Liga as parcelas desta mesma compra. É por ele que o app sabe quais lançamentos
                  alterar quando você edita uma parcela. Vazio = a compra é tratada como uma parcela
                  só.
                </p>
              </div>
            )}
            {editando && parcela && (
              <p className="text-xs text-slate-500">
                Esta é a parcela {parcela} de {nomeMes(competencia)}.
                {valorTotalCompra(original) > 0 &&
                  ` A compra inteira é de ${moeda(valorTotalCompra(original))}.`}
              </p>
            )}
            <input type="hidden" value={parcelaNum} aria-hidden="true" />
            <input type="hidden" value={parcelaTotal} aria-hidden="true" />
            <input type="hidden" value={valorTotal} aria-hidden="true" />
            <input type="hidden" value={totalDerivado} aria-hidden="true" />

            <div className="space-y-1.5">
              <Label htmlFor="l-tags">Tags (opcional)</Label>
=======
            {/* Código da compra (só edição): é o que liga as parcelas e habilita o alcance. */}
            {editando && (ehParcelada || grupo !== '') && (
              <div className="space-y-1.5">
                <Label htmlFor="l-grupo">Código da compra</Label>
                <Input
                  id="l-grupo"
                  value={grupo}
                  onChange={(e) => setGrupo(e.target.value.slice(0, 60))}
                  placeholder="preenchido automaticamente"
                />
                <p className="text-xs text-slate-500">
                  Liga as parcelas desta mesma compra. É por ele que o app sabe quais lançamentos
                  alterar quando você edita uma parcela. Vazio = a compra é tratada como uma parcela
                  só.
                </p>
              </div>
            )}
            {editando && parcela && (
              <p className="text-xs text-slate-500">
                Esta é a parcela {parcela} de {nomeMes(competencia)}.
                {valorTotalCompra(original) > 0 &&
                  ` A compra inteira é de ${moeda(valorTotalCompra(original))}.`}
              </p>
            )}

            <div className="space-y-1.5">
              <Label htmlFor="l-tags">Tags (opcional)</Label>
=======
            <div className="space-y-1.5">
=======
            {/* Código da compra (só edição): é o que liga as parcelas e habilita o alcance. */}
            {editando && (ehParcelada || grupo !== '') && (
              <div className="space-y-1.5">
                <Label htmlFor="l-grupo">Código da compra</Label>
                <Input
                  id="l-grupo"
                  value={grupo}
                  onChange={(e) => setGrupo(e.target.value.slice(0, 60))}
                  placeholder="preenchido automaticamente"
                />
                <p className="text-xs text-slate-500">
                  Liga as parcelas desta mesma compra. É por ele que o app sabe quais lançamentos
                  alterar quando você edita uma parcela. Vazio = a compra é tratada como uma parcela
                  só.
                </p>
              </div>
            )}
            {editando && parcela && (
              <p className="text-xs text-slate-500">
                Esta é a parcela {parcela} de {nomeMes(competencia)}.
                {valorTotalCompra(original) > 0 &&
                  ` A compra inteira é de ${moeda(valorTotalCompra(original))}.`}
              </p>
            )}
            <input type="hidden" value={parcelaNum} aria-hidden="true" />
            <input type="hidden" value={parcelaTotal} aria-hidden="true" />
            <input type="hidden" value={valorTotal} aria-hidden="true" />
            <input type="hidden" value={totalDerivado} aria-hidden="true" />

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

            {/* -------- Repetir este lançamento (pedido do dono, 09/12/2026) -------- */}
            {viaRecorrencia ? (
              <div className="rounded-lg border border-sky-200 bg-sky-50 px-3 py-2.5 text-sm">
                <p className="flex items-center gap-1.5 font-medium text-sky-900">
                  <CalendarClock aria-hidden="true" className="size-4 shrink-0" />
                  Gerado pela recorrência
                </p>
                <p className="mt-0.5 text-xs text-sky-800">
                  {modeloOrigem
                    ? `“${modeloOrigem.descricao}” · ${
                        FREQUENCIAS.find((f) => f.valor === modeloOrigem.frequencia)?.rotulo ||
                        modeloOrigem.frequencia
                      } · desde ${rotuloMesCurto(
                        modeloOrigem.mes_inicio || mesDaData(modeloOrigem.data_inicial),
                      )}${modeloOrigem.mes_fim ? ` até ${rotuloMesCurto(modeloOrigem.mes_fim)}` : ''}.`
                    : 'Este lançamento veio de um modelo recorrente.'}{' '}
                  A repetição se muda em <strong>Recorrentes</strong>; aqui você edita só este mês.
                </p>
              </div>
            ) : (
              <div className="rounded-lg border border-slate-200 px-3 py-2.5">
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <Label htmlFor="l-repetir" className="text-sm font-medium">
                      Repetir este lançamento
                    </Label>
                    <p className="text-xs text-slate-500">
                      Cria a recorrência junto com este — o mês salvo não é gerado de novo.
                    </p>
                  </div>
                  <Switch
                    id="l-repetir"
                    checked={repetir}
                    onCheckedChange={(v) => {
                      setRepetir(v)
                      if (v && !mesInicioEscolhido) setMesInicioEscolhido(mesInicioDaRepeticao)
                    }}
                  />
                </div>

                {mostrarJanela && (
                  <div className="mt-3 space-y-3 border-t border-slate-100 pt-3">
                    <div className="grid grid-cols-2 gap-3">
                      <div className="space-y-1.5">
                        <Label htmlFor="l-frequencia">Frequência</Label>
                        <Select
                          value={frequencia}
                          onValueChange={(v) => setFrequencia(v as Frequencia)}
                        >
                          <SelectTrigger id="l-frequencia">
                            <SelectValue />
                          </SelectTrigger>
                          <SelectContent>
                            {FREQUENCIAS.map((f) => (
                              <SelectItem key={f.valor} value={f.valor}>
                                {f.rotulo}
                              </SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                      </div>
                      <div className="space-y-1.5">
                        <Label htmlFor="l-mes-inicio">Mês de início</Label>
                        <Input
                          id="l-mes-inicio"
                          type="month"
                          value={mesInicioDaRepeticao}
                          onChange={(e) => setMesInicioEscolhido(e.target.value)}
                        />
                      </div>
                    </div>

                    <div className="space-y-1.5">
                      <div className="flex items-center justify-between gap-2">
                        <Label htmlFor="l-mes-fim">Mês de fim</Label>
                        <button
                          type="button"
                          onClick={() => {
                            setMesInicioEscolhido(mesInicioDaRepeticao)
                            setMesFim('')
                            setErros((p) => ({ ...p, mesFim: undefined }))
                          }}
                          className={cn(
                            'inline-flex min-h-8 items-center gap-1 rounded-full border px-2.5 text-xs font-semibold transition-colors',
                            mesFim === ''
                              ? 'border-emerald-500 bg-emerald-50 text-emerald-700'
                              : 'border-slate-200 text-slate-600 hover:bg-slate-50',
                          )}
                          title="Nunca termina (padrão)"
                        >
                          <InfinityIcon aria-hidden="true" className="size-3.5" />
                          Full
                        </button>
                      </div>
                      <Input
                        id="l-mes-fim"
                        type="month"
                        value={mesFim}
                        min={mesInicioDaRepeticao || undefined}
                        onChange={(e) => setMesFim(e.target.value)}
                        aria-invalid={Boolean(erros.mesFim)}
                      />
                      {erros.mesFim && (
                        <p className="text-xs font-medium text-red-600">{erros.mesFim}</p>
                      )}
                      <p className="text-xs text-slate-500">
                        {mesFim === ''
                          ? 'Sem mês de fim: continua todo mês até você pausar em Recorrentes.'
                          : `Gera de ${rotuloMesCurto(mesInicioDaRepeticao)} até ${rotuloMesCurto(
                              mesFim,
                            )}, nos dois meses.`}{' '}
                        O dia é o deste lançamento ({rotuloData(dadosDataExibida) || '—'}), com o
                        mesmo valor, categoria e conta ou cartão.
                      </p>
                    </div>
                  </div>
                )}
              </div>
            )}

            {aviso && (
              <p
                role="status"
                className="rounded-lg bg-emerald-50 px-3 py-2 text-xs text-emerald-800"
              >
                {aviso}
              </p>
            )}

            {ehParcelada && (
              <p className="rounded-lg border border-slate-200 px-3 py-2 text-xs text-slate-600">
                Compra parcelada. Ao salvar uma alteração, o app pergunta antes se ela vale só para
                esta parcela, para esta e as seguintes, ou para todas.
              </p>
            )}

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

      {original && pendente && (
        <DialogoAlcance
          aberto={perguntando}
          original={original}
          todos={lancamentos || []}
          oQueMuda={descreverMudanca(pendente)}
          onEscolher={aplicarAlcance}
          onCancelar={() => {
            setPerguntando(false)
            setPendente(null)
            setAviso('Nada foi alterado.')
          }}
        />
      )}
    </>
  )
}
