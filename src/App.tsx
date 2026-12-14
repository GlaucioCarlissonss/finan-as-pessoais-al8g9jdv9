/* App: provedores, rotas e proteção por login. */
import { useState } from 'react'
import type { Lancamento } from '@/lib/dados'
import { BrowserRouter, Route, Routes } from 'react-router-dom'
import { ProvedorAuth, useAuth } from '@/hooks/useAuth'
import { useDados } from '@/hooks/useDados'
import { mesAtual } from '@/lib/format'
import { AppLayout } from '@/components/AppLayout'
import Auth from '@/pages/Auth'
import Dashboard from '@/pages/Dashboard'
import Lancamentos from '@/pages/Lancamentos'
import Contas from '@/pages/Contas'
import Cartoes from '@/pages/Cartoes'
import Categorias from '@/pages/Categorias'
import Orcamentos from '@/pages/Orcamentos'
import Objetivos from '@/pages/Objetivos'
import Relatorios from '@/pages/Relatorios'
import DashboardFinanceiro from '@/pages/DashboardFinanceiro'
import Configuracoes from '@/pages/Configuracoes'
import CentralAjuda from '@/pages/CentralAjuda'
import Recorrentes from '@/pages/Recorrentes'
import WhatsAppConexao from '@/pages/WhatsAppConexao'
import Compartilhar from '@/pages/Compartilhar'
import Logs from '@/pages/Logs'
import NotFound from '@/pages/NotFound'
import { ModalLancamento } from '@/components/ModalLancamento'
import { SpinnerCentral } from '@/components/SpinnerCentral'
import { Toaster } from '@/components/ui/toaster'

type PropsTela = {
  dados: ReturnType<typeof useDados>
  mes: string
  onMes: (m: string) => void
  onNovo: () => void
  onEditar: (l: Lancamento) => void
  /* Falso para carteira compartilhada em que a pessoa só lê (visualizador).
     Não é a regra — a regra é a da coleção; isto só esconde o botão. */
  podeEditar: boolean
}

function AppInterno() {
  const { usuario, carregandoSessao } = useAuth()
  const dados = useDados(usuario?.id)
  const [mes, setMes] = useState(mesAtual())
  const [modalAberto, setModalAberto] = useState(false)
  const [editando, setEditando] = useState<Lancamento | null>(null)

  if (carregandoSessao) return <SpinnerCentral rotulo="Carregando…" />
  if (!usuario) return <Auth />
  if (dados.carregando) return <SpinnerCentral rotulo="Carregando seus dados…" />

  const abrirNovo = () => {
    setEditando(null)
    setModalAberto(true)
  }
  const abrirEdicao = (l: Lancamento) => {
    setEditando(l)
    setModalAberto(true)
  }

  const propsTela: PropsTela = {
    dados,
    mes,
    onMes: setMes,
    onNovo: abrirNovo,
    onEditar: abrirEdicao,
    podeEditar: true,
  }

  return (
    <>
      <Routes>
        <Route element={<AppLayout mes={mes} onMes={setMes} onNovo={abrirNovo} />}>
          <Route
            path="/"
            element={<Dashboard dados={dados} mes={mes} onMes={setMes} onEditar={abrirEdicao} />}
          />
          <Route path="/lancamentos" element={<Lancamentos {...propsTela} />} />
          <Route path="/contas" element={<Contas dados={dados} />} />
          <Route path="/cartoes" element={<Cartoes dados={dados} mes={mes} onMes={setMes} />} />
          <Route path="/categorias" element={<Categorias dados={dados} />} />
          <Route
            path="/orcamentos"
            element={<Orcamentos dados={dados} mes={mes} onMes={setMes} />}
          />
          <Route path="/objetivos" element={<Objetivos dados={dados} />} />
          <Route
            path="/recorrentes"
            element={
              <Recorrentes
                categorias={dados.categorias}
                contas={dados.contas}
                cartoes={dados.cartoes}
                lancamentos={dados.lancamentos}
                onSalvo={dados.recarregar}
              />
            }
          />
          <Route
            path="/relatorios"
            element={<Relatorios dados={dados} mes={mes} onMes={setMes} />}
          />
          <Route path="/dashboard-financeiro" element={<DashboardFinanceiro />} />
          <Route path="/compartilhar" element={<Compartilhar />} />
          <Route path="/logs" element={<Logs />} />
          <Route path="/configuracoes" element={<Configuracoes />} />
          <Route path="/ajuda" element={<CentralAjuda />} />
          <Route path="/whatsapp" element={<WhatsAppConexao />} />
          <Route path="*" element={<NotFound />} />
        </Route>
      </Routes>
      <ModalLancamento
        aberto={modalAberto}
        onAberto={setModalAberto}
        categorias={dados.categorias}
        contas={dados.contas}
        cartoes={dados.cartoes}
        original={editando}
        lancamentos={dados.lancamentos}
        onSalvo={dados.recarregar}
      />
      <Toaster />
    </>
  )
}

export default function App() {
  return (
    <ProvedorAuth>
      <BrowserRouter>
        <AppInterno />
      </BrowserRouter>
    </ProvedorAuth>
  )
}
