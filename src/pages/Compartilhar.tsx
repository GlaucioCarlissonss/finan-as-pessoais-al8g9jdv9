/* Compartilhar — cadastro de usuário por e-mail com níveis de permissão.
 *
 * Pedido do dono (08/12/2026): "construir uma opção de cadastro de usuário para
 * que as informações possam ser compartilhadas com níveis de permissões".
 *
 * O que esta tela faz: convida por e-mail, mostra quem tem acesso (e com que
 * papel/escopo), deixa o DONO trocar papel e escopo, e deixa revogar. O
 * convidado aceita o convite aqui mesmo.
 *
 * O que esta tela NÃO é: a regra. Um clique escondido não é permissão. Quem
 * decide é a regra de coleção da migração 0044 — se o convite não cobre a conta,
 * o cartão ou o período, o servidor devolve 404, com ou sem esta tela.
 * E a frase do dono é literal: "só ele muda papéis" — o papel só o dono muda;
 * administrador convida e remove, não promove.
 */
import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react'
import { useAuth } from '@/hooks/useAuth'
import { listar, type Cartao, type Conta } from '@/lib/dados'
import {
  aceitar,
  convidar,
  estadoCompartilhamento,
  mudarPapel,
  revogar,
  ROTULO_PAPEL,
  type Convite,
  type EstadoCompart,
  type Papel,
} from '@/lib/compartilhamento'
import { useToast } from '@/hooks/use-toast'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Badge } from '@/components/ui/badge'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { Users, Loader2, Mail, ShieldCheck, Eye, PencilLine, UserX } from 'lucide-react'
import { cn } from '@/lib/utils'

const PAPEIS: Papel[] = ['visualizador', 'editor', 'administrador']

function iconePapel(p: Papel) {
  if (p === 'administrador') return ShieldCheck
  if (p === 'editor') return PencilLine
  return Eye
}

export default function Compartilhar() {
  const { usuario } = useAuth()
  const { toast } = useToast()
  const [estado, setEstado] = useState<EstadoCompart | null>(null)
  const [contas, setContas] = useState<Conta[]>([])
  const [cartoes, setCartoes] = useState<Cartao[]>([])
  const [carregando, setCarregando] = useState(true)
  const [erro, setErro] = useState('')

  const [email, setEmail] = useState('')
  const [nome, setNome] = useState('')
  const [papel, setPapel] = useState<Papel>('visualizador')
  const [escopo, setEscopo] = useState<'tudo' | 'selecionado'>('tudo')
  const [selContas, setSelContas] = useState<string[]>([])
  const [selCartoes, setSelCartoes] = useState<string[]>([])
  const [de, setDe] = useState('')
  const [ate, setAte] = useState('')
  const [enviando, setEnviando] = useState(false)

  const carregar = useCallback(async () => {
    setCarregando(true)
    setErro('')
    try {
      const [e, cs, ks] = await Promise.all([
        estadoCompartilhamento(),
        listar<Conta>('contas', { sort: 'nome' }),
        listar<Cartao>('cartoes_fatura', { sort: 'nome' }),
      ])
      setEstado(e)
      setContas(cs)
      setCartoes(ks)
    } catch (err) {
      setErro(
        'Não foi possível carregar os compartilhamentos. ' + String((err as Error)?.message || ''),
      )
    } finally {
      setCarregando(false)
    }
  }, [])

  useEffect(() => {
    if (usuario?.id) void carregar()
  }, [usuario?.id, carregar])

  async function enviar(ev: FormEvent) {
    ev.preventDefault()
    if (enviando) return
    setEnviando(true)
    try {
      const r = await convidar({
        email: email.trim(),
        nome: nome.trim(),
        papel,
        todas_contas: escopo === 'tudo',
        todos_cartoes: escopo === 'tudo',
        contas: escopo === 'selecionado' ? selContas : [],
        cartoes: escopo === 'selecionado' ? selCartoes : [],
        periodo_de: de,
        periodo_ate: ate,
      })
      toast({
        title: r.status === 'ativo' ? 'Acesso liberado' : 'Convite criado',
        description:
          r.status === 'ativo'
            ? 'A pessoa já tem conta: o acesso vale agora.'
            : 'A pessoa ainda não tem conta. O acesso vale quando ela criar uma com este e-mail.',
      })
      setEmail('')
      setNome('')
      setSelContas([])
      setSelCartoes([])
      setDe('')
      setAte('')
      await carregar()
    } catch (err) {
      toast({
        variant: 'destructive',
        title: 'Não foi possível convidar',
        description: String((err as Error)?.message || err),
      })
    } finally {
      setEnviando(false)
    }
  }

  async function trocar(c: Convite, p: Papel) {
    try {
      await mudarPapel(c.id, { papel: p })
      await carregar()
    } catch (err) {
      toast({
        variant: 'destructive',
        title: 'Só o dono muda papéis',
        description: String((err as Error)?.message || err),
      })
    }
  }

  async function remover(c: Convite) {
    try {
      await revogar(c.id)
      await carregar()
    } catch (err) {
      toast({
        variant: 'destructive',
        title: 'Não foi possível revogar',
        description: String((err as Error)?.message || err),
      })
    }
  }

  async function aceitarConvite(c: Convite) {
    try {
      await aceitar(c.id)
      toast({
        title: 'Convite aceito',
        description: 'A carteira de ' + (c.dono_nome || c.dono_email) + ' agora aparece para você.',
      })
      await carregar()
    } catch (err) {
      toast({
        variant: 'destructive',
        title: 'Não foi possível aceitar',
        description: String((err as Error)?.message || err),
      })
    }
  }

  const ativos = useMemo(
    () => (estado?.como_dono || []).filter((c) => c.status !== 'revogado'),
    [estado],
  )
  const recebidos = useMemo(
    () => (estado?.como_convidado || []).filter((c) => c.status !== 'revogado'),
    [estado],
  )

  function alternar(lista: string[], id: string): string[] {
    return lista.includes(id) ? lista.filter((x) => x !== id) : lista.concat([id])
  }

  return (
    <div className="space-y-4 p-4 md:p-6">
      <div>
        <h1 className="text-2xl font-bold text-slate-900">Compartilhar</h1>
        <p className="mt-1 text-sm text-slate-500">
          Convide alguém por e-mail e escolha o que essa pessoa pode fazer. O acesso é por
          <strong> conta/cartão</strong> e por <strong>período</strong>, e vale no servidor — não só
          nesta tela.
        </p>
      </div>

      {erro && (
        <Card className="border-rose-200 bg-rose-50">
          <CardContent className="py-3 text-sm text-rose-700">{erro}</CardContent>
        </Card>
      )}

      {/* Convites recebidos: aceitar */}
      {recebidos.length > 0 && (
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="flex items-center gap-2 text-base">
              <Mail aria-hidden="true" className="size-4" /> Compartilhado com você
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-2">
            {recebidos.map((c) => (
              <div
                key={c.id}
                className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-200 p-3"
              >
                <div className="min-w-0">
                  <p className="truncate text-sm font-semibold text-slate-800">
                    {c.dono_nome || c.dono_email}
                  </p>
                  <p className="text-xs text-slate-500">{ROTULO_PAPEL[c.papel]}</p>
                </div>
                {c.status === 'pendente' ? (
                  <Button size="sm" onClick={() => aceitarConvite(c)}>
                    Aceitar convite
                  </Button>
                ) : (
                  <Badge variant="secondary">ativo</Badge>
                )}
              </div>
            ))}
          </CardContent>
        </Card>
      )}

      {/* Convidar */}
      <Card>
        <CardHeader className="pb-2">
          <CardTitle className="flex items-center gap-2 text-base">
            <Users aria-hidden="true" className="size-4" /> Dar acesso à minha carteira
          </CardTitle>
        </CardHeader>
        <CardContent>
          <form noValidate onSubmit={enviar} className="space-y-3">
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label htmlFor="c-email">E-mail</Label>
                <Input
                  id="c-email"
                  type="email"
                  autoComplete="off"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="pessoa@email.com"
                  required
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="c-nome">Nome (opcional)</Label>
                <Input
                  id="c-nome"
                  autoComplete="off"
                  value={nome}
                  onChange={(e) => setNome(e.target.value)}
                  placeholder="Como chamar essa pessoa"
                />
              </div>
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="c-papel">Permissão</Label>
              <Select value={papel} onValueChange={(v) => setPapel(v as Papel)}>
                <SelectTrigger id="c-papel">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {PAPEIS.map((p) => (
                    <SelectItem key={p} value={p}>
                      {ROTULO_PAPEL[p]}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-1.5">
              <Label>Escopo</Label>
              <div className="flex gap-2">
                {(['tudo', 'selecionado'] as const).map((v) => (
                  <button
                    key={v}
                    type="button"
                    onClick={() => setEscopo(v)}
                    aria-pressed={escopo === v}
                    className={cn(
                      'min-h-10 flex-1 rounded-lg border px-3 text-sm font-medium focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                      escopo === v
                        ? 'border-emerald-500 bg-emerald-50 text-emerald-700'
                        : 'border-slate-200 text-slate-600 hover:bg-slate-50',
                    )}
                  >
                    {v === 'tudo' ? 'Tudo' : 'Escolher contas e cartões'}
                  </button>
                ))}
              </div>
            </div>

            {escopo === 'selecionado' && (
              <div className="grid gap-3 sm:grid-cols-2">
                <div className="space-y-1">
                  <p className="text-xs font-medium text-slate-500">Contas</p>
                  {contas.length === 0 && <p className="text-xs text-slate-400">Nenhuma conta.</p>}
                  {contas.map((c) => (
                    <label key={c.id} className="flex items-center gap-2 text-sm text-slate-700">
                      <input
                        type="checkbox"
                        checked={selContas.includes(c.id)}
                        onChange={() => setSelContas((l) => alternar(l, c.id))}
                        className="size-4 rounded border-slate-300"
                      />
                      {c.nome}
                    </label>
                  ))}
                </div>
                <div className="space-y-1">
                  <p className="text-xs font-medium text-slate-500">Cartões</p>
                  {cartoes.length === 0 && <p className="text-xs text-slate-400">Nenhum cartão.</p>}
                  {cartoes.map((c) => (
                    <label key={c.id} className="flex items-center gap-2 text-sm text-slate-700">
                      <input
                        type="checkbox"
                        checked={selCartoes.includes(c.id)}
                        onChange={() => setSelCartoes((l) => alternar(l, c.id))}
                        className="size-4 rounded border-slate-300"
                      />
                      {c.nome}
                      {c.final ? ` · final ${c.final}` : ''}
                    </label>
                  ))}
                </div>
              </div>
            )}

            <div className="grid gap-3 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label htmlFor="c-de">De (opcional)</Label>
                <Input id="c-de" type="date" value={de} onChange={(e) => setDe(e.target.value)} />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="c-ate">Até (opcional)</Label>
                <Input
                  id="c-ate"
                  type="date"
                  value={ate}
                  onChange={(e) => setAte(e.target.value)}
                />
              </div>
            </div>
            <p className="text-xs text-slate-500">
              Período em branco = todos os lançamentos do escopo, sem limite de data.
            </p>

            <Button
              type="submit"
              className="bg-emerald-500 hover:bg-emerald-600"
              aria-disabled={enviando}
            >
              {enviando && <Loader2 aria-hidden="true" className="size-4 animate-spin" />}
              {enviando ? 'Enviando…' : 'Convidar e enviar e-mail'}
            </Button>
          </form>
        </CardContent>
      </Card>

      {/* Quem tem acesso */}
      <Card>
        <CardHeader className="pb-2">
          <CardTitle className="text-base">Quem tem acesso à minha carteira</CardTitle>
        </CardHeader>
        <CardContent>
          {carregando ? (
            <p className="py-6 text-center text-sm text-slate-500">Carregando…</p>
          ) : ativos.length === 0 ? (
            <p className="py-6 text-center text-sm text-slate-500">
              Ninguém além de você. Convide alguém acima.
            </p>
          ) : (
            <ul role="list" className="divide-y divide-slate-100">
              {ativos.map((c) => {
                const Icone = iconePapel(c.papel)
                return (
                  <li key={c.id} className="flex flex-wrap items-center gap-3 py-3">
                    <span className="flex size-9 shrink-0 items-center justify-center rounded-full bg-slate-100">
                      <Icone aria-hidden="true" className="size-4 text-slate-600" />
                    </span>
                    <div className="min-w-0 flex-1">
                      <p className="break-words text-sm font-medium text-slate-900">
                        {c.convidado_nome || c.convidado_email || c.email}
                      </p>
                      <p className="text-xs text-slate-500">
                        {c.status === 'pendente'
                          ? 'convite pendente — a pessoa ainda não tem conta'
                          : 'acesso ativo'}
                        {c.todas_contas && c.todos_cartoes
                          ? ' · todas as contas e cartões'
                          : ` · ${c.contas.length} conta(s), ${c.cartoes.length} cartão(ões)`}
                        {c.periodo_de || c.periodo_ate
                          ? ` · ${c.periodo_de ? c.periodo_de.slice(0, 10) : 'início'} a ${
                              c.periodo_ate ? c.periodo_ate.slice(0, 10) : 'hoje'
                            }`
                          : ''}
                      </p>
                    </div>
                    <div className="flex items-center gap-1">
                      <Select value={c.papel} onValueChange={(v) => trocar(c, v as Papel)}>
                        <SelectTrigger
                          className="h-9 w-44"
                          aria-label={`Papel de ${c.convidado_email}`}
                        >
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          {PAPEIS.map((p) => (
                            <SelectItem key={p} value={p}>
                              {ROTULO_PAPEL[p]}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                      <Button
                        variant="ghost"
                        size="icon"
                        className="size-9"
                        aria-label={`Revogar acesso de ${c.convidado_email}`}
                        onClick={() => remover(c)}
                      >
                        <UserX aria-hidden="true" className="size-4 text-rose-500" />
                      </Button>
                    </div>
                  </li>
                )
              })}
            </ul>
          )}
          <p className="mt-3 text-xs text-slate-400">
            Só o dono da carteira muda papéis. Administrador convida e remove pessoas, mas não
            promove ninguém — nem a si mesmo.
          </p>
        </CardContent>
      </Card>
    </div>
  )
}
