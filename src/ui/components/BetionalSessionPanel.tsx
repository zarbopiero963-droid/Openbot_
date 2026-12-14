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

export function BetionalSessionPanel() {
  const [status, setStatus] = useState<BetfairBrowserStatus | null>(null)
  const [loading, setLoading] = useState(false)
  const [loginError, setLoginError] = useState<string | null>(null)
  const [needsTwoFactor, setNeedsTwoFactor] = useState(false)

  const loadStatus = useCallback(async () => {
    const current = await window.boltAPI.getBetionalStatus()
    setStatus(current)
    return current
  }, [])

  useEffect(() => {
    const unsub = window.boltAPI.onBetionalStatus((newStatus) => {
      setStatus(newStatus)
    })
    return unsub
  }, [])

  useEffect(() => {
    let cancelled = false
    async function boot() {
      await loadStatus()
      if (cancelled) return
      await window.boltAPI.checkBetionalSession()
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
      const result = await window.boltAPI.openBetionalBrowser()
      setStatus(result)
    } finally {
      setLoading(false)
    }
  }

  const handleBrowserLogin = async () => {
    setLoading(true)
    setLoginError(null)
    try {
      const result = await window.boltAPI.loginBetional()
      if (result.success) {
        setNeedsTwoFactor(false)
        await loadStatus()
      } else {
        setNeedsTwoFactor(Boolean(result.requiresTwoFactor))
        setLoginError(result.error ?? 'Falha no login Betional')
      }
    } finally {
      setLoading(false)
    }
  }

  const handleCheckSession = async () => {
    setLoading(true)
    try {
      await window.boltAPI.checkBetionalSession()
      await loadStatus()
    } finally {
      setLoading(false)
    }
  }

  const handleDisconnect = async () => {
    const confirmed = window.confirm('Isso irá limpar a sessão Betional neste dispositivo.')
    if (!confirmed) return
    setLoading(true)
    try {
      await window.boltAPI.disconnectBetional()
      setLoginError(null)
      setNeedsTwoFactor(false)
      await loadStatus()
    } finally {
      setLoading(false)
    }
  }

  const currentStatus = status?.status ?? 'disconnected'
  const isConnected = currentStatus === 'connected'
  const hint = [
    'Login e cookies da Betional acontecem no Google Chrome. A senha fica só no gerenciador do Chrome.',
    needsTwoFactor ? 'Conclua o código ou a aprovação do dispositivo no Chrome e clique em Verificar sessão.' : '',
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
            Betional: <strong>{STATUS_LABELS[currentStatus]}</strong>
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
