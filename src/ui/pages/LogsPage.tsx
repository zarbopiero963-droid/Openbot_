import { useEffect, useMemo, useRef, useState } from 'react'
import type { LogEntry, Strategy } from '@bolt-types/index'
import { matchesStrategyLogFilter } from '../../utils/logStrategyFilter'
import './LogsPage.css'

function formatTime(timestamp: string): string {
  return new Date(timestamp).toLocaleTimeString('pt-BR', {
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit'
  })
}

export function LogsPage() {
  const [logs, setLogs] = useState<LogEntry[]>([])
  const [strategies, setStrategies] = useState<Strategy[]>([])
  const [filterStrategyId, setFilterStrategyId] = useState('')
  const panelRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    window.boltAPI.listStrategies().then(setStrategies)
    window.boltAPI.getLogs().then(setLogs)

    const unsubscribe = window.boltAPI.subscribeLogs((entry) => {
      setLogs((prev) => [...prev.slice(-999), entry])
    })

    return unsubscribe
  }, [])

  const visibleLogs = useMemo(() => {
    if (!filterStrategyId) return logs
    return logs.filter((entry) =>
      matchesStrategyLogFilter(entry, filterStrategyId, strategies)
    )
  }, [logs, filterStrategyId, strategies])

  useEffect(() => {
    const panel = panelRef.current
    if (!panel) return
    panel.scrollTop = panel.scrollHeight
  }, [visibleLogs])

  return (
    <div className="bolt-logs">
      <div className="bolt-logs__filters">
        <select
          value={filterStrategyId}
          onChange={(e) => setFilterStrategyId(e.target.value)}
        >
          <option value="">Todos os logs</option>
          {strategies.map((strategy) => (
            <option key={strategy.id} value={strategy.id}>
              {strategy.name}
            </option>
          ))}
        </select>
        <span className="bolt-logs__filter-count">
          {visibleLogs.length} registro(s)
        </span>
      </div>

      <div ref={panelRef} className="bolt-logs__panel">
        {visibleLogs.length === 0 ? (
          <div className="bolt-logs__empty">
            {filterStrategyId
              ? 'Nenhum log para a estratégia selecionada.'
              : 'Nenhum log registrado.'}
          </div>
        ) : (
          visibleLogs.map((entry) => (
            <div key={entry.id} className="bolt-logs__entry">
              <span className="bolt-logs__time">{formatTime(entry.timestamp)}</span>
              <span className={`bolt-logs__level bolt-logs__level--${entry.level}`}>
                {entry.level}
              </span>
              <span className="bolt-logs__message">{entry.message}</span>
            </div>
          ))
        )}
      </div>
    </div>
  )
}
