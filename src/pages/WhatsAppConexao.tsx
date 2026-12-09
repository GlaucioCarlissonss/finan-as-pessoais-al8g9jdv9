/* Página WhatsApp do Meu Bolso — conectar e desconectar o número.
   Pedido do dono (07/12/2026): a ferramenta de finanças não tinha local de
   conectar/desconectar WhatsApp, e o número terminado em 3990 deixou de
   funcionar. Esta tela mostra o estado real da instância (Evolution), permite
   conectar pelo QR e desconectar com ciência do que se perde.
 *
 * PILHA DE PAINÉIS (ordem do dono, 09/12/2026): esta tela também entra na pilha
 * única. O card "Conexão do número" — o único card com informação — abre a FICHA
 * do número na camada 1 (instância, número, estado, o que está valendo). De
 * dentro da ficha, "Conectar WhatsApp" e "Desconectar" abrem a camada 2 (QR e
 * ciência), e fechar volta para a ficha, não para o topo da página.
 *
 * AS ROTAS NÃO MUDARAM: /backend/v1/whatsapp/conexao,
 * /backend/v1/whatsapp/conexao/conectar e /backend/v1/whatsapp/conexao/desconectar
 * continuam com o mesmo método e o mesmo corpo de antes. Isto aqui é só camada
 * de apresentação.
 */
import { useEffect, useState } from 'react'
import {
  Check,
  ChevronRight,
  Loader2,
  MessageCircle,
  QrCode,
  RefreshCw,
  TriangleAlert,
  Unplug,
} from 'lucide-react'
import pb from '@/lib/pocketbase/client'
import { Camada } from '@/components/Camada'
import { CamadaDetalhe, type Campo } from '@/components/CamadaDetalhe'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { cn } from '@/lib/utils'

type Estado = 'carregando' | 'conectado' | 'desconectado' | 'conectando' | 'nao_configurado'

interface RespostaConexao {
  ok?: boolean
  configurado?: boolean
  estado?: string
  instancia?: string
  numero?: string
  mensagem?: string
}

const rotulo: Record<Estado, string> = {
  carregando: 'Verificando…',
  conectado: 'Conectado',
  desconectado: 'Desconectado',
  conectando: 'Conectando…',
  nao_configurado: 'Não configurado',
}

const cor: Record<Estado, string> = {
  carregando: 'bg-slate-100 text-slate-600 border-slate-300',
  conectado: 'bg-emerald-100 text-emerald-800 border-emerald-300',
  desconectado: 'bg-rose-100 text-rose-800 border-rose-300',
  conectando: 'bg-amber-100 text-amber-800 border-amber-300',
  nao_configurado: 'bg-amber-50 text-amber-800 border-amber-300',
}

const formatarNumero = (n?: string) => {
  const d = (n || '').replace(/\D/g, '')
  if (d.length < 12) return n || '—'
  return `+${d.slice(0, 2)} (${d.slice(2, 4)}) ${d.slice(4, 9)}-${d.slice(9)}`
}

export default function WhatsAppConexao() {
  const [estado, setEstado] = useState<Estado>('carregando')
  const [instancia, setInstancia] = useState('')
  const [numero, setNumero] = useState('')
  const [detalhe, setDetalhe] = useState('')
  const [modalQr, setModalQr] = useState(false)
  const [qr, setQr] = useState('')
  const [carregandoQr, setCarregandoQr] = useState(false)
  const [erroQr, setErroQr] = useState('')
  const [modalDesconectar, setModalDesconectar] = useState(false)
  const [desconectando, setDesconectando] = useState(false)
  const [ciencia, setCiencia] = useState(false)
  /* Camada 1 da pilha: a ficha do número. */
  const [verFicha, setVerFicha] = useState(false)
  const [verificando, setVerificando] = useState(false)

  const carregar = async () => {
    try {
      const d = (await pb.send('/backend/v1/whatsapp/conexao', {
        method: 'GET',
      })) as RespostaConexao
      setInstancia(d.instancia || '')
      setNumero(d.numero || '')
      setDetalhe(d.mensagem || '')
      if (d.configurado === false) setEstado('nao_configurado')
      else if (d.estado === 'connected') setEstado('conectado')
      else if (d.estado === 'connecting') setEstado('conectando')
      else setEstado('desconectado')
    } catch {
      setEstado('desconectado')
      setDetalhe('Sem comunicação com o servidor.')
    }
  }

  useEffect(() => {
    void carregar()
  }, [])

  // Enquanto o QR está aberto, confere o estado até conectar.
  useEffect(() => {
    if (!modalQr) return
    const t = window.setInterval(() => {
      void carregar()
    }, 4000)
    return () => window.clearInterval(t)
  }, [modalQr])

  useEffect(() => {
    if (modalQr && estado === 'conectado') setQr('')
  }, [modalQr, estado])

  const abrirQr = async () => {
    setModalQr(true)
    setErroQr('')
    setQr('')
    setCarregandoQr(true)
    try {
      const d = (await pb.send('/backend/v1/whatsapp/conexao/conectar', {
        method: 'POST',
      })) as { ok?: boolean; qrBase64?: string; mensagem?: string }
      if (!d.ok || !d.qrBase64) {
        setErroQr(d.mensagem || 'A Evolution não devolveu o QR Code agora.')
      } else {
        setQr(d.qrBase64)
      }
    } catch {
      setErroQr('Sem comunicação com o servidor ao gerar o QR.')
    } finally {
      setCarregandoQr(false)
    }
  }

  const desconectar = async () => {
    setDesconectando(true)
    try {
      const d = (await pb.send('/backend/v1/whatsapp/conexao/desconectar', {
        method: 'POST',
      })) as { ok?: boolean; detalhe?: string; erro?: string }
      setDetalhe(d.detalhe || d.erro || '')
      setModalDesconectar(false)
      setCiencia(false)
      await carregar()
    } catch {
      setDetalhe('Falha ao desconectar.')
    } finally {
      setDesconectando(false)
    }
  }

  async function atualizarEstado() {
    setVerificando(true)
    try {
      await carregar()
    } finally {
      setVerificando(false)
    }
  }

  const camposDaFicha: Campo[] = [
    {
      rotulo: 'Número',
      valor: numero ? formatarNumero(numero) : 'Nenhum número identificado',
    },
    { rotulo: 'Instância', valor: instancia || '—' },
    {
      rotulo: 'Estado',
      valor: (
        <span className={cn('rounded-full border px-2 py-0.5 text-xs font-semibold', cor[estado])}>
          {rotulo[estado]}
        </span>
      ),
    },
    {
      rotulo: 'O que está valendo',
      valor: detalhe || 'A conexão está respondendo normalmente.',
    },
    {
      rotulo: 'Conferir de novo',
      valor: 'Consultar o estado agora no servidor',
      onClick: () => void atualizarEstado(),
      rotuloAbrir: 'Atualizar o estado da conexão',
    },
    estado === 'conectado'
      ? {
          rotulo: 'Desconectar',
          valor: 'Pare de transformar mensagens em lançamentos',
          onClick: () => setModalDesconectar(true),
          rotuloAbrir: 'Desconectar o WhatsApp',
        }
      : {
          rotulo: 'Conectar WhatsApp',
          valor: 'Ler o QR Code com o celular deste número',
          onClick: () => void abrirQr(),
          rotuloAbrir: 'Conectar o WhatsApp pelo QR Code',
        },
  ]

  return (
    <div className="mx-auto max-w-3xl space-y-6 p-4 sm:p-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-[#1E2A4A]">WhatsApp</h1>
        <p className="mt-1 text-sm text-slate-500">
          Conecte o número que registra seus lançamentos. É por ele que você manda “padaria 32,50”
          do próprio celular e o lançamento aparece aqui.
        </p>
      </div>

      <Card>
        <CardHeader>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <span className="flex size-10 items-center justify-center rounded-full bg-emerald-50 text-emerald-700">
                <MessageCircle className="size-5" aria-hidden />
              </span>
              <div>
                <CardTitle className="text-base">Conexão do número</CardTitle>
                <CardDescription>
                  {numero ? formatarNumero(numero) : 'Nenhum número identificado'}
                  {instancia ? ` · ${instancia}` : ''}
                </CardDescription>
              </div>
            </div>
            <span
              className={cn(
                'inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-semibold',
                cor[estado],
              )}
            >
              <span
                className={cn('size-1.5 rounded-full', {
                  'bg-emerald-600': estado === 'conectado',
                  'bg-rose-600': estado === 'desconectado',
                  'bg-amber-500 animate-pulse': estado === 'conectando' || estado === 'carregando',
                  'bg-slate-400': estado === 'nao_configurado',
                })}
                aria-hidden
              />
              {rotulo[estado]}
            </span>
          </div>
        </CardHeader>
        <CardContent className="space-y-4">
          {estado === 'nao_configurado' && (
            <div className="flex gap-2 rounded-lg border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900">
              <TriangleAlert className="size-4 shrink-0" aria-hidden />
              <p>{detalhe || 'A integração não está configurada nos segredos do app.'}</p>
            </div>
          )}

          {/* O card abre a ficha na pilha (camada 1). Os botões de ação ficam
              fora do botão; a ficha repete as mesmas ações. */}
          <button
            type="button"
            onClick={() => setVerFicha(true)}
            aria-label="Ver os detalhes da conexão do WhatsApp"
            aria-haspopup="dialog"
            className="flex w-full items-center gap-2 rounded-lg border border-slate-200 px-3 py-2 text-left hover:bg-slate-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            <div className="min-w-0 flex-1">
              <p className="text-xs font-medium text-slate-500">Detalhes da conexão</p>
              <p className="truncate text-sm text-slate-700">
                {estado === 'conectado'
                  ? 'Número conectado · mensagens viram lançamentos'
                  : 'Número sem conexão ativa · toque para ver o estado e conectar'}
              </p>
            </div>
            <ChevronRight aria-hidden="true" className="size-4 shrink-0 text-slate-300" />
          </button>

          {estado === 'conectado' ? (
            <div className="flex flex-wrap items-center gap-2">
              <Button variant="outline" onClick={() => void atualizarEstado()} className="gap-1.5">
                <RefreshCw className="size-4" aria-hidden /> Atualizar estado
              </Button>
              <Button
                variant="outline"
                onClick={() => setModalDesconectar(true)}
                className="gap-1.5 text-rose-700 hover:text-rose-800"
              >
                <Unplug className="size-4" aria-hidden /> Desconectar
              </Button>
            </div>
          ) : (
            <Button
              onClick={() => void abrirQr()}
              className="gap-1.5 bg-[#1E2A4A] hover:bg-[#141C33]"
              disabled={carregandoQr}
            >
              {carregandoQr ? (
                <Loader2 className="size-4 animate-spin" aria-hidden />
              ) : (
                <QrCode className="size-4" aria-hidden />
              )}
              Conectar WhatsApp
            </Button>
          )}

          <p className="text-xs text-slate-500">
            Mensagens enviadas para você ou por você no próprio celular viram lançamentos apenas
            quando o texto começa com <strong>registre</strong>, <strong>lance</strong>,{' '}
            <strong>anote</strong>, <strong>gastei</strong>, <strong>paguei</strong>,{' '}
            <strong>comprei</strong> ou <strong>recebi</strong>.
          </p>
        </CardContent>
      </Card>

      {/* Camada 1: a ficha da conexão. */}
      <CamadaDetalhe
        aberta={verFicha}
        titulo="Conexão do WhatsApp"
        subtitulo={numero ? formatarNumero(numero) : 'Sem número identificado'}
        destaque={
          <div className="flex items-center gap-3">
            <span
              className={cn(
                'flex size-11 items-center justify-center rounded-full',
                estado === 'conectado'
                  ? 'bg-emerald-100 text-emerald-700'
                  : 'bg-slate-100 text-slate-500',
              )}
            >
              <MessageCircle className="size-5" aria-hidden />
            </span>
            <div className="min-w-0">
              <p className="text-base font-semibold text-slate-900">{rotulo[estado]}</p>
              <p className="text-xs text-slate-500">
                {numero ? formatarNumero(numero) : 'Nenhum número identificado'}
                {instancia ? ` · ${instancia}` : ''}
              </p>
            </div>
          </div>
        }
        campos={camposDaFicha}
        nota="O estado vem do servidor de conexão a cada consulta; nada aqui é estimado."
        onFechar={() => setVerFicha(false)}
      />

      {/* Camada 2a: o QR Code. */}
      {modalQr && (
        <Camada
          profundidade={2}
          titulo={`Conectar ${instancia || 'WhatsApp'}`}
          subtitulo="Aparelhos conectados → Conectar aparelho → aponte a câmera"
          rotuloVoltar="Voltar para a conexão"
          onFechar={() => setModalQr(false)}
          className="sm:max-w-md"
        >
          {estado === 'conectado' ? (
            <div className="flex flex-col items-center gap-2 py-6 text-center">
              <span className="flex size-14 items-center justify-center rounded-full bg-emerald-100 text-emerald-700">
                <Check className="size-7" aria-hidden />
              </span>
              <p className="font-bold text-[#2F4676]">WhatsApp conectado!</p>
            </div>
          ) : (
            <div className="flex flex-col items-center gap-3">
              <div className="flex size-56 items-center justify-center overflow-hidden rounded-xl bg-[#1E2A4A]">
                {carregandoQr ? (
                  <Loader2 className="size-8 animate-spin text-[#E5C05B]" aria-hidden />
                ) : qr ? (
                  <img
                    src={qr}
                    alt="QR Code do WhatsApp"
                    className="size-full bg-white object-contain p-2"
                  />
                ) : (
                  <p className="px-4 text-center text-xs text-slate-300">
                    {erroQr || 'Aguardando o QR Code…'}
                  </p>
                )}
              </div>
              <Button
                variant="outline"
                size="sm"
                onClick={() => void abrirQr()}
                className="gap-1.5"
              >
                <RefreshCw className="size-3.5" aria-hidden /> Gerar novo QR Code
              </Button>
            </div>
          )}
        </Camada>
      )}

      {/* Camada 2b: desconectar — pede ciência. */}
      {modalDesconectar && (
        <Camada
          profundidade={2}
          titulo="Desconectar o WhatsApp"
          subtitulo="Ao desconectar, isto deixa de funcionar:"
          rotuloVoltar="Voltar para a conexão"
          onFechar={() => setModalDesconectar(false)}
          className="sm:max-w-md"
          rodape={
            <div className="flex justify-end gap-2">
              <Button variant="outline" onClick={() => setModalDesconectar(false)}>
                Cancelar
              </Button>
              <Button
                onClick={() => void desconectar()}
                disabled={!ciencia || desconectando}
                className="gap-1.5 bg-rose-600 hover:bg-rose-700"
              >
                {desconectando ? <Loader2 className="size-4 animate-spin" aria-hidden /> : null}
                Desconectar
              </Button>
            </div>
          }
        >
          <ul className="space-y-1.5 text-sm text-slate-600" role="list">
            <li>• Nenhuma mensagem será transformada em lançamento</li>
            <li>• Você perde as confirmações no WhatsApp até reconectar</li>
            <li>• Para voltar, será preciso ler o QR Code de novo com o celular</li>
          </ul>
          <label className="mt-3 flex items-start gap-2 text-sm text-slate-700">
            <input
              type="checkbox"
              checked={ciencia}
              onChange={(e) => setCiencia(e.target.checked)}
              className="mt-0.5 size-4"
            />
            <span>Estou ciente e quero desconectar.</span>
          </label>
        </Camada>
      )}
    </div>
  )
}
