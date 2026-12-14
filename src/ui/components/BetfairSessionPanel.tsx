import { useCallback, useEffect, useState } from 'react'
import type { BetfairBrowserStatus } from '@bolt-types/index'
import '../pages/BetfairPage.css'
import './BetfairSessionPanel.css'

const STATUS_LABELS: Record<BetfairBrowserStatus['status'], string> = {
  connected: 'Conectado',
  connecting: 'Conectando...',
  disconnected: 'Desconectado',
  expired: 'Sessão expirada',
  error: 'Erro'
}

interface BetfairSessionPanelProps {
  autoOpen?: boolean
  compact?: boolean
  variant?: 'panel' | 'topbar'
}

export function BetfairSessionPanel({
  autoOpen = true,
  compact = true,
  variant = 'panel'
}: BetfairSessionPanelProps) {
  const [status, setStatus] = useState<BetfairBrowserStatus | null>(null)
  const [loading, setLoading] = useState(false)
  const [loginError, setLoginError] = useState<string | null>(null)
  const [needsTwoFactor, setNeedsTwoFactor] = useState(false)

  const loadStatus = useCallback(async () => {
    const current = await window.boltAPI.getBetfairStatus()
    setStatus(current)
    return current
  }, [])

  useEffect(() => {
    const unsub = window.boltAPI.onBetfairStatus((newStatus) => {
      setStatus(newStatus)
    })
    return unsub
  }, [])

  useEffect(() => {
    let cancelled = false

    async function boot() {
      await loadStatus()
      if (!autoOpen || cancelled) return
      await window.boltAPI.checkBetfairSession()
      if (!cancelled) await loadStatus()
    }

    void boot()
    return () => {
      cancelled = true
    }
  }, [autoOpen, loadStatus])

  const handleOpenBrowser = async () => {
    setLoading(true)
    setLoginError(null)
    try {
      const result = await window.boltAPI.openBetfairBrowser()
      setStatus(result)
    } finally {
      setLoading(false)
    }
  }

  const handleBrowserLogin = async () => {
    setLoading(true)
    setLoginError(null)
    try {
      const result = await window.boltAPI.loginBetfair()
      if (result.success) {
        setNeedsTwoFactor(false)
        await loadStatus()
      } else {
        setNeedsTwoFactor(Boolean(result.requiresTwoFactor))
        setLoginError(result.error ?? 'Falha no login Betfair')
      }
    } finally {
      setLoading(false)
    }
  }

  const handleCheckSession = async () => {
    setLoading(true)
    try {
      await window.boltAPI.checkBetfairSession()
      await loadStatus()
    } finally {
      setLoading(false)
    }
  }

  const handleDisconnect = async () => {
    const confirmed = window.confirm('Isso irá limpar a sessão Betfair neste dispositivo.')
    if (!confirmed) return

    setLoading(true)
    try {
      await window.boltAPI.disconnectBetfair()
      setLoginError(null)
      setNeedsTwoFactor(false)
      await loadStatus()
    } finally {
      setLoading(false)
    }
  }

  const currentStatus = status?.status ?? 'disconnected'
  const isConnected = currentStatus === 'connected'
  const needsLogin = !isConnected

  const hint = [
    'Login, cookies e localização acontecem no Google Chrome. O bot só usa a sessão depois que o Chrome confirmar o acesso.',
    needsTwoFactor ? 'Complete o 2FA no Chrome e clique em Verificar.' : '',
    loginError,
    status?.error ? `Erro: ${status.error}` : ''
  ]
    .filter(Boolean)
    .join(' ')

  return (
    <div
      className={`bolt-session-panel ${compact ? 'bolt-session-panel--compact' : ''} ${
        variant === 'topbar' ? 'bolt-session-panel--topbar' : ''
      }`}
      title={variant === 'topbar' ? hint : undefined}
    >
      <div className="bolt-session-panel__toolbar">
        <div className="bolt-betfair__status">
          <span className={`bolt-betfair__status-dot bolt-betfair__status-dot--${currentStatus}`} />
          <span>
            Betfair: <strong>{STATUS_LABELS[currentStatus]}</strong>
          </span>
        </div>
        <div className="bolt-session-panel__actions">
          {needsLogin && (
            <button
              type="button"
              className="bolt-betfair__btn bolt-betfair__btn--primary"
              onClick={handleBrowserLogin}
              disabled={loading}
            >
              {loading ? 'Entrando...' : 'Fazer login'}
            </button>
          )}
          <button
            type="button"
            className="bolt-betfair__btn"
            onClick={handleOpenBrowser}
            disabled={loading}
          >
            Abrir Chrome
          </button>
          <button
            type="button"
            className="bolt-betfair__btn"
            onClick={handleCheckSession}
            disabled={loading}
          >
            Verificar
          </button>
          <button
            type="button"
            className="bolt-betfair__btn bolt-betfair__btn--danger"
            onClick={handleDisconnect}
            disabled={loading}
          >
            Sair
          </button>
        </div>
      </div>

      {variant !== 'topbar' ? (
        <p className="bolt-session-panel__hint">
          Login, cookies e localização acontecem no <strong>Google Chrome</strong>. O bot só usa a
          sessão depois que o Chrome confirmar o acesso.
          {needsTwoFactor && ' Complete o 2FA no Chrome e clique em Verificar.'}
        </p>
      ) : null}

      {loginError && <p className="bolt-betfair__login-error">{loginError}</p>}

      {status?.error && variant !== 'topbar' && (
        <p className="bolt-session-panel__hint bolt-session-panel__hint--error">
          Erro: {status.error}
        </p>
      )}
    </div>
  )
}
