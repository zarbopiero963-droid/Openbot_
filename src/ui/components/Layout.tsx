import type { Bookmaker, KillSwitchState, OperationMode, RealGateState } from '@bolt-types/index'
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
  realGate: RealGateState
  killSwitch: KillSwitchState
  onKillSwitchToggle: () => void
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
  realGate,
  killSwitch,
  onKillSwitchToggle,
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
            disabled={killSwitch.active && !botRunning}
            title={killSwitch.active ? 'Kill switch ativo' : botRunning ? 'Parar bot' : 'Iniciar bot'}
          >
            {botRunning ? 'Parar bot' : 'Iniciar bot'}
          </button>
          <button
            type="button"
            className={`bolt-topbar__kill ${killSwitch.active ? 'bolt-topbar__kill--active' : ''}`}
            onClick={onKillSwitchToggle}
            aria-pressed={killSwitch.active}
            title="Bloqueia todas as ordens e cancelamentos"
          >
            {killSwitch.active ? 'Desativar kill switch' : 'Kill switch'}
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
              disabled={killSwitch.active && !realGate.operative}
              title={realGate.live ? undefined : 'LIVE desativado em Configurações'}
            >
              Real
            </button>
          </div>
        </div>
      </header>

      {killSwitch.active && (
        <div className="bolt-kill-banner" role="alert">
          <strong>Kill switch ativo</strong> — nenhuma ordem ou cancelamento é enviado.{' '}
          {killSwitch.record?.detail || killSwitch.record?.reason}
        </div>
      )}

      {mode === 'REAL' && !realGate.operative && (
        <div className="bolt-kill-banner" role="status">
          <strong>REAL não operativo</strong> — nenhuma ordem real é enviada
          {realGate.live ? ' até você confirmar o modo Real.' : ': o LIVE está desativado.'} As ordens já enviadas são apenas consultadas.
        </div>
      )}

      <main className="bolt-content">{children}</main>
    </div>
  )
}
