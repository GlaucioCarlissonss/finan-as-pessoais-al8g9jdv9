import { useEffect, useMemo, useState } from 'react'
import pb from '@/lib/pocketbase/client'
import { importarBaseSePreciso, progressoImportacao } from '@/lib/importar'
import { TETOS_BASE } from '@/lib/base2026'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { Badge } from '@/components/ui/badge'
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from '@/components/ui/dialog'
import { Plus, Pencil, Trash2, Search } from 'lucide-react'
import { CARTOES_BASE, ASSINATURAS } from '@/lib/cartoes'

type Lanc = {
  id: string
  data: string
  competencia: string
  descricao: string
  valor: number
  tipo: string
  fluxo: 'R' | 'E' | 'D'
  cartao: string
  categoria: string
  origem: string
  parcela_atual?: number
  parcela_total?: number
  estabelecimento?: string
  expand?: { categoria?: { nome: string; grupo: string; tipo: string } }
}

const MESES = [
  ['2026-01', 'jan'],
  ['2026-02', 'fev'],
  ['2026-03', 'mar'],
  ['2026-04', 'abr'],
  ['2026-05', 'mai'],
  ['2026-06', 'jun'],
  ['2026-07', 'jul'],
  ['2026-08', 'ago'],
  ['2026-09', 'set'],
  ['2026-10', 'out'],
  ['2026-11', 'nov'],
  ['2026-12', 'dez'],
]

const brl = new Intl.NumberFormat('pt-BR', {
  style: 'currency',
  currency: 'BRL',
  maximumFractionDigits: 0,
})
const brl2 = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' })
const moeda = (v: number) => brl.format(Number.isFinite(v) ? v : 0)
const moeda2 = (v: number) => brl2.format(Number.isFinite(v) ? v : 0)
const pctf = (v: number) =>
  Number.isFinite(v) ? (v * 100).toFixed(1).replace('.', ',') + '%' : '—'

/* Cartão Itaú: o nome exato é o de CARTOES_BASE/CATEGORIAS_BASE ('Cartão Itaú').
   A comparação ignora acento e caixa para não perder lançamento antigo escrito "Itaú". */
const CARTAO_ITAU = 'Cartão Itaú'
const TETO_ITAU = TETOS_BASE.find((t) => t.cartao === CARTAO_ITAU)?.valor ?? 0

function ehCartaoItau(cartao: string): boolean {
  return String(cartao || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .includes('itau')
}

/* ================= LINHA AGREGADA × COMPRAS DA FATURA =================
 *
 * As linhas vindas da planilha (`origem = imp2026:<índice>`) são TOTAIS
 * MENSAIS de um cartão, não compras: uma linha por mês, com `estabelecimento`
 * vazio e `parcela_total` 0. Quando o dono lançar a fatura compra por compra
 * num mês que já tem essa linha, somar as duas infla o mês — foi o que a
 * auditoria provou em 04/12/2026: R$ 150 em 20/10 subiram a média de
 * R$ 6.540 para R$ 6.561 e "7 compras" virou "8".
 *
 * A substituição é DERIVADA, e isso é deliberado: o importador recria pelo
 * índice qualquer linha da base que falte (deduplicar em importar.ts), então
 * apagar a agregada não resolve — ela volta no próximo login. Apagar também
 * perderia o valor original, que é a única referência do total da fatura
 * enquanto as compras não fecham.
 *
 * Regra: se o mês de um cartão tem PELO MENOS UMA compra individual
 * (origem `manual`, `fatura:*` ou `api:*`), as linhas agregadas daquele mês e daquele
 * cartão deixam de somar em qualquer total. Não há exclusão, não há campo
 * novo: o mesmo dado responde certo conforme chega compra real.
 */
function ehAgregada(l: { origem?: string | null }): boolean {
  return String(l.origem || '').startsWith('imp2026:')
}

function ehCompraIndividual(l: { origem?: string | null }): boolean {
  const o = String(l.origem || '')
  // `api:<fonte>` entra aqui desde 04/12/2026: lançamento que chega por
  // ingestão (whatsapp, n8n) é compra individual igual à digitada na tela.
  // Sem isto ele somava EM CIMA da linha agregada do mês — o P0 da auditoria.
  return o === 'manual' || o.startsWith('fatura:') || o.startsWith('api:')
}

/** Chave "competência|cartão" dos meses que já receberam compra individual. */
function mesesComCompraReal(
  lanc: { competencia: string; cartao?: string | null; origem?: string | null }[],
): Set<string> {
  const s = new Set<string>()
  for (const l of lanc) {
    if (!ehCompraIndividual(l)) continue
    s.add(`${l.competencia}|${String(l.cartao || '')}`)
  }
  return s
}

/** A agregada desta linha está substituída por compras reais do mesmo mês? */
function agregadaSubstituida(
  l: { competencia: string; cartao?: string | null; origem?: string | null },
  substituidos: Set<string>,
): boolean {
  if (!ehAgregada(l)) return false
  return substituidos.has(`${l.competencia}|${String(l.cartao || '')}`)
}

export default function Index() {
  const [user, setUser] = useState<any>(pb.authStore.model)
  const [email, setEmail] = useState('')
  const [senha, setSenha] = useState('')
  const [erro, setErro] = useState('')
  const [carregando, setCarregando] = useState(false)
  const [lanc, setLanc] = useState<Lanc[]>([])
  const [aviso, setAviso] = useState('')
  const [tab, setTab] = useState('visao')
  const [mesRef, setMesRef] = useState('todos')
  const [categoriasLista, setCategoriasLista] = useState<any[]>([])
  const [editando, setEditando] = useState<Lanc | null>(null)
  const [formAberto, setFormAberto] = useState(false)
  const [busca, setBusca] = useState('')
  const [filtroCartao, setFiltroCartao] = useState('todos')

  const [fCartao, setFCartao] = useState('')
  const [fData, setFData] = useState(new Date().toISOString().slice(0, 10))
  const [fEstab, setFEstab] = useState('')
  const [fValor, setFValor] = useState('')
  const [fCat, setFCat] = useState('')
  const [fParcAtual, setFParcAtual] = useState('1')
  const [fParcTotal, setFParcTotal] = useState('1')
  const [salvando, setSalvando] = useState(false)

  useEffect(() => {
    const unsub = pb.authStore.onChange(() => setUser(pb.authStore.model))
    return () => unsub()
  }, [])

  useEffect(() => {
    if (!user) return
    let vivo = true
    ;(async () => {
      setCarregando(true)
      try {
        const r = await importarBaseSePreciso()
        const p = await progressoImportacao()
        if (vivo) {
          if (r.importou)
            setAviso(`${r.total} lançamentos importados · ${p.feitos} de ${p.total} na base.`)
          if (p.feitos < p.total) {
            const voltas = Number(sessionStorage.getItem('imp_voltas') || '0')
            if (voltas < 12) {
              sessionStorage.setItem('imp_voltas', String(voltas + 1))
              setAviso(`Importando a base: ${p.feitos} de ${p.total}. A tela atualiza sozinha.`)
              setTimeout(() => window.location.reload(), 3500)
            } else {
              setAviso(
                `Base parcial: ${p.feitos} de ${p.total}. Recarregue a página para continuar.`,
              )
            }
          } else {
            sessionStorage.removeItem('imp_voltas')
            setAviso('Base de 2026 completa.')
          }
        }
        const recs = await pb
          .collection('lancamentos')
          .getFullList({ sort: 'data', expand: 'categoria' })
        if (vivo) setLanc(recs as unknown as Lanc[])
        const cats = await pb.collection('categorias').getFullList({ sort: 'ordem' })
        if (vivo) setCategoriasLista(cats)
      } catch (e: any) {
        if (vivo) setErro(e?.message || 'Não consegui carregar os dados.')
      } finally {
        if (vivo) setCarregando(false)
      }
    })()
    return () => {
      vivo = false
    }
  }, [user])

  async function entrar(criar: boolean) {
    setErro('')
    setCarregando(true)
    try {
      if (criar) {
        await pb
          .collection('users')
          .create({ email, password: senha, passwordConfirm: senha, name: email.split('@')[0] })
      }
      await pb.collection('users').authWithPassword(email, senha)
    } catch (e: any) {
      setErro(e?.message || 'Não consegui entrar. Confira e-mail e senha (mínimo 8 caracteres).')
    } finally {
      setCarregando(false)
    }
  }

  /* ---------------- cálculos ---------------- */
  /* O SELETOR MOSTRA O ANO INTEIRO (ajuste pedido em 04/12/2026).
   * Antes ele escondia todo mês sem lançamento, e o mês vazio de um cartão
   * específico ficava invisível: sem escolher novembro, não havia como ver que
   * não houve compra em novembro. Aqui todo mês do ano aparece; se não tiver
   * linha, a tela diz "sem lançamento" em vez de mostrar zero. */
  const mesesComDado = MESES

  /* Meses cujo agregado já foi substituído por compras reais (ver comentário
     de `ehAgregada`). Fica antes dos totais porque TODOS eles dependem disso. */
  const substituidos = useMemo(() => mesesComCompraReal(lanc), [lanc])

  const lancEfetivo = useMemo(
    () => lanc.filter((l) => !agregadaSubstituida(l, substituidos)),
    [lanc, substituidos],
  )

  const realizado = useMemo(() => {
    if (mesRef !== 'todos') return lancEfetivo.filter((l) => l.competencia === mesRef)
    return lancEfetivo.filter((l) => l.competencia <= '2026-10')
  }, [lancEfetivo, mesRef])

  /* mês escolhido SEM nenhuma linha na base: não é zero, é ausência */
  const mesVazio = mesRef !== 'todos' && realizado.length === 0

  const divisor = mesRef === 'todos' ? 7 : 1

  const resumo = useMemo(() => {
    let rec = 0,
      ev = 0,
      desp = 0,
      cartao = 0
    for (const l of realizado) {
      if (l.fluxo === 'R') rec += l.valor
      else if (l.fluxo === 'E') ev += l.valor
      else {
        desp += l.valor
        if (l.cartao) cartao += l.valor
      }
    }
    const n = divisor
    return {
      recMes: rec / n,
      evMes: ev / n,
      despMes: desp / n,
      cartaoMes: cartao / n,
      deficit: rec / n - desp / n,
      cobertura: desp > 0 ? rec / desp : 0,
      pctCartao: desp > 0 ? cartao / desp : 0,
    }
  }, [realizado, divisor])

  const porMes = useMemo(() => {
    return MESES.map(([key, label]) => {
      const doMes = lanc.filter((l) => l.competencia === key)
      let rec = 0,
        ev = 0,
        desp = 0
      for (const l of doMes) {
        if (l.fluxo === 'R') rec += l.valor
        else if (l.fluxo === 'E') ev += l.valor
        else desp += l.valor
      }
      return {
        key,
        label,
        rec,
        ev,
        desp,
        saldo: rec + ev - desp,
        deficit: rec - desp,
        temDado: doMes.length > 0,
      }
    })
  }, [lanc])

  const categorias = useMemo(() => {
    const mapa = new Map<string, { nome: string; grupo: string; valor: number }>()
    for (const l of realizado) {
      if (l.fluxo !== 'D') continue
      const nome = l.expand?.categoria?.nome || l.descricao
      const grupo = l.expand?.categoria?.grupo || 'Outros'
      const a = mapa.get(nome) || { nome, grupo, valor: 0 }
      a.valor += l.valor
      mapa.set(nome, a)
    }
    return Array.from(mapa.values()).sort((a, b) => b.valor - a.valor)
  }, [realizado])

  const cartoes = useMemo(() => {
    const mapa = new Map<string, number>()
    for (const l of realizado) {
      if (l.fluxo !== 'D' || !l.cartao) continue
      mapa.set(l.cartao, (mapa.get(l.cartao) || 0) + l.valor)
    }
    return TETOS_BASE.map((t) => {
      const total = mapa.get(t.cartao) || 0
      const med = total / divisor
      return { ...t, med, corte: med - t.valor, pctAcima: t.valor > 0 ? med / t.valor - 1 : 0 }
    }).sort((a, b) => b.med - a.med)
  }, [realizado, divisor])

  const totalLimite = CARTOES_BASE.reduce((s, c) => s + c.limite_total, 0)
  const totalLimiteUsado = CARTOES_BASE.reduce((s, c) => s + c.limite_usado, 0)
  const totalParcelas = CARTOES_BASE.reduce((s, c) => s + c.parcelas_futuras, 0)
  const totalAssinaturas = ASSINATURAS.reduce((s, a) => s + a.valor, 0)

  const maxCat = categorias.length ? categorias[0].valor / divisor : 1
  const totalCartaoMed = cartoes.reduce((s, c) => s + c.med, 0)
  const tetoTotal = cartoes.reduce((s, c) => s + c.valor, 0)

  /* ---- Cartão Itaú: compra por compra, no mês do seletor ---- */
  const comprasItau = useMemo(() => {
    const base =
      mesRef !== 'todos'
        ? lancEfetivo.filter((l) => l.competencia === mesRef)
        : lancEfetivo.filter((l) => l.competencia <= '2026-10')
    return base
      .filter((l) => l.fluxo === 'D' && ehCartaoItau(l.cartao))
      .sort((a, b) => (a.data < b.data ? 1 : -1))
  }, [lancEfetivo, mesRef])

  /* Quantas dessas linhas são compra de verdade — as da planilha são o total
     do mês, e chamá-las de "compra" é afirmação falsa (auditoria de 04/12). */
  const comprasItauReais = comprasItau.filter(ehCompraIndividual).length
  const comprasItauAgregadas = comprasItau.length - comprasItauReais
  /* mês aberto sem nenhuma linha: não há teto medido, há ausência de dado */
  const abertoSemDado = mesRef !== 'todos' && comprasItau.length === 0

  const totalItau = comprasItau.reduce((s, l) => s + l.valor, 0)
  const totalItauMes = totalItau / divisor
  const difItau = TETO_ITAU - totalItauMes
  const acimaItau = totalItauMes > TETO_ITAU
  const pctItau = TETO_ITAU > 0 ? totalItauMes / TETO_ITAU : 0

  /* ---------------- filtros ---------------- */
  const filtrados = useMemo(() => {
    const q = busca.trim().toLowerCase()
    let lista = [...lanc].sort((a, b) => (a.data < b.data ? 1 : -1))
    if (filtroCartao === '__sem') lista = lista.filter((l) => !l.cartao)
    else if (filtroCartao !== 'todos') lista = lista.filter((l) => l.cartao === filtroCartao)
    if (q) {
      lista = lista.filter(
        (l) =>
          (l.estabelecimento || l.descricao || '').toLowerCase().includes(q) ||
          (l.expand?.categoria?.nome || '').toLowerCase().includes(q),
      )
    }
    return lista
  }, [lanc, busca, filtroCartao])

  /* ---------------- entrada de fatura ---------------- */
  function abrirNovo() {
    setEditando(null)
    setFCartao(filtroCartao !== 'todos' && filtroCartao !== '__sem' ? filtroCartao : '')
    setFData(new Date().toISOString().slice(0, 10))
    setFEstab('')
    setFValor('')
    const primeiraCat = categoriasLista.find((x) => x.grupo === 'Alimentação')
    setFCat(primeiraCat?.id || '')
    setFParcAtual('1')
    setFParcTotal('1')
    setFormAberto(true)
  }

  function abrirEdicao(l: Lanc) {
    setEditando(l)
    setFCartao(l.cartao || '')
    setFData(l.data.slice(0, 10))
    setFEstab(l.estabelecimento || l.descricao || '')
    setFValor(String(l.valor))
    setFCat(l.expand?.categoria?.id || l.categoria || '')
    setFParcAtual(String(l.parcela_atual || 1))
    setFParcTotal(String(l.parcela_total || 1))
    setFormAberto(true)
  }

  async function recarregar() {
    const recs = await pb
      .collection('lancamentos')
      .getFullList({ sort: 'data', expand: 'categoria' })
    setLanc(recs as unknown as Lanc[])
  }

  /** Recalcula o compromisso futuro de UM cartão do zero.
   *
   * A versão anterior somava incrementalmente (`c.parcelas_futuras + restantes`)
   * toda vez que uma compra era criada, e nunca devolvia nada. Resultado: excluir
   * ou editar uma compra parcelada deixava o número velho, e os R$ 27.230 da
   * aba "Passivo e juros" descolavam do real sem ninguém perceber (achado da
   * auditoria de 04/12/2026). Somar sem poder subtrair nunca fecha.
   *
   * Aqui a conta é derivada do que existe hoje: soma de (parcelas restantes ×
   * valor da parcela) sobre os lançamentos parcelados daquele cartão. Chamar
   * depois de criar, editar OU excluir dá sempre o mesmo número certo. */
  async function recalcularParcelas(cartao: string) {
    if (!cartao) return
    try {
      const u = pb.authStore.model
      if (!u) return
      const ex = await pb.collection('cartoes').getFullList({
        filter: `user_id = "${u?.id}" && nome = "${cartao}"`,
      })
      const c: any = ex[0]
      if (!c) return
      const itens = await pb.collection('lancamentos').getFullList({
        filter: `user_id = "${u.id}" && cartao = "${cartao}"`,
        fields: 'valor,parcela_atual,parcela_total',
      })
      let futuro = 0
      for (const l of itens as any[]) {
        const tot = Number(l.parcela_total || 0)
        const at = Number(l.parcela_atual || 0)
        if (tot <= 1) continue
        const valorParcela = Number(l.valor || 0) / tot
        futuro += Math.max(0, tot - at) * valorParcela
      }
      const arredondado = Math.round(futuro * 100) / 100
      if (Math.abs(Number(c.parcelas_futuras || 0) - arredondado) < 0.01) return
      await pb.collection('cartoes').update(c.id, { parcelas_futuras: arredondado })
    } catch (_) {
      /* o cartão é auxiliar: não bloqueia o lançamento */
    }
  }

  async function salvar() {
    const u = pb.authStore.model
    if (!u) return
    const valor = parseFloat(String(fValor).replace(',', '.'))
    if (!fEstab.trim() || !Number.isFinite(valor) || valor <= 0) {
      setErro('Informe estabelecimento e valor maior que zero.')
      return
    }
    setSalvando(true)
    setErro('')
    try {
      const cat = categoriasLista.find((x) => x.id === fCat)
      const dados: any = {
        user_id: u.id,
        data: fData + ' 12:00:00.000Z',
        competencia: fData.slice(0, 7),
        descricao: fEstab.trim(),
        estabelecimento: fEstab.trim(),
        valor,
        tipo: 'despesa',
        fluxo: 'D',
        categoria: cat?.id || '',
        cartao: fCartao,
        parcela_atual: parseInt(fParcAtual, 10) || 1,
        parcela_total: parseInt(fParcTotal, 10) || 1,
        pago: fData.slice(0, 7) <= '2026-11',
        origem: 'manual',
      }
      if (editando) {
        await pb.collection('lancamentos').update(editando.id, dados)
        await recalcularParcelas(fCartao)
        setAviso('Lançamento atualizado.')
      } else {
        await pb.collection('lancamentos').create(dados)
        await recalcularParcelas(fCartao)
        setAviso('Compra lançada na fatura.')
      }
      setFormAberto(false)
      await recarregar()
    } catch (e: any) {
      setErro(e?.message || 'Não consegui salvar o lançamento.')
    } finally {
      setSalvando(false)
    }
  }

  async function remover(l: Lanc) {
    const nome = String(l.origem || '').startsWith('imp2026:')
      ? 'Total do mês (planilha)'
      : l.estabelecimento || l.descricao
    /* Linha da planilha volta no próximo login (o importador recria pelo
       índice), então avisamos antes em vez de deixar a pessoa apagar à toa. */
    const aviso = String(l.origem || '').startsWith('imp2026:')
      ? `\n\nEsta é uma linha da planilha original: ela volta na próxima entrada. O lançamento de compras reais do mesmo mês já a substitui nos totais, sem precisar apagar.`
      : ''
    if (!window.confirm(`Remover "${nome}" de ${moeda2(l.valor)}?${aviso}`)) return
    try {
      await pb.collection('lancamentos').delete(l.id)
      await recalcularParcelas(l.cartao || '')
      setAviso('Lançamento removido.')
      await recarregar()
    } catch (e: any) {
      setErro(e?.message || 'Não consegui remover.')
    }
  }

  /* ---------------- login ---------------- */
  if (!user) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center p-4">
        <Card className="w-full max-w-sm">
          <CardHeader>
            <CardTitle className="text-xl">Finanças Pessoais 2026</CardTitle>
            <CardDescription>
              Entre para ver seu painel. Na primeira vez, use "Criar minha conta" — seus dados de
              2026 são importados automaticamente.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="space-y-2">
              <Label htmlFor="email">E-mail</Label>
              <Input
                id="email"
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="voce@email.com"
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="senha">Senha</Label>
              <Input
                id="senha"
                type="password"
                value={senha}
                onChange={(e) => setSenha(e.target.value)}
                placeholder="mínimo 8 caracteres"
              />
            </div>
            {erro && <p className="text-sm text-red-600">{erro}</p>}
            <div className="flex flex-col gap-2">
              <Button
                onClick={() => entrar(false)}
                disabled={carregando || !email || senha.length < 8}
              >
                {carregando ? 'Entrando...' : 'Entrar'}
              </Button>
              <Button
                variant="outline"
                onClick={() => entrar(true)}
                disabled={carregando || !email || senha.length < 8}
              >
                Criar minha conta
              </Button>
            </div>
          </CardContent>
        </Card>
      </div>
    )
  }

  /* ---------------- painel ---------------- */
  return (
    <div className="min-h-screen bg-slate-50">
      <header className="bg-[#1f3864] text-white">
        <div className="container mx-auto px-4 py-4 flex items-center justify-between gap-4">
          <div>
            <h1 className="text-lg font-semibold">Finanças Pessoais</h1>
            <p className="text-xs text-slate-300">
              {mesRef === 'todos' ? 'Média realizada abr–out/2026 · 7 meses' : 'Mês selecionado'}
            </p>
          </div>
          <div className="flex items-center gap-2">
            <Select value={mesRef} onValueChange={setMesRef}>
              <SelectTrigger className="w-36 h-8 bg-white/10 border-white/20 text-white text-xs">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="todos">Média abr–out</SelectItem>
                {mesesComDado.map(([k, label]) => (
                  <SelectItem key={k} value={k}>
                    {label}/26
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <span className="text-xs text-slate-300 hidden sm:inline">{user.email}</span>
            <Button size="sm" variant="secondary" onClick={() => pb.authStore.clear()}>
              Sair
            </Button>
          </div>
        </div>
      </header>

      <main className="container mx-auto px-4 py-6 space-y-6">
        {aviso && (
          <div className="rounded-md border border-green-200 bg-green-50 px-4 py-2 text-sm text-green-800">
            {aviso}
          </div>
        )}
        {erro && (
          <div className="rounded-md border border-red-200 bg-red-50 px-4 py-2 text-sm text-red-800 whitespace-pre-wrap">
            {erro}
          </div>
        )}
        {carregando && <p className="text-sm text-slate-500">Carregando seus dados...</p>}

        {!carregando && lanc.length === 0 && (
          <Card>
            <CardContent className="py-8 text-center text-sm text-slate-600">
              Nenhum lançamento ainda. A importação de 2026 roda sozinha ao entrar — se não
              apareceu, saia e entre de novo.
            </CardContent>
          </Card>
        )}

        <Tabs value={tab} onValueChange={setTab}>
          <TabsList className="flex flex-wrap h-auto">
            <TabsTrigger value="visao">Visão geral</TabsTrigger>
            <TabsTrigger value="categorias">Onde vai o dinheiro</TabsTrigger>
            <TabsTrigger value="cartoes">Cartões e tetos</TabsTrigger>
            <TabsTrigger value="itau">Cartão Itaú</TabsTrigger>
            <TabsTrigger value="passivo">Passivo e juros</TabsTrigger>
            <TabsTrigger value="meses">Mês a mês</TabsTrigger>
            <TabsTrigger value="lancamentos">Lançamentos</TabsTrigger>
          </TabsList>

          <TabsContent value="visao" className="space-y-4">
            {/* MÊS SEM LANÇAMENTO NÃO É R$ 0 (04/12/2026). Completa o seletor
                com o ano inteiro (ajuste pedido hoje) e todo mês vazio passou a
                ser alcançável — e mostrava R$ 0, que é uma afirmação medida
                ("não gastei nada"), não a verdade ("não há lançamento"). Aqui
                o travessão aparece e a frase de efeito sai do ar. */}
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
              <Kpi
                titulo="Despesa média/mês"
                valor={mesVazio ? '—' : moeda(resumo.despMes)}
                nota={
                  mesRef === 'todos'
                    ? 'Realizado abr–out'
                    : mesVazio
                      ? 'Sem lançamento neste mês'
                      : 'No mês selecionado'
                }
              />
              <Kpi
                titulo="Receita previsível"
                valor={mesVazio ? '—' : moeda(resumo.recMes)}
                nota={mesVazio ? 'Sem lançamento neste mês' : 'Salário + sistema'}
              />
              <Kpi
                titulo="Déficit estrutural"
                valor={mesVazio ? '—' : moeda(resumo.deficit)}
                nota={
                  mesVazio
                    ? 'Não se calcula com mês vazio'
                    : `Cobre ${pctf(resumo.cobertura)} da despesa`
                }
                ruim={!mesVazio && resumo.deficit < 0}
              />
              <Kpi
                titulo="Gasto em cartão"
                valor={mesVazio ? '—' : moeda(resumo.cartaoMes)}
                nota={
                  mesVazio ? 'Sem lançamento neste mês' : `${pctf(resumo.pctCartao)} da despesa`
                }
                ruim
              />
            </div>

            <Card>
              <CardHeader>
                <CardTitle className="text-base">O ponto central</CardTitle>
              </CardHeader>
              <CardContent className="space-y-3 text-sm text-slate-700">
                {mesVazio ? (
                  /* as frases abaixo são de efeito e citam números de outro
                     recorte (R$/mês, corte de 2.319, consultoria). Num mês sem
                     lançamento elas seriam afirmação falsa. */
                  <p className="text-slate-500">
                    Este mês não tem lançamento na base. Escolha outro mês ou a média abr–out para
                    ver o recorte com números.
                  </p>
                ) : (
                  <>
                    <p>
                      Sua receita previsível cobre <strong>{pctf(resumo.cobertura)}</strong> da
                      despesa.
                      {resumo.deficit < 0 ? (
                        <>
                          {' '}
                          Todo mês falta{' '}
                          <strong className="text-red-700">
                            {moeda(Math.abs(resumo.deficit))}
                          </strong>
                          .
                        </>
                      ) : (
                        <> Neste recorte, sobra {moeda(resumo.deficit)}.</>
                      )}
                    </p>
                    <p>
                      Entraram mais <strong>{moeda(resumo.evMes)}</strong> de origem eventual —
                      empréstimo e lançamentos sem origem declarada. Isso fecha o caixa no papel,
                      mas não é receita: empréstimo é dívida e o resto não se repete por decisão
                      sua.
                    </p>
                    <p>
                      O corte de <strong>R$ 2.319/mês</strong> (cartões + débito em conta) fecha 43%
                      do buraco. Ainda restam <strong>R$ 3.016/mês</strong>, e a peça mais próxima
                      para cobrir isso são os <strong>R$ 29.705</strong> parados na consultoria.
                    </p>
                  </>
                )}
              </CardContent>
            </Card>

            <Card>
              <CardHeader>
                <CardTitle className="text-base">Saldo mês a mês</CardTitle>
                <CardDescription>Barras acima da linha = sobrou; abaixo = faltou</CardDescription>
              </CardHeader>
              <CardContent>
                <div className="space-y-2">
                  {porMes.map((m) => {
                    const max = 6000
                    const larg = Math.min(100, (Math.abs(m.saldo) / max) * 100)
                    return (
                      <div key={m.key} className="flex items-center gap-3 text-xs">
                        <span className="w-10 text-slate-500">{m.label}</span>
                        <div className="flex-1 flex items-center">
                          <div className="w-1/2 flex justify-end">
                            {m.saldo < 0 && (
                              <div
                                className="h-4 rounded-l bg-red-600"
                                style={{ width: `${larg}%` }}
                              />
                            )}
                          </div>
                          <div className="w-px h-5 bg-slate-300" />
                          <div className="w-1/2">
                            {m.saldo >= 0 && m.temDado && (
                              <div
                                className="h-4 rounded-r bg-green-600"
                                style={{ width: `${larg}%` }}
                              />
                            )}
                          </div>
                        </div>
                        <span
                          className={`w-24 text-right ${m.saldo < 0 ? 'text-red-700' : 'text-green-700'}`}
                        >
                          {m.temDado ? moeda(m.saldo) : '—'}
                        </span>
                      </div>
                    )
                  })}
                </div>
              </CardContent>
            </Card>
          </TabsContent>

          <TabsContent value="categorias" className="space-y-4">
            <Card>
              <CardHeader>
                <CardTitle className="text-base">Onde vai o dinheiro</CardTitle>
                <CardDescription>
                  {mesRef === 'todos' ? 'Média mensal abr–out/2026' : 'No mês selecionado'} · barras
                  proporcionais à maior categoria
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-2">
                {categorias.map((c) => (
                  <div key={c.nome} className="flex items-center gap-3 text-xs">
                    <span className="w-44 truncate text-slate-600">{c.nome}</span>
                    <div className="flex-1 bg-slate-100 rounded h-5 overflow-hidden">
                      <div
                        className="h-full bg-[#1f3864]"
                        style={{ width: `${Math.max(2, (c.valor / divisor / maxCat) * 100)}%` }}
                      />
                    </div>
                    <span className="w-20 text-right font-medium">{moeda(c.valor / divisor)}</span>
                  </div>
                ))}
                {categorias.length === 0 && (
                  <p className="text-sm text-slate-500 py-4 text-center">
                    Sem despesa neste recorte.
                  </p>
                )}
              </CardContent>
            </Card>
          </TabsContent>

          <TabsContent value="cartoes" className="space-y-4">
            <div className="grid gap-4 sm:grid-cols-3">
              <Kpi
                titulo="Gasto atual/mês"
                valor={moeda(totalCartaoMed)}
                nota="Consumo nos 5 cartões"
                ruim
              />
              <Kpi titulo="Teto somado" valor={moeda(tetoTotal)} nota="Limite que passa a valer" />
              <Kpi
                titulo="Corte necessário"
                valor={moeda(totalCartaoMed - tetoTotal)}
                nota="Diferença por mês"
              />
            </div>
            <Card>
              <CardHeader>
                <CardTitle className="text-base">Teto por cartão</CardTitle>
                <CardDescription>Média realizada contra o limite definido no plano</CardDescription>
              </CardHeader>
              <CardContent className="space-y-4">
                {cartoes.map((c) => {
                  const estouro = c.med > c.valor
                  return (
                    <div key={c.cartao} className="space-y-1">
                      <div className="flex items-center justify-between text-sm">
                        <span className="font-medium">{c.cartao}</span>
                        <span className={estouro ? 'text-red-700 font-semibold' : 'text-green-700'}>
                          {moeda(c.med)} / {moeda(c.valor)}
                        </span>
                      </div>
                      <div className="h-3 bg-slate-100 rounded overflow-hidden relative">
                        <div
                          className={estouro ? 'h-full bg-red-600' : 'h-full bg-green-600'}
                          style={{
                            width: `${Math.min(100, (c.med / Math.max(c.valor, 1)) * 100)}%`,
                          }}
                        />
                      </div>
                      <div className="flex justify-between text-xs text-slate-500">
                        <span>{estouro ? `Corte de ${moeda(c.corte)}/mês` : 'Dentro do teto'}</span>
                        <span>{pctf(c.pctAcima)} acima do teto</span>
                      </div>
                    </div>
                  )
                })}
              </CardContent>
            </Card>
          </TabsContent>

          <TabsContent value="itau" className="space-y-4">
            <div className="grid gap-4 sm:grid-cols-3">
              <Kpi
                titulo="Gasto no Cartão Itaú"
                /* MÊS SEM COMPRA NÃO É GASTO ZERO (04/12/2026): zero é um
                 * número medido e afirma "gastei nada"; o que temos é ausência
                 * de lançamento. A tela escreve o travessão e a razão. */
                valor={mesRef !== 'todos' && comprasItau.length === 0 ? '—' : moeda(totalItauMes)}
                nota={
                  mesRef === 'todos'
                    ? comprasItauReais > 0
                      ? `Média mensal abr–out/2026 · ${comprasItau.length} linhas lançadas`
                      : `Média mensal abr–out/2026 · ${comprasItauAgregadas} meses lançados`
                    : comprasItau.length === 0
                      ? 'Sem lançamento neste mês'
                      : comprasItauReais > 0
                        ? `No mês selecionado · ${comprasItauReais} compra(s)`
                        : 'No mês selecionado · total da planilha, sem detalhe'
                }
              />
              <Kpi
                titulo="Teto do cartão"
                valor={moeda(TETO_ITAU)}
                nota={`Plano de tetos · ${pctf(pctItau)} usado`}
              />
              <Kpi
                titulo={
                  mesRef !== 'todos' && comprasItau.length === 0
                    ? 'Dentro do teto'
                    : acimaItau
                      ? 'Acima do teto'
                      : 'Abaixo do teto'
                }
                valor={
                  mesRef !== 'todos' && comprasItau.length === 0
                    ? moeda(TETO_ITAU)
                    : moeda(Math.abs(difItau))
                }
                nota={
                  mesRef !== 'todos' && comprasItau.length === 0
                    ? 'Teto inteiro livre · sem compra no mês'
                    : acimaItau
                      ? 'Corte necessário neste mês'
                      : 'Folga até o teto'
                }
                ruim={acimaItau && !(mesRef !== 'todos' && comprasItau.length === 0)}
              />
            </div>
            <Card>
              <CardHeader className="flex flex-row items-start justify-between gap-2 space-y-0">
                <div>
                  <CardTitle className="text-base">Compra por compra</CardTitle>
                  <CardDescription>
                    {mesRef === 'todos'
                      ? 'Compras de abr–out/2026, da mais recente para a mais antiga'
                      : `Compras de ${mesRef.split('-').reverse().join('/')}, da mais recente para a mais antiga`}
                  </CardDescription>
                </div>
                <Badge
                  variant={abertoSemDado ? 'outline' : acimaItau ? 'destructive' : 'outline'}
                  className={
                    abertoSemDado
                      ? 'text-slate-500 border-slate-300'
                      : acimaItau
                        ? ''
                        : 'text-green-700 border-green-300'
                  }
                >
                  {abertoSemDado ? 'não medido' : acimaItau ? 'acima do teto' : 'dentro do teto'}
                </Badge>
              </CardHeader>
              <CardContent className="space-y-4">
                <div className="space-y-1">
                  <div className="h-3 bg-slate-100 rounded overflow-hidden">
                    <div
                      className={acimaItau ? 'h-full bg-red-600' : 'h-full bg-[#1f3864]'}
                      style={{ width: `${Math.min(100, pctItau * 100)}%` }}
                    />
                  </div>
                  <div className="flex justify-between text-xs text-slate-500">
                    <span>
                      {moeda2(totalItauMes)} de {moeda(TETO_ITAU)}
                    </span>
                    <span>
                      {acimaItau
                        ? `${moeda2(Math.abs(difItau))} acima do teto`
                        : `${moeda2(Math.abs(difItau))} de folga`}
                    </span>
                  </div>
                </div>
                <div className="max-h-[560px] overflow-y-auto">
                  <Table>
                    <TableHeader className="sticky top-0 bg-white">
                      <TableRow>
                        <TableHead className="text-xs">Data</TableHead>
                        <TableHead className="text-xs">Estabelecimento</TableHead>
                        <TableHead className="text-xs">Categoria</TableHead>
                        <TableHead className="text-xs">Parcela</TableHead>
                        <TableHead className="text-xs text-right">Valor</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {comprasItau.map((l) => {
                        /* LINHA AGREGADA NÃO É COMPRA (auditoria de 04/12/2026).
                           Era escrita como "Estabelecimento: Alimentação e
                           mercado · Parcela: à vista". Alimentação e mercado é
                           a CATEGORIA, e "à vista" afirma que foi uma compra
                           única — quando a linha é o total do mês de dezenas
                           de compras. Aqui ela se apresenta como é. */
                        const agregada = ehAgregada(l)
                        return (
                          <TableRow key={l.id}>
                            <TableCell className="py-2 text-slate-500 whitespace-nowrap">
                              {l.data.slice(0, 10).split('-').reverse().join('/')}
                            </TableCell>
                            <TableCell className="py-2">
                              {agregada ? (
                                <span className="inline-flex items-center gap-2">
                                  <span className="text-slate-500">Total do mês (planilha)</span>
                                  <Badge
                                    variant="outline"
                                    className="text-[10px] text-amber-700 border-amber-300"
                                  >
                                    agregado
                                  </Badge>
                                </span>
                              ) : (
                                l.estabelecimento || l.descricao || '—'
                              )}
                            </TableCell>
                            <TableCell className="py-2 text-slate-500">
                              {l.expand?.categoria?.nome || l.descricao || '—'}
                            </TableCell>
                            <TableCell className="py-2 text-slate-500 whitespace-nowrap">
                              {agregada
                                ? '—'
                                : l.parcela_total && l.parcela_total > 1
                                  ? `${l.parcela_atual || 1}/${l.parcela_total}`
                                  : 'à vista'}
                            </TableCell>
                            <TableCell className="py-2 text-right whitespace-nowrap">
                              {moeda2(l.valor)}
                            </TableCell>
                          </TableRow>
                        )
                      })}
                      {comprasItau.length === 0 && (
                        <TableRow>
                          <TableCell colSpan={5} className="py-6 text-center text-slate-500">
                            {mesRef === 'todos'
                              ? 'Nenhuma compra no Cartão Itaú na base abr–out/2026.'
                              : 'Nenhuma compra no Cartão Itaú neste mês.'}
                          </TableCell>
                        </TableRow>
                      )}
                    </TableBody>
                  </Table>
                </div>
              </CardContent>
            </Card>
          </TabsContent>

          <TabsContent value="passivo" className="space-y-4">
            <div className="grid gap-4 sm:grid-cols-3">
              <Kpi
                titulo="Limite comprometido"
                valor={moeda(totalLimiteUsado)}
                nota={`de ${moeda(totalLimite)} disponível`}
                ruim
              />
              <Kpi
                titulo="Parcelas futuras"
                valor={moeda(totalParcelas)}
                nota="Já contratado, a pagar nos próximos ciclos"
                ruim
              />
              <Kpi
                titulo="Assinaturas digitais"
                valor={moeda(totalAssinaturas)}
                nota="Recorrente todo mês"
              />
            </div>

            <Card>
              <CardHeader>
                <CardTitle className="text-base">O passivo que a planilha não mostra</CardTitle>
                <CardDescription>
                  Dados das faturas de setembro/2026. Cada cartão tem limite, juro e parcelas já
                  contratadas.
                </CardDescription>
              </CardHeader>
              <CardContent className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="border-b text-left text-xs text-slate-500">
                      <th className="py-2">Cartão</th>
                      <th className="py-2">Titular</th>
                      <th className="py-2 text-right">Limite</th>
                      <th className="py-2 text-right">Usado</th>
                      <th className="py-2 text-right">%</th>
                      <th className="py-2 text-right">Parcelas futuras</th>
                      <th className="py-2 text-right">Juro a.m.</th>
                    </tr>
                  </thead>
                  <tbody>
                    {CARTOES_BASE.map((c) => {
                      const uso = c.limite_total > 0 ? c.limite_usado / c.limite_total : 0
                      const critico = uso > 0.5
                      return (
                        <tr key={c.nome} className="border-b last:border-0">
                          <td className="py-2 font-medium whitespace-nowrap">
                            {c.nome}
                            {!c.fatura_anexada && (
                              <Badge variant="outline" className="ml-2 text-[10px] text-amber-700">
                                sem fatura
                              </Badge>
                            )}
                          </td>
                          <td className="py-2 text-slate-500">{c.titular}</td>
                          <td className="py-2 text-right whitespace-nowrap">
                            {c.limite_total ? moeda(c.limite_total) : '—'}
                          </td>
                          <td className="py-2 text-right whitespace-nowrap">
                            {c.limite_usado ? moeda(c.limite_usado) : '—'}
                          </td>
                          <td
                            className={`py-2 text-right font-semibold ${critico ? 'text-red-700' : 'text-slate-600'}`}
                          >
                            {c.limite_total ? pctf(uso) : '—'}
                          </td>
                          <td className="py-2 text-right whitespace-nowrap">
                            {c.parcelas_futuras ? moeda(c.parcelas_futuras) : '—'}
                          </td>
                          <td
                            className={`py-2 text-right whitespace-nowrap ${c.juros_mes > 18 ? 'text-red-700 font-semibold' : ''}`}
                          >
                            {c.juros_mes ? pctf(c.juros_mes / 100) : '—'}
                          </td>
                        </tr>
                      )
                    })}
                  </tbody>
                </table>
              </CardContent>
            </Card>

            <div className="grid gap-4 md:grid-cols-2">
              <Card>
                <CardHeader>
                  <CardTitle className="text-base">Parcelas futuras por cartão</CardTitle>
                  <CardDescription>
                    Compromisso já contratado — não é escolha do mês
                  </CardDescription>
                </CardHeader>
                <CardContent className="space-y-3">
                  {CARTOES_BASE.filter((c) => c.parcelas_futuras > 0)
                    .sort((a, b) => b.parcelas_futuras - a.parcelas_futuras)
                    .map((c) => (
                      <div key={c.nome} className="space-y-1">
                        <div className="flex justify-between text-xs">
                          <span className="font-medium">{c.nome}</span>
                          <span>{moeda(c.parcelas_futuras)}</span>
                        </div>
                        <div className="h-2.5 bg-slate-100 rounded overflow-hidden">
                          <div
                            className="h-full bg-[#1f3864]"
                            style={{ width: `${(c.parcelas_futuras / 19762.05) * 100}%` }}
                          />
                        </div>
                      </div>
                    ))}
                </CardContent>
              </Card>

              <Card>
                <CardHeader>
                  <CardTitle className="text-base">Assinaturas recorrentes</CardTitle>
                  <CardDescription>{moeda2(totalAssinaturas)} por mês em serviços</CardDescription>
                </CardHeader>
                <CardContent className="space-y-2">
                  {ASSINATURAS.map((a) => (
                    <div
                      key={a.nome}
                      className="flex items-start justify-between gap-2 text-xs border-b last:border-0 pb-2"
                    >
                      <div>
                        <p className="font-medium">{a.nome}</p>
                        <p className="text-slate-500">{a.obs}</p>
                      </div>
                      <span className="whitespace-nowrap font-semibold">{moeda2(a.valor)}</span>
                    </div>
                  ))}
                </CardContent>
              </Card>
            </div>

            <Card>
              <CardHeader>
                <CardTitle className="text-base">O que isso muda no diagnóstico</CardTitle>
              </CardHeader>
              <CardContent className="space-y-3 text-sm text-slate-700">
                <p>
                  Existem <strong>{moeda(totalParcelas)}</strong> já contratados em parcelas
                  futuras. Isso é{' '}
                  <strong>
                    {(totalParcelas / (resumo.despMes * 12 || 1)).toFixed(1).replace('.', ',')}{' '}
                    meses
                  </strong>{' '}
                  de despesa média comprometida antes de qualquer compra nova.
                </p>
                <p>
                  O limite comprometido é de <strong>{moeda(totalLimiteUsado)}</strong>
                  {totalLimite > 0 && (
                    <>
                      {' '}
                      de {moeda(totalLimite)} ({pctf(totalLimiteUsado / totalLimite)})
                    </>
                  )}
                  . O Itaú sozinho usa {pctf(27023.67 / 58051)} do próprio limite, com juro de
                  15,23% ao mês — <strong>CET de 461% ao ano</strong>.
                </p>
                <p>
                  Renner e C&A juntas custam <strong>R$ 337,20</strong> para quitar à vista e cobram{' '}
                  <strong>18,99% ao mês</strong> (705% ao ano no Renner). É o corte com melhor
                  retorno da carteira.
                </p>
              </CardContent>
            </Card>
          </TabsContent>

          <TabsContent value="meses">
            <Card>
              <CardHeader>
                <CardTitle className="text-base">Mês a mês — 2026</CardTitle>
                <CardDescription>
                  Abr–out realizado. Nov–dez como está lançado (inclui entrada não confirmada).
                </CardDescription>
              </CardHeader>
              <CardContent className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="border-b text-left text-xs text-slate-500">
                      <th className="py-2">Mês</th>
                      <th className="py-2 text-right">Receita previsível</th>
                      <th className="py-2 text-right">Entrada eventual</th>
                      <th className="py-2 text-right">Despesa</th>
                      <th className="py-2 text-right">Déficit previsível</th>
                      <th className="py-2 text-right">Saldo</th>
                    </tr>
                  </thead>
                  <tbody>
                    {porMes.map((m) => (
                      <tr
                        key={m.key}
                        className={`border-b last:border-0 ${mesRef === m.key ? 'bg-blue-50' : ''}`}
                      >
                        <td className="py-2 font-medium">{m.label}</td>
                        <td className="py-2 text-right">{m.temDado ? moeda(m.rec) : '—'}</td>
                        <td className="py-2 text-right text-slate-500">
                          {m.temDado ? moeda(m.ev) : '—'}
                        </td>
                        <td className="py-2 text-right">{m.temDado ? moeda(m.desp) : '—'}</td>
                        <td className={`py-2 text-right ${m.deficit < 0 ? 'text-red-700' : ''}`}>
                          {m.temDado ? moeda(m.deficit) : '—'}
                        </td>
                        <td
                          className={`py-2 text-right font-semibold ${m.saldo < 0 ? 'text-red-700' : 'text-green-700'}`}
                        >
                          {m.temDado ? moeda(m.saldo) : '—'}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </CardContent>
            </Card>
          </TabsContent>

          <TabsContent value="lancamentos" className="space-y-4">
            <Card>
              <CardHeader className="flex flex-row items-center justify-between gap-2 space-y-0">
                <div>
                  <CardTitle className="text-base">
                    Lançamentos ({filtrados.length}
                    {filtrados.length !== lanc.length ? ` de ${lanc.length}` : ''})
                  </CardTitle>
                  <CardDescription>
                    Inclua aqui as compras de cada fatura. O que você digitar não é apagado pela
                    importação da base.
                  </CardDescription>
                </div>
                <Button size="sm" onClick={abrirNovo}>
                  <Plus className="h-4 w-4 mr-1" /> Nova compra
                </Button>
              </CardHeader>
              <CardContent className="space-y-3">
                <div className="flex flex-col sm:flex-row gap-2">
                  <div className="relative flex-1">
                    <Search className="absolute left-2 top-2.5 h-4 w-4 text-slate-400" />
                    <Input
                      placeholder="Buscar por estabelecimento ou categoria"
                      value={busca}
                      onChange={(e) => setBusca(e.target.value)}
                      className="pl-8"
                    />
                  </div>
                  <Select value={filtroCartao} onValueChange={setFiltroCartao}>
                    <SelectTrigger className="w-full sm:w-52">
                      <SelectValue placeholder="Cartão" />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="todos">Todos os cartões</SelectItem>
                      <SelectItem value="__sem">Sem cartão</SelectItem>
                      {CARTOES_BASE.map((c) => (
                        <SelectItem key={c.nome} value={c.nome}>
                          {c.nome}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>

                <div className="overflow-x-auto max-h-[560px] overflow-y-auto">
                  <table className="w-full text-sm">
                    <thead className="sticky top-0 bg-white">
                      <tr className="border-b text-left text-xs text-slate-500">
                        <th className="py-2">Data</th>
                        <th className="py-2">Estabelecimento</th>
                        <th className="py-2">Cartão</th>
                        <th className="py-2">Parcela</th>
                        <th className="py-2 text-right">Valor</th>
                        <th className="py-2 w-16"></th>
                      </tr>
                    </thead>
                    <tbody>
                      {filtrados.slice(0, 400).map((l) => {
                        const manual = !String(l.origem || '').startsWith('imp2026')
                        const viaApi = String(l.origem || '').startsWith('api:')
                        return (
                          <tr key={l.id} className="border-b last:border-0 group">
                            <td className="py-1.5 text-slate-500 whitespace-nowrap">
                              {l.data.slice(0, 10).split('-').reverse().join('/')}
                            </td>
                            <td className="py-1.5">
                              <span>
                                {String(l.origem || '').startsWith('imp2026:')
                                  ? 'Total do mês (planilha)'
                                  : l.estabelecimento || l.descricao}
                              </span>
                              {String(l.origem || '').startsWith('imp2026:') && (
                                <Badge
                                  variant="outline"
                                  className="ml-2 text-[10px] text-amber-700 border-amber-300"
                                >
                                  agregado
                                </Badge>
                              )}
                              {manual && !viaApi && (
                                <Badge
                                  variant="outline"
                                  className="ml-2 text-[10px] text-blue-700 border-blue-300"
                                >
                                  manual
                                </Badge>
                              )}
                              {viaApi && (
                                <Badge
                                  variant="outline"
                                  className="ml-2 text-[10px] text-violet-700 border-violet-300"
                                >
                                  {String(l.origem || '').replace(/^api:/, 'via ')}
                                </Badge>
                              )}
                            </td>
                            <td className="py-1.5 text-slate-500 whitespace-nowrap">
                              {l.cartao || '—'}
                            </td>
                            <td className="py-1.5 text-slate-500 whitespace-nowrap">
                              {l.parcela_total ? `${l.parcela_atual || 1}/${l.parcela_total}` : '—'}
                            </td>
                            <td
                              className={`py-1.5 text-right whitespace-nowrap ${l.fluxo === 'D' ? '' : 'text-green-700'}`}
                            >
                              {l.fluxo === 'D' ? '-' : '+'}
                              {moeda2(l.valor)}
                            </td>
                            <td className="py-1.5 text-right whitespace-nowrap">
                              <Button
                                variant="ghost"
                                size="icon"
                                className="h-7 w-7 opacity-0 group-hover:opacity-100"
                                onClick={() => abrirEdicao(l)}
                              >
                                <Pencil className="h-3.5 w-3.5" />
                              </Button>
                              <Button
                                variant="ghost"
                                size="icon"
                                className="h-7 w-7 opacity-0 group-hover:opacity-100 text-red-600"
                                onClick={() => remover(l)}
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                              </Button>
                            </td>
                          </tr>
                        )
                      })}
                      {filtrados.length === 0 && (
                        <tr>
                          <td colSpan={6} className="py-6 text-center text-slate-500">
                            Nenhum lançamento com esse filtro.
                          </td>
                        </tr>
                      )}
                    </tbody>
                  </table>
                </div>
              </CardContent>
            </Card>
          </TabsContent>
        </Tabs>
      </main>

      <Dialog open={formAberto} onOpenChange={setFormAberto}>
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle>{editando ? 'Editar compra' : 'Lançar compra na fatura'}</DialogTitle>
          </DialogHeader>
          <div className="space-y-3">
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label>Cartão</Label>
                <Select value={fCartao} onValueChange={setFCartao}>
                  <SelectTrigger>
                    <SelectValue placeholder="Escolha" />
                  </SelectTrigger>
                  <SelectContent>
                    {CARTOES_BASE.map((c) => (
                      <SelectItem key={c.nome} value={c.nome}>
                        {c.nome}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1.5">
                <Label>Data da compra</Label>
                <Input type="date" value={fData} onChange={(e) => setFData(e.target.value)} />
              </div>
            </div>
            <div className="space-y-1.5">
              <Label>Estabelecimento</Label>
              <Input
                placeholder="Ex.: Supermercado B"
                value={fEstab}
                onChange={(e) => setFEstab(e.target.value)}
              />
            </div>
            <div className="grid grid-cols-3 gap-3">
              <div className="space-y-1.5">
                <Label>Valor (R$)</Label>
                <Input
                  inputMode="decimal"
                  placeholder="0,00"
                  value={fValor}
                  onChange={(e) => setFValor(e.target.value)}
                />
              </div>
              <div className="space-y-1.5">
                <Label>Parcela</Label>
                <Input
                  inputMode="numeric"
                  value={fParcAtual}
                  onChange={(e) => setFParcAtual(e.target.value)}
                />
              </div>
              <div className="space-y-1.5">
                <Label>de total</Label>
                <Input
                  inputMode="numeric"
                  value={fParcTotal}
                  onChange={(e) => setFParcTotal(e.target.value)}
                />
              </div>
            </div>
            <div className="space-y-1.5">
              <Label>Categoria</Label>
              <Select value={fCat} onValueChange={setFCat}>
                <SelectTrigger>
                  <SelectValue placeholder="Escolha a categoria" />
                </SelectTrigger>
                <SelectContent>
                  {categoriasLista.map((c) => (
                    <SelectItem key={c.id} value={c.id}>
                      {c.nome}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            {Number(fParcTotal) > 1 && (
              <p className="text-xs text-slate-500">
                Compromisso restante:{' '}
                {moeda2(
                  (Number(fParcTotal) - Number(fParcAtual || 1)) *
                    (parseFloat(String(fValor).replace(',', '.')) || 0),
                )}{' '}
                somados às parcelas futuras do cartão.
              </p>
            )}
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setFormAberto(false)}>
              Cancelar
            </Button>
            <Button onClick={salvar} disabled={salvando}>
              {salvando ? 'Salvando...' : editando ? 'Salvar' : 'Lançar'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  )
}

function Kpi({
  titulo,
  valor,
  nota,
  ruim,
}: {
  titulo: string
  valor: string
  nota: string
  ruim?: boolean
}) {
  return (
    <Card>
      <CardContent className="pt-6">
        <p className="text-xs uppercase tracking-wide text-slate-500">{titulo}</p>
        <p className={`text-2xl font-semibold mt-1 ${ruim ? 'text-red-700' : 'text-[#1f3864]'}`}>
          {valor}
        </p>
        <p className="text-xs text-slate-500 mt-1">{nota}</p>
      </CardContent>
    </Card>
  )
}
