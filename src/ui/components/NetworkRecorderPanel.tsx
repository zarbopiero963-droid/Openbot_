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
  stream: 'WebSocket',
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

interface NetworkRecorderPanelProps {
  /** Name of the house in use. */
  house: string
  roomy?: boolean
}

export function NetworkRecorderPanel({
  house,
  roomy = false
}: NetworkRecorderPanelProps) {
  const [expanded, setExpanded] = useState(false)
  const [status, setStatus] = useState<DiagnosticRecorderStatus | null>(null)
  const [entries, setEntries] = useState<DiagnosticNetworkEntry[]>([])
  const [label, setLabel] = useState('sessao-aprendizado')
  const [loading, setLoading] = useState(false)
  const [message, setMessage] = useState<string | null>(null)
  const [expandedId, setExpandedId] = useState<string | null>(null)

  const refresh = useCallback(async () => {
    const currentStatus = await window.boltAPI.getDiagnosticStatus()
    const currentEntries = await window.boltAPI.getDiagnosticEntries()
    setStatus(currentStatus)
    setEntries(currentEntries)
  }, [])

  useEffect(() => {
    void refresh()

    // Every entry is read again, also the older ones: a secret may be recognised after them.
    let waiting: ReturnType<typeof setTimeout> | null = null
    const unsub = window.boltAPI.onDiagnosticChanged(() => {
      waiting ??= setTimeout(() => {
        waiting = null
        void refresh()
      }, 500)
    })

    // The recording may end by itself (Chrome closed, time limit).
    const timer = setInterval(() => void window.boltAPI.getDiagnosticStatus().then(setStatus), 5_000)
    return () => {
      unsub()
      if (waiting) clearTimeout(waiting)
      clearInterval(timer)
    }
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
      const result = await window.boltAPI.startDiagnostic(label.trim() || undefined)
      setStatus(result)
      setEntries([])
      setMessage(
        'Gravando a aba da casa no Google Chrome. Navegue e abra mercados: as APIs aparecem abaixo.'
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
      const result = await window.boltAPI.stopDiagnostic()
      setStatus(result)
      setMessage('Gravação parada. Exporte o JSON para análise.')
      await refresh()
    } finally {
      setLoading(false)
    }
  }

  const handleMarker = async (markerLabel: string) => {
    await window.boltAPI.addDiagnosticMarker(markerLabel)
    await refresh()
    setMessage(`Marcação: ${markerLabel}`)
  }

  const handleExportFile = async () => {
    setLoading(true)
    try {
      const result = await window.boltAPI.saveDiagnosticReport()
      setMessage(`Arquivo salvo: ${result.path}`)
    } catch (err) {
      setMessage(err instanceof Error ? err.message : String(err))
    } finally {
      setLoading(false)
    }
  }

  const handleExportJson = async () => {
    setMessage(null)
    const report = await window.boltAPI.getDiagnosticReport()
    const blob = new Blob([JSON.stringify(report, null, 2)], { type: 'application/json' })
    const url = URL.createObjectURL(blob)
    const anchor = document.createElement('a')
    anchor.href = url
    anchor.download = `network-${house.toLowerCase()}-${Date.now()}.json`
    anchor.click()
    URL.revokeObjectURL(url)
    setMessage('JSON exportado pelo navegador.')
  }

  const handleClear = async () => {
    await window.boltAPI.clearDiagnostic()
    setEntries([])
    await refresh()
    setMessage('Capturas limpas.')
  }

  const handleDeleteFiles = async () => {
    if (!window.confirm('Apagar do disco todas as gravações de rede salvas?')) return
    setLoading(true)
    try {
      setMessage(`${await window.boltAPI.deleteDiagnosticFiles()} arquivo(s) apagado(s).`)
    } catch (err) {
      setMessage(err instanceof Error ? err.message : String(err))
    } finally {
      setLoading(false)
    }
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
              Grava HTTP e WebSocket da aba da {house} no Google Chrome, só enquanto você quiser e
              com os dados sensíveis mascarados. Não envia nada à casa.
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
        <button className="bolt-betfair__btn" onClick={handleDeleteFiles} disabled={loading}>
          Apagar gravações salvas
        </button>
        <span className="bolt-betfair__diagnostic-count">
          {status?.entryCount ?? entries.length} captura(s)
          {status?.dropped ? ` · ${status.dropped} descartada(s) pelo limite` : ''}
        </span>
      </div>

      {status?.stoppedBecause && (
        <p className="bolt-betfair__diagnostic-message">Gravação encerrada: {status.stoppedBecause}.</p>
      )}
      {message && <p className="bolt-betfair__diagnostic-message">{message}</p>}

      <div className="bolt-betfair__diagnostic-list">
        {entries.length === 0 ? (
          <p className="bolt-betfair__diagnostic-empty">
            Nenhuma captura ainda. Inicie a gravação e use a {house} no Google Chrome (saldo,
            mercados, odds).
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
                      {formatTime(entry.timestamp)} · {entry.method}{entry.frame ? ` ${entry.frame}` : ''}{' '}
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
