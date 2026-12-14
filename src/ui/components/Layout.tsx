import type { Bookmaker, OperationMode } from '@bolt-types/index'
import { bookmakerLabel } from '@bolt-types/houses'
import { BetfairSessionPanel } from './BetfairSessionPanel'
import { BetionalSessionPanel } from './BetionalSessionPanel'
import { Ex96SessionPanel } from './Ex96SessionPanel'
import './Layout.css'

export type NavPage = 'dashboard' | 'strategies' | 'tips' | 'history' | 'logs' | 'settings'

interface LayoutProps {
  bookmaker: Bookmaker
  currentPage: NavPage
  onNavigate: (page: NavPage) => void
  mode: OperationMode
  botRunning: boolean
  onModeChange: (mode: OperationMode) => void
  onBotToggle: () => void
  children: React.ReactNode
}

const NAV_ITEMS: { id: NavPage; label: string; icon: string }[] = [
  { id: 'dashboard', label: 'Dashboard', icon: '◈' },
  { id: 'strategies', label: 'Estratégias', icon: '◎' },
  { id: 'tips', label: 'Gerenciar Dicas', icon: '✦' },
  { id: 'history', label: 'Histórico', icon: '☰' },
  { id: 'logs', label: 'Logs', icon: '▤' },
  { id: 'settings', label: 'Configurações', icon: '⚙' }
]

export function Layout({
  bookmaker,
  currentPage,
  onNavigate,
  mode,
  botRunning,
  onModeChange,
  onBotToggle,
  children
}: LayoutProps) {
  return (
    <div className="bolt-layout">
      <header className="bolt-topbar">
        <div className="bolt-topbar__brand">
          <h1>OpenBot</h1>
          <span className="bolt-topbar__house">
            {bookmakerLabel(bookmaker)}
          </span>
        </div>

        <nav className="bolt-topbar__nav">
          {NAV_ITEMS.map((item) => (
            <button
              key={item.id}
              className={`bolt-topbar__link ${currentPage === item.id ? 'bolt-topbar__link--active' : ''}`}
              onClick={() => onNavigate(item.id)}
            >
              <span className="bolt-topbar__icon">{item.icon}</span>
              {item.label}
            </button>
          ))}
        </nav>

        <div className="bolt-topbar__controls">
          {bookmaker === 'betfair' && <BetfairSessionPanel autoOpen variant="topbar" />}
          {bookmaker === 'betional' && <BetionalSessionPanel />}
          {bookmaker === 'ex96' && <Ex96SessionPanel />}
          <button
            type="button"
            className={`bolt-topbar__bot ${botRunning ? 'bolt-topbar__bot--running' : ''}`}
            onClick={onBotToggle}
            title={botRunning ? 'Parar bot' : 'Iniciar bot'}
          >
            {botRunning ? 'Parar bot' : 'Iniciar bot'}
          </button>
          <div className="bolt-topbar__modes" role="group" aria-label="Modo de operação">
            <button
              type="button"
              className={`bolt-topbar__mode ${mode === 'SIMULATION' ? 'bolt-topbar__mode--simulation' : ''}`}
              onClick={() => onModeChange('SIMULATION')}
            >
              Simulação
            </button>
            <button
              type="button"
              className={`bolt-topbar__mode ${mode === 'REAL' ? 'bolt-topbar__mode--real' : ''}`}
              onClick={() => onModeChange('REAL')}
            >
              Real
            </button>
          </div>
        </div>
      </header>

      <main className="bolt-content">{children}</main>
    </div>
  )
}
