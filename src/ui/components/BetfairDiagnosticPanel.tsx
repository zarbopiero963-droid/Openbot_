import { useCallback, useEffect, useState } from 'react'
import type {
  DiagnosticNetworkEntry,
  DiagnosticRecorderStatus
} from '@bolt-types/index'

const OPERATION_LABELS: Record<DiagnosticNetworkEntry['operationType'], string> = {
  login: 'Login / SSO',
  cookies: 'Cookies',
  balance: 'Saldo',
  markets: 'Mercados',
  marketBook: 'Odds',
  placeBet: 'Aposta',
  cancelBet: 'Cancelar',
  openBets: 'Abertas',
  navigation: 'Navegação',
  marker: 'Marcação',
  other: 'Outro'
}

const MARKER_PRESETS = [
  'Login concluído',
  'Cookies aceitos',
  'Mercado aberto',
  'Antes da aposta',
  'Aposta enviada',
  'Aposta confirmada'
]

function formatTime(value: string): string {
  return new Date(value).toLocaleTimeString('pt-BR', {
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit'
  })
}

function truncateUrl(url: string, max = 72): string {
  if (url.length <= max) return url
  return `${url.slice(0, max - 3)}...`
}

interface BetfairDiagnosticPanelProps {
  onRecordingStart?: () => void
  roomy?: boolean
}

export function BetfairDiagnosticPanel({
  onRecordingStart,
  roomy = false
}: BetfairDiagnosticPanelProps) {
  const [expanded, setExpanded] = useState(false)
  const [status, setStatus] = useState<DiagnosticRecorderStatus | null>(null)
  const [entries, setEntries] = useState<DiagnosticNetworkEntry[]>([])
  const [label, setLabel] = useState('sessao-aprendizado')
  const [loading, setLoading] = useState(false)
  const [message, setMessage] = useState<string | null>(null)
  const [expandedId, setExpandedId] = useState<string | null>(null)

  const refresh = useCallback(async () => {
    const currentStatus = await window.boltAPI.getBetfairDiagnosticStatus()
    const currentEntries = await window.boltAPI.getBetfairDiagnosticEntries()
    setStatus(currentStatus)
    setEntries(currentEntries.slice(-80))
  }, [])

  useEffect(() => {
    void refresh()

    const unsub = window.boltAPI.onBetfairDiagnosticEntry((entry) => {
      setEntries((prev) => [...prev.slice(-79), entry])
      void window.boltAPI.getBetfairDiagnosticStatus().then(setStatus)
    })

    return unsub
  }, [refresh])

  useEffect(() => {
    if (roomy) {
      setExpanded(true)
    }
  }, [roomy])

  const handleStart = async () => {
    setLoading(true)
    setMessage(null)
    setExpanded(true)
    try {
      onRecordingStart?.()
      const result = await window.boltAPI.startBetfairDiagnostic(label.trim() || undefined)
      setStatus(result)
      setEntries([])
      setMessage(
        'Gravando no Google Chrome — faça login (se precisar), abra mercados e aposte. As APIs aparecem abaixo.'
      )
    } catch (err) {
      setMessage(err instanceof Error ? err.message : String(err))
    } finally {
      setLoading(false)
    }
  }

  const handleStop = async () => {
    setLoading(true)
    try {
      const result = await window.boltAPI.stopBetfairDiagnostic()
      setStatus(result)
      setMessage('Gravação parada. Exporte o JSON para análise.')
      await refresh()
    } finally {
      setLoading(false)
    }
  }

  const handleMarker = async (markerLabel: string) => {
    const entry = await window.boltAPI.addBetfairDiagnosticMarker(markerLabel)
    setEntries((prev) => [...prev.slice(-79), entry])
    setMessage(`Marcação: ${markerLabel}`)
  }

  const handleExportFile = async () => {
    setLoading(true)
    try {
      const result = await window.boltAPI.exportBetfairDiagnosticToFile()
      setMessage(`Arquivo salvo: ${result.path}`)
    } catch (err) {
      setMessage(err instanceof Error ? err.message : String(err))
    } finally {
      setLoading(false)
    }
  }

  const handleExportJson = async () => {
    const report = await window.boltAPI.exportBetfairDiagnosticReport()
    const blob = new Blob([JSON.stringify(report, null, 2)], { type: 'application/json' })
    const url = URL.createObjectURL(blob)
    const anchor = document.createElement('a')
    anchor.href = url
    anchor.download = `betfair-diagnostic-${Date.now()}.json`
    anchor.click()
    URL.revokeObjectURL(url)
    setMessage('JSON exportado pelo navegador.')
  }

  const handleClear = async () => {
    await window.boltAPI.clearBetfairDiagnostic()
    setEntries([])
    await refresh()
    setMessage('Capturas limpas.')
  }

  const recording = status?.recording ?? false
  const captured = status?.captured

  return (
    <div
      className={`bolt-betfair__diagnostic ${expanded ? 'bolt-betfair__diagnostic--expanded' : ''} ${
        roomy ? 'bolt-betfair__diagnostic--roomy' : ''
      }`}
    >
      <button
        type="button"
        className="bolt-betfair__diagnostic-toggle"
        onClick={() => setExpanded((value) => !value)}
        aria-expanded={expanded}
      >
        <div className="bolt-betfair__diagnostic-header">
          <div>
            <h3 className="bolt-betfair__diagnostic-title">Modo Aprendizado</h3>
            <p className="bolt-betfair__diagnostic-desc">
              Captura requests da Betfair no Google Chrome (payloads mascarados). Abre o Chrome
              se precisar e grava enquanto você navega na Exchange.
            </p>
          </div>
          <span
            className={`bolt-betfair__diagnostic-badge ${
              recording ? 'bolt-betfair__diagnostic-badge--on' : ''
            }`}
          >
            {recording ? 'Gravando' : 'Parado'}
          </span>
        </div>
        <span className="bolt-betfair__diagnostic-chevron">{expanded ? '▲' : '▼'}</span>
      </button>

      {expanded && (
        <div className="bolt-betfair__diagnostic-body">
      <div className="bolt-betfair__diagnostic-row">
        <label className="bolt-betfair__field bolt-betfair__field--inline">
          <span>Etiqueta da sessão</span>
          <input
            type="text"
            value={label}
            onChange={(e) => setLabel(e.target.value)}
            disabled={recording || loading}
            placeholder="sessao-aprendizado"
          />
        </label>

        {!recording ? (
          <button
            className="bolt-betfair__btn bolt-betfair__btn--primary"
            onClick={handleStart}
            disabled={loading}
          >
            Iniciar gravação (Chrome)
          </button>
        ) : (
          <button
            className="bolt-betfair__btn bolt-betfair__btn--danger"
            onClick={handleStop}
            disabled={loading}
          >
            Parar gravação
          </button>
        )}
      </div>

      {captured && (
        <div className="bolt-betfair__diagnostic-captured">
          {status?.source === 'chrome' && (
            <span className="ok">Fonte: Chrome</span>
          )}
          <span className={captured.login ? 'ok' : 'pending'}>Login</span>
          <span className={captured.balance ? 'ok' : 'pending'}>Saldo</span>
          <span className={captured.markets ? 'ok' : 'pending'}>Mercados</span>
          <span className={captured.marketBook ? 'ok' : 'pending'}>Odds</span>
          <span className={captured.placeBet ? 'ok' : 'pending'}>Aposta</span>
          <span className={captured.openBets ? 'ok' : 'pending'}>Abertas</span>
        </div>
      )}

      {recording && (
        <div className="bolt-betfair__diagnostic-markers">
          {MARKER_PRESETS.map((preset) => (
            <button
              key={preset}
              className="bolt-betfair__btn bolt-betfair__btn--small"
              onClick={() => handleMarker(preset)}
              disabled={loading}
            >
              Marcar: {preset}
            </button>
          ))}
        </div>
      )}

      <div className="bolt-betfair__diagnostic-actions">
        <button className="bolt-betfair__btn" onClick={handleExportFile} disabled={loading || entries.length === 0}>
          Salvar arquivo JSON
        </button>
        <button className="bolt-betfair__btn" onClick={handleExportJson} disabled={loading || entries.length === 0}>
          Download JSON
        </button>
        <button className="bolt-betfair__btn" onClick={handleClear} disabled={loading || entries.length === 0}>
          Limpar
        </button>
        <span className="bolt-betfair__diagnostic-count">
          {status?.entryCount ?? entries.length} captura(s)
        </span>
      </div>

      {message && <p className="bolt-betfair__diagnostic-message">{message}</p>}

      <div className="bolt-betfair__diagnostic-list">
        {entries.length === 0 ? (
          <p className="bolt-betfair__diagnostic-empty">
            Nenhuma captura ainda. Inicie a gravação e use a Betfair no Google Chrome (saldo,
            mercados, odds, apostas).
          </p>
        ) : (
          entries
            .slice()
            .reverse()
            .map((entry) => {
              const expanded = expandedId === entry.id
              return (
                <div key={entry.id} className="bolt-betfair__diagnostic-entry">
                  <button
                    type="button"
                    className="bolt-betfair__diagnostic-entry-head"
                    onClick={() => setExpandedId(expanded ? null : entry.id)}
                  >
                    <span className="bolt-betfair__diagnostic-op">
                      {OPERATION_LABELS[entry.operationType]}
                    </span>
                    <span className="bolt-betfair__diagnostic-meta">
                      {formatTime(entry.timestamp)} · {entry.method}{' '}
                      {entry.statusCode ? `[${entry.statusCode}]` : ''}
                    </span>
                    <span className="bolt-betfair__diagnostic-url">{truncateUrl(entry.url)}</span>
                  </button>
                  {expanded && (
                    <div className="bolt-betfair__diagnostic-detail">
                      {entry.markerLabel && <p>Marcação: {entry.markerLabel}</p>}
                      {entry.requestBody !== undefined && (
                        <pre>{JSON.stringify(entry.requestBody, null, 2)}</pre>
                      )}
                      {entry.responseBody !== undefined && (
                        <pre>{JSON.stringify(entry.responseBody, null, 2)}</pre>
                      )}
                      {entry.error && <p className="error">Erro: {entry.error}</p>}
                    </div>
                  )}
                </div>
              )
            })
        )}
      </div>
        </div>
      )}
    </div>
  )
}
