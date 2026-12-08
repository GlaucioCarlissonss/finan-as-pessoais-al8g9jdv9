/* Chat de dúvidas da tela em que a pessoa está.
 *
 * Pedido do dono (08/12/2026). A tela manda o slug; o backend responde só com a
 * base daquela tela (coleção ajuda_telas) — a rota é /backend/v1/ajuda/perguntar.
 *
 * Sem pergunta, a rota devolve a lista das perguntas-chave: é o que aparece ao
 * abrir, para a pessoa reconhecer a dúvida dela em vez de digitar do zero.
 *
 * AJUSTE DE 08/12 (ordem do dono): "queria que ficasse só a bolinha ali com a
 * interrogação mesmo, sem o nome". O botão flutuante era uma pílula com o texto
 * "Dúvidas desta tela", que cobria conteúdo da tela no celular. Agora é um
 * círculo de 44 px só com o "?", com o nome acessível no aria-label (leitor de
 * tela continua ouvindo; quem enxerga vê só o ícone).
 *
 * CORREÇÃO DE 08/12 (revisão da v0.0.153): em /lancamentos existe o botão
 * flutuante "+" (FabNovo: 56 px em bottom-20 right-4, z-30) e este "?" (44 px,
 * mesmo canto, z-40) ficava EXATAMENTE por cima dele. Medido em 390 px de
 * largura: FAB 318–374 × 708–764, dúvidas 330–374 × 720–764 — o centro do "+"
 * respondia "Dúvidas". Onde existe FAB, o "?" sobe para bottom 148 px
 * (80 do FAB + 56 de altura + 12 de folga).
 */
import { useEffect, useRef, useState } from 'react'
import { useLocation } from 'react-router-dom'
import pb from '@/lib/pocketbase/client'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { cn } from '@/lib/utils'
import { CircleHelp, Loader2, Send, X } from 'lucide-react'

/** Rota -> slug da base de ajuda. Mantém o nome da tela igual ao do menu. */
const SLUG_POR_ROTA: Record<string, { slug: string; nome: string }> = {
  '/': { slug: 'inicio', nome: 'Início' },
  '/lancamentos': { slug: 'lancamentos', nome: 'Lançamentos' },
  '/contas': { slug: 'contas', nome: 'Contas' },
  '/cartoes': { slug: 'cartoes', nome: 'Cartões' },
  '/categorias': { slug: 'categorias', nome: 'Categorias' },
  '/orcamentos': { slug: 'orcamentos', nome: 'Orçamentos' },
  '/objetivos': { slug: 'objetivos', nome: 'Objetivos' },
  '/recorrentes': { slug: 'recorrentes', nome: 'Recorrentes' },
  '/relatorios': { slug: 'relatorios', nome: 'Relatórios' },
  '/dashboard-financeiro': { slug: 'dashboard-financeiro', nome: 'Dashboard Financeiro' },
  '/configuracoes': { slug: 'configuracoes', nome: 'Configurações' },
  '/whatsapp': { slug: 'whatsapp', nome: 'WhatsApp' },
  '/ajuda': { slug: 'ajuda', nome: 'Central de Ajuda' },
}

/** Rotas onde o FabNovo (botão "+") ocupa o canto inferior direito. */
const ROTAS_COM_FAB = new Set(['/lancamentos'])

type Pergunta = { pergunta: string; resposta: string }
type Fala = { de: 'voce' | 'bot'; texto: string; sugestao?: string }

type Resposta = {
  ok?: boolean
  tela_nome?: string
  versao_sistema?: string
  resposta?: string
  sugestao?: string
  perguntas?: Pergunta[]
  fonte?: string
  erro?: string
}

export function ChatAjuda() {
  const { pathname } = useLocation()
  const tela = SLUG_POR_ROTA[pathname] || { slug: 'geral', nome: 'Geral' }
  const [aberto, setAberto] = useState(false)
  const [perguntas, setPerguntas] = useState<Pergunta[]>([])
  const [falas, setFalas] = useState<Fala[]>([])
  const [texto, setTexto] = useState('')
  const [carregando, setCarregando] = useState(false)
  const [erro, setErro] = useState('')
  const fimRef = useRef<HTMLDivElement>(null)

  /* Abriu: busca a lista de perguntas da tela corrente. */
  useEffect(() => {
    if (!aberto) return
    let vivo = true
    setCarregando(true)
    setErro('')
    setFalas([])
    ;(async () => {
      try {
        const d = (await pb.send('/backend/v1/ajuda/perguntar', {
          method: 'POST',
          body: { tela: tela.slug, pergunta: '' },
        })) as Resposta
        if (!vivo) return
        setPerguntas(d.perguntas || [])
      } catch (e) {
        if (!vivo) return
        setErro('Não consegui carregar as perguntas desta tela.')
      } finally {
        if (vivo) setCarregando(false)
      }
    })()
    return () => {
      vivo = false
    }
  }, [aberto, tela.slug])

  useEffect(() => {
    fimRef.current?.scrollIntoView({ block: 'nearest' })
  }, [falas, carregando])

  async function perguntar(p: string) {
    const q = p.trim()
    if (!q || carregando) return
    setTexto('')
    setFalas((f) => [...f, { de: 'voce', texto: q }])
    setCarregando(true)
    setErro('')
    try {
      const d = (await pb.send('/backend/v1/ajuda/perguntar', {
        method: 'POST',
        body: { tela: tela.slug, pergunta: q },
      })) as Resposta
      setFalas((f) => [
        ...f,
        { de: 'bot', texto: d.resposta || 'Sem resposta.', sugestao: d.sugestao },
      ])
    } catch {
      setFalas((f) => [
        ...f,
        {
          de: 'bot',
          texto: 'Não consegui responder agora. Tente de novo em instantes.',
        },
      ])
    } finally {
      setCarregando(false)
    }
  }

  /* Onde o FAB existe, o "?" sobe; senão os dois caem no mesmo pixel. */
  const acimaDoFab = ROTAS_COM_FAB.has(pathname)

  return (
    <>
      {/* Bolinha só com o "?" — sem texto visível (ordem do dono, 08/12). */}
      <button
        type="button"
        onClick={() => setAberto((v) => !v)}
        aria-expanded={aberto}
        aria-label={aberto ? 'Fechar dúvidas desta tela' : `Dúvidas sobre a tela ${tela.nome}`}
        title={`Dúvidas sobre ${tela.nome}`}
        className={cn(
          'fixed right-4 z-40 grid size-11 place-items-center rounded-full bg-[#1E2A4A] text-white shadow-lg transition-colors hover:bg-[#141C33] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#4A7EB5] focus-visible:ring-offset-2 md:bottom-6',
          acimaDoFab ? 'bottom-[9.25rem]' : 'bottom-20',
          aberto && 'hidden',
        )}
      >
        <CircleHelp aria-hidden="true" className="size-5" />
      </button>

      {aberto && (
        <div
          role="dialog"
          aria-label={`Dúvidas sobre ${tela.nome}`}
          className="fixed inset-x-3 bottom-20 z-50 flex max-h-[70dvh] flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl md:inset-x-auto md:bottom-6 md:right-6 md:w-96"
        >
          <div className="flex items-start justify-between gap-2 border-b border-slate-100 bg-[#F4F5F7] px-4 py-3">
            <div className="min-w-0">
              <p className="truncate text-sm font-bold text-[#1E2A4A]">Dúvidas · {tela.nome}</p>
              <p className="text-xs text-slate-500">Responde só sobre esta tela</p>
            </div>
            <Button
              type="button"
              variant="ghost"
              size="icon"
              className="size-8 shrink-0"
              aria-label="Fechar"
              onClick={() => setAberto(false)}
            >
              <X aria-hidden="true" className="size-4" />
            </Button>
          </div>

          <div className="min-h-0 flex-1 space-y-3 overflow-y-auto px-4 py-3">
            {falas.length === 0 && (
              <>
                <p className="text-sm text-slate-600">Perguntas mais comuns desta tela:</p>
                {carregando && (
                  <p className="flex items-center gap-2 text-sm text-slate-500">
                    <Loader2 aria-hidden="true" className="size-4 animate-spin" /> Carregando…
                  </p>
                )}
                {erro && <p className="text-sm text-rose-600">{erro}</p>}
                <ul role="list" className="space-y-1.5">
                  {perguntas.map((p) => (
                    <li key={p.pergunta}>
                      <button
                        type="button"
                        onClick={() => void perguntar(p.pergunta)}
                        className="w-full rounded-lg border border-slate-200 px-3 py-2 text-left text-sm text-slate-700 hover:border-[#4A7EB5] hover:bg-[#EEF3FA] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                      >
                        {p.pergunta}
                      </button>
                    </li>
                  ))}
                </ul>
                {!carregando && perguntas.length === 0 && !erro && (
                  <p className="text-sm text-slate-500">
                    Nenhuma pergunta cadastrada para esta tela ainda. Escreva a sua dúvida abaixo.
                  </p>
                )}
              </>
            )}

            {falas.map((f, i) => (
              <div
                key={i}
                className={cn(
                  'rounded-xl px-3 py-2 text-sm',
                  f.de === 'voce'
                    ? 'ml-8 bg-[#1E2A4A] text-white'
                    : 'mr-4 border border-slate-200 bg-slate-50 text-slate-800',
                )}
              >
                <p className="whitespace-pre-line">{f.texto}</p>
                {f.sugestao && (
                  <button
                    type="button"
                    onClick={() => void perguntar(f.sugestao as string)}
                    className="mt-1.5 text-xs font-medium text-[#2F4676] underline underline-offset-2"
                  >
                    {f.sugestao}
                  </button>
                )}
              </div>
            ))}

            {carregando && falas.length > 0 && (
              <p className="flex items-center gap-2 text-xs text-slate-500">
                <Loader2 aria-hidden="true" className="size-3.5 animate-spin" /> pensando…
              </p>
            )}
            <div ref={fimRef} />
          </div>

          <form
            className="flex items-center gap-2 border-t border-slate-100 px-3 py-2.5"
            onSubmit={(ev) => {
              ev.preventDefault()
              void perguntar(texto)
            }}
          >
            <Input
              value={texto}
              onChange={(e) => setTexto(e.target.value)}
              placeholder="Escreva sua dúvida…"
              aria-label="Sua dúvida"
              maxLength={500}
              className="h-10"
            />
            <Button
              type="submit"
              size="icon"
              aria-label="Enviar pergunta"
              disabled={carregando || !texto.trim()}
              className="size-10 shrink-0 bg-[#1E2A4A] hover:bg-[#141C33]"
            >
              <Send aria-hidden="true" className="size-4" />
            </Button>
          </form>
        </div>
      )}
    </>
  )
}
