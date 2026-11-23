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

export default function Index() {
  const [user, setUser] = useState<any>(pb.authStore.model)
  const [email, setEmail] = useState('')
  const [senha, setSenha] = useState('')
  const [erro, setErro] = useState('')
  const [carregando, setCarregando] = useState(false)
  const [lanc, setLanc] = useState<Lanc[]>([])
  const [aviso, setAviso] = useState('')
  const [tab, setTab] = useState('visao')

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
  const realizado = useMemo(() => lanc.filter((l) => l.competencia <= '2026-10'), [lanc])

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
    const n = 7
    return {
      recMes: rec / n,
      evMes: ev / n,
      despMes: desp / n,
      cartaoMes: cartao / n,
      deficit: rec / n - desp / n,
      cobertura: desp > 0 ? rec / desp : 0,
      pctCartao: desp > 0 ? cartao / desp : 0,
    }
  }, [realizado])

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
      const med = total / 7
      return { ...t, med, corte: med - t.valor, pctAcima: t.valor > 0 ? med / t.valor - 1 : 0 }
    }).sort((a, b) => b.med - a.med)
  }, [realizado])

  const totalLimite = CARTOES_BASE.reduce((s, c) => s + c.limite_total, 0)
  const totalLimiteUsado = CARTOES_BASE.reduce((s, c) => s + c.limite_usado, 0)
  const totalParcelas = CARTOES_BASE.reduce((s, c) => s + c.parcelas_futuras, 0)
  const totalAssinaturas = ASSINATURAS.reduce((s, a) => s + a.valor, 0)

  const maxCat = categorias.length ? categorias[0].valor / 7 : 1
  const totalCartaoMed = cartoes.reduce((s, c) => s + c.med, 0)
  const tetoTotal = cartoes.reduce((s, c) => s + c.valor, 0)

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
            <p className="text-xs text-slate-300">Base realizada: abr–out/2026 · 7 meses</p>
          </div>
          <div className="flex items-center gap-3">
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
            <TabsTrigger value="passivo">Passivo e juros</TabsTrigger>
            <TabsTrigger value="meses">Mês a mês</TabsTrigger>
            <TabsTrigger value="lancamentos">Lançamentos</TabsTrigger>
          </TabsList>

          {/* VISÃO GERAL */}
          <TabsContent value="visao" className="space-y-4">
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
              <Kpi
                titulo="Despesa média/mês"
                valor={moeda(resumo.despMes)}
                nota="Realizado abr–out"
              />
              <Kpi
                titulo="Receita previsível"
                valor={moeda(resumo.recMes)}
                nota="Salário + sistema"
              />
              <Kpi
                titulo="Déficit estrutural"
                valor={moeda(resumo.deficit)}
                nota={`Cobre ${pctf(resumo.cobertura)} da despesa`}
                ruim={resumo.deficit < 0}
              />
              <Kpi
                titulo="Gasto em cartão"
                valor={moeda(resumo.cartaoMes)}
                nota={`${pctf(resumo.pctCartao)} da despesa`}
                ruim
              />
            </div>

            <Card>
              <CardHeader>
                <CardTitle className="text-base">O ponto central</CardTitle>
              </CardHeader>
              <CardContent className="space-y-3 text-sm text-slate-700">
                <p>
                  Sua receita previsível cobre <strong>{pctf(resumo.cobertura)}</strong> da despesa.
                  Todo mês falta{' '}
                  <strong className="text-red-700">{moeda(Math.abs(resumo.deficit))}</strong>.
                </p>
                <p>
                  Entraram mais <strong>{moeda(resumo.evMes)}/mês</strong> de origem eventual —
                  empréstimo e lançamentos sem origem declarada. Isso fecha o caixa no papel, mas
                  não é receita: empréstimo é dívida e o resto não se repete por decisão sua.
                </p>
                <p>
                  O corte de <strong>R$ 2.319/mês</strong> (cartões + débito em conta) fecha 43% do
                  buraco. Ainda restam <strong>R$ 3.016/mês</strong>, e a peça mais próxima para
                  cobrir isso são os <strong>R$ 29.705</strong> parados na consultoria (jun, jul e
                  ago/2026).
                </p>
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

          {/* CATEGORIAS */}
          <TabsContent value="categorias" className="space-y-4">
            <Card>
              <CardHeader>
                <CardTitle className="text-base">Onde vai o dinheiro</CardTitle>
                <CardDescription>
                  Média mensal abr–out/2026 · barras proporcionais à maior categoria
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-2">
                {categorias.map((c) => (
                  <div key={c.nome} className="flex items-center gap-3 text-xs">
                    <span className="w-44 truncate text-slate-600">{c.nome}</span>
                    <div className="flex-1 bg-slate-100 rounded h-5 overflow-hidden">
                      <div
                        className="h-full bg-[#1f3864]"
                        style={{ width: `${Math.max(2, (c.valor / 7 / maxCat) * 100)}%` }}
                      />
                    </div>
                    <span className="w-20 text-right font-medium">{moeda(c.valor / 7)}</span>
                  </div>
                ))}
              </CardContent>
            </Card>
          </TabsContent>

          {/* CARTÕES */}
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

          {/* PASSIVO */}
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
                  <CardDescription>
                    R$ {totalAssinaturas.toFixed(2).replace('.', ',')} por mês em serviços
                  </CardDescription>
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
                    {(totalParcelas / (resumo.despMes * 12)).toFixed(1).replace('.', ',')} meses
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
                  retorno da carteira: paga-se uma vez e elimina-se o juro mais caro para sempre.
                </p>
              </CardContent>
            </Card>
          </TabsContent>

          {/* MESES */}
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
                      <tr key={m.key} className="border-b last:border-0">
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

          {/* LANÇAMENTOS */}
          <TabsContent value="lancamentos">
            <Card>
              <CardHeader>
                <CardTitle className="text-base">Lançamentos ({lanc.length})</CardTitle>
                <CardDescription>Mais recentes primeiro</CardDescription>
              </CardHeader>
              <CardContent className="overflow-x-auto max-h-[600px] overflow-y-auto">
                <table className="w-full text-sm">
                  <thead className="sticky top-0 bg-white">
                    <tr className="border-b text-left text-xs text-slate-500">
                      <th className="py-2">Data</th>
                      <th className="py-2">Descrição</th>
                      <th className="py-2">Grupo</th>
                      <th className="py-2 text-right">Valor</th>
                    </tr>
                  </thead>
                  <tbody>
                    {[...lanc]
                      .reverse()
                      .slice(0, 300)
                      .map((l) => (
                        <tr key={l.id} className="border-b last:border-0">
                          <td className="py-1.5 text-slate-500 whitespace-nowrap">
                            {l.data.slice(0, 10).split('-').reverse().join('/')}
                          </td>
                          <td className="py-1.5">{l.descricao}</td>
                          <td className="py-1.5">
                            <Badge variant="outline" className="text-[10px]">
                              {l.expand?.categoria?.grupo || '—'}
                            </Badge>
                          </td>
                          <td
                            className={`py-1.5 text-right whitespace-nowrap ${l.fluxo === 'D' ? '' : 'text-green-700'}`}
                          >
                            {l.fluxo === 'D' ? '-' : '+'}
                            {moeda2(l.valor)}
                          </td>
                        </tr>
                      ))}
                  </tbody>
                </table>
              </CardContent>
            </Card>
          </TabsContent>
        </Tabs>
      </main>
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
