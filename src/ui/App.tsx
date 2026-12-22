import { useEffect, useState } from 'react'
import { DashboardPage } from './pages/DashboardPage'
import { LogsPage } from './pages/LogsPage'
import { HistoryPage } from './pages/HistoryPage'
import { StrategiesPage } from './pages/StrategiesPage'
import { TipsPage } from './pages/TipsPage'
import { SettingsPage } from './pages/SettingsPage'
import { HousePicker } from './pages/HousePicker'
import { Layout, type NavPage } from './components/Layout'
import type { Bookmaker, KillSwitchState, OperationMode, RealGateState } from '@bolt-types/index'
import { bookmakerLabel, isApiExchange } from '@bolt-types/houses'

export default function App() {
  const [checking, setChecking] = useState(true)
  const [bookmaker, setBookmaker] = useState<Bookmaker | null>(null)
  const [currentPage, setCurrentPage] = useState<NavPage>('dashboard')
  const [mode, setMode] = useState<OperationMode>('SIMULATION')
  const [botRunning, setBotRunning] = useState(false)
  const [realGate, setRealGate] = useState<RealGateState>({ live: false, mode: 'SIMULATION', operative: false })
  const [killSwitch, setKillSwitch] = useState<KillSwitchState>({ active: false })

  useEffect(() => {
    async function checkSession() {
      try {
        const [currentMode, running, currentKillSwitch, currentGate] = await Promise.all([
          window.boltAPI.getMode(),
          window.boltAPI.getBotStatus(),
          window.boltAPI.getKillSwitch(),
          window.boltAPI.getRealGate()
        ])
        setRealGate(currentGate)
        setMode(currentMode)
        setKillSwitch(currentKillSwitch)
        setBotRunning(running)
      } finally {
        setChecking(false)
      }
    }
    checkSession()

    const unsubMode = window.boltAPI.onModeChange((nextMode) => {
      setMode(nextMode)
    })

    const unsubKillSwitch = window.boltAPI.onKillSwitchChange((state) => {
      setKillSwitch(state)
      if (state.active) setBotRunning(false)
    })

    return () => {
      unsubMode()
      unsubKillSwitch()
    }
  }, [])

  const handleModeChange = async (newMode: OperationMode) => {
    const gate = await window.boltAPI.getRealGate()
    setRealGate(gate)
    // REAL restored from the settings is not operative: choosing it again asks for the confirmation.
    if (newMode === mode && (newMode === 'SIMULATION' || gate.operative)) return
    if (newMode === 'REAL') {
      if (!gate.live) {
        window.alert('LIVE está desativado: nenhuma ordem real pode ser enviada. A ativação fica em Configurações.')
        return
      }
      const confirmed = window.confirm(
        isApiExchange(bookmaker) || bookmaker === 'betional' || bookmaker === 'ex96'
          ? `Você está prestes a ativar o modo REAL na ${bookmakerLabel(bookmaker)}. Confirma?`
          : 'Você está prestes a ativar o modo REAL. Apostas reais serão executadas na Betfair. Confirma?'
      )
      if (!confirmed) return
    } else if (gate.operative) {
      const confirmed = window.confirm(
        'Voltar para a simulação? As ordens reais já abertas continuam na casa e não serão mais canceladas automaticamente ao fim da duração. Confira no site.'
      )
      if (!confirmed) return
    }
    const updated = await window.boltAPI.setMode(newMode, newMode === 'REAL')
    setMode(updated)
    setRealGate(await window.boltAPI.getRealGate())
  }

  const handleBotToggle = async () => {
    try {
      if (botRunning) {
        await window.boltAPI.stopBot()
        setBotRunning(false)
      } else {
        await window.boltAPI.startBot()
        setBotRunning(true)
      }
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err)
      window.alert(message || 'Não foi possível alterar o bot')
      setBotRunning(await window.boltAPI.getBotStatus())
    }
  }

  const handleKillSwitchToggle = async () => {
    try {
      if (!killSwitch.active) {
        const confirmed = window.confirm(
          'Ativar o kill switch? O bot para agora e nenhuma ordem nova ou cancelamento será enviado, nem em simulação. As ordens já abertas na casa continuam abertas: confira no site.'
        )
        if (confirmed) setKillSwitch(await window.boltAPI.activateKillSwitch())
        return
      }
      const uncertain = await window.boltAPI.getUncertainRealOrderCount()
      const confirmed = window.confirm(
        `Desativar o kill switch?\n\nMotivo da ativação: ${killSwitch.record?.detail || killSwitch.record?.reason || 'desconhecido'}\nOrdens REAL com resultado incerto: ${uncertain ?? 'não disponível'}\n\nConfira antes, no site da casa, as ordens abertas ou incertas. O bot continua parado até você iniciá-lo.`
      )
      if (confirmed) {
        setKillSwitch(await window.boltAPI.deactivateKillSwitch(killSwitch.record?.id ?? '', true))
      }
    } catch (err) {
      window.alert(err instanceof Error ? err.message : String(err))
      setKillSwitch(await window.boltAPI.getKillSwitch())
    }
  }

  const handleSelectBookmaker = async (next: Bookmaker) => {
    const nextMode = await window.boltAPI.selectBookmaker(next)
    setMode(nextMode)
    setRealGate(await window.boltAPI.getRealGate())
    setBookmaker(next)
    setBotRunning(await window.boltAPI.getBotStatus())
    setCurrentPage('dashboard')
  }

  if (checking) {
    return (
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', height: '100vh' }}>
        <span style={{ color: 'var(--text-muted)' }}>Iniciando OpenBot...</span>
      </div>
    )
  }

  if (!bookmaker) {
    return <HousePicker onSelect={handleSelectBookmaker} />
  }

  const renderPage = () => {
    switch (currentPage) {
      case 'dashboard':
        return <DashboardPage bookmaker={bookmaker} />
      case 'strategies':
        return <StrategiesPage bookmaker={bookmaker} />
      case 'tips':
        return <TipsPage />
      case 'history':
        return <HistoryPage bookmaker={bookmaker} />
      case 'logs':
        return <LogsPage />
      case 'settings':
        return <SettingsPage bookmaker={bookmaker} realGate={realGate} onRealGateChange={(gate) => {
              setRealGate(gate)
              void window.boltAPI.getBotStatus().then(setBotRunning)
            }} />
      default:
        return <DashboardPage bookmaker={bookmaker} />
    }
  }

  const handleNavigate = (page: NavPage) => {
    setCurrentPage(page)
  }

  return (
    <Layout
      bookmaker={bookmaker}
      currentPage={currentPage}
      onNavigate={handleNavigate}
      mode={mode}
      botRunning={botRunning}
      onModeChange={handleModeChange}
      onBotToggle={handleBotToggle}
      realGate={realGate}
      killSwitch={killSwitch}
      onKillSwitchToggle={() => void handleKillSwitchToggle()}
    >
      {renderPage()}
    </Layout>
  )
}
