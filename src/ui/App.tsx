import { useEffect, useState } from 'react'
import { DashboardPage } from './pages/DashboardPage'
import { LogsPage } from './pages/LogsPage'
import { HistoryPage } from './pages/HistoryPage'
import { StrategiesPage } from './pages/StrategiesPage'
import { TipsPage } from './pages/TipsPage'
import { SettingsPage } from './pages/SettingsPage'
import { HousePicker } from './pages/HousePicker'
import { Layout, type NavPage } from './components/Layout'
import type { Bookmaker, OperationMode } from '@bolt-types/index'
import { bookmakerLabel, isApiExchange } from '@bolt-types/houses'

export default function App() {
  const [checking, setChecking] = useState(true)
  const [bookmaker, setBookmaker] = useState<Bookmaker | null>(null)
  const [currentPage, setCurrentPage] = useState<NavPage>('dashboard')
  const [mode, setMode] = useState<OperationMode>('SIMULATION')
  const [botRunning, setBotRunning] = useState(false)

  useEffect(() => {
    async function checkSession() {
      try {
        const [currentMode, running] = await Promise.all([
          window.boltAPI.getMode(),
          window.boltAPI.getBotStatus()
        ])
        setMode(currentMode)
        setBotRunning(running)
      } finally {
        setChecking(false)
      }
    }
    checkSession()

    const unsubMode = window.boltAPI.onModeChange((nextMode) => {
      setMode(nextMode)
    })

    return () => {
      unsubMode()
    }
  }, [])

  const handleModeChange = async (newMode: OperationMode) => {
    if (newMode === mode) return
    if (newMode === 'REAL') {
      const confirmed = window.confirm(
        isApiExchange(bookmaker) || bookmaker === 'betional' || bookmaker === 'ex96'
          ? `Você está prestes a ativar o modo REAL na ${bookmakerLabel(bookmaker)}. Confirma?`
          : 'Você está prestes a ativar o modo REAL. Apostas reais serão executadas na Betfair. Confirma?'
      )
      if (!confirmed) return
    }
    const updated = await window.boltAPI.setMode(newMode)
    setMode(updated)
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

  const handleSelectBookmaker = async (next: Bookmaker) => {
    const nextMode = await window.boltAPI.selectBookmaker(next)
    setMode(nextMode)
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
        return <SettingsPage bookmaker={bookmaker} />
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
    >
      {renderPage()}
    </Layout>
  )
}
