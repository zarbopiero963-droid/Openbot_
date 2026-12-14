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

export function Ex96SessionPanel() {
  const [status, setStatus] = useState<BetfairBrowserStatus | null>(null)
  const [loading, setLoading] = useState(false)
  const [loginError, setLoginError] = useState<string | null>(null)

  const loadStatus = useCallback(async () => {
    const current = await window.boltAPI.getEx96Status()
    setStatus(current)
    return current
  }, [])

  useEffect(() => {
    const unsub = window.boltAPI.onEx96Status((newStatus) => {
      setStatus(newStatus)
    })
    return unsub
  }, [])

  useEffect(() => {
    let cancelled = false
    async function boot() {
      await loadStatus()
      if (cancelled) return
      await window.boltAPI.checkEx96Session()
      if (!cancelled) await loadStatus()
    }
    void boot()
    return () => {
      cancelled = true
    }
  }, [loadStatus])

  const handleOpenBrowser = async () => {
    setLoading(true)
    setLoginError(null)
    try {
      const result = await window.boltAPI.openEx96Browser()
      setStatus(result)
    } finally {
      setLoading(false)
    }
  }

  const handleBrowserLogin = async () => {
    setLoading(true)
    setLoginError(null)
    try {
      const result = await window.boltAPI.loginEx96()
      if (result.success) {
        await loadStatus()
      } else {
        setLoginError(result.error ?? 'Falha no login 96EX')
      }
    } finally {
      setLoading(false)
    }
  }

  const handleCheckSession = async () => {
    setLoading(true)
    try {
      await window.boltAPI.checkEx96Session()
      await loadStatus()
    } finally {
      setLoading(false)
    }
  }

  const handleDisconnect = async () => {
    const confirmed = window.confirm('Isso irá limpar a sessão 96EX neste dispositivo.')
    if (!confirmed) return
    setLoading(true)
    try {
      await window.boltAPI.disconnectEx96()
      setLoginError(null)
      await loadStatus()
    } finally {
      setLoading(false)
    }
  }

  const currentStatus = status?.status ?? 'disconnected'
  const isConnected = currentStatus === 'connected'
  const hint = [
    'Login e cookies da 96EX acontecem no Google Chrome. A senha fica só no gerenciador do Chrome.',
    loginError,
    status?.error ? `Erro: ${status.error}` : ''
  ]
    .filter(Boolean)
    .join(' ')

  return (
    <div className="bolt-session-panel bolt-session-panel--compact bolt-session-panel--topbar" title={hint}>
      <div className="bolt-session-panel__toolbar">
        <div className="bolt-betfair__status">
          <span className={`bolt-betfair__status-dot bolt-betfair__status-dot--${currentStatus}`} />
          <span>
            96EX: <strong>{STATUS_LABELS[currentStatus]}</strong>
          </span>
        </div>
        <div className="bolt-session-panel__actions">
          {!isConnected && (
            <button
              type="button"
              className="bolt-betfair__btn bolt-betfair__btn--primary"
              onClick={handleBrowserLogin}
              disabled={loading}
            >
              {loading ? 'Entrando...' : 'Fazer login'}
            </button>
          )}
          <button type="button" className="bolt-betfair__btn" onClick={handleOpenBrowser} disabled={loading}>
            Abrir Chrome
          </button>
          <button type="button" className="bolt-betfair__btn" onClick={handleCheckSession} disabled={loading}>
            Verificar sessão
          </button>
          <button
            type="button"
            className="bolt-betfair__btn bolt-betfair__btn--danger"
            onClick={handleDisconnect}
            disabled={loading}
          >
            Desconectar
          </button>
        </div>
      </div>
      {loginError && <p className="bolt-betfair__login-error">{loginError}</p>}
    </div>
  )
}
