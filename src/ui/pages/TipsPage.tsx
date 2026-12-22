import { useCallback, useEffect, useMemo, useRef, useState, type PointerEvent } from 'react'
import type { Tip, TipSource } from '@bolt-types/index'
import { NumberField } from '../components/NumberField'
import './TipsPage.css'

const DEFAULT_INTERVAL = 60
const ALL_PROVIDERS = '__all__'
const TIP_COL_STORAGE = 'bolt-tips-col-widths'
const TIP_COLUMNS = [
  { key: 'enabled', label: 'Dica', width: 108, min: 96 },
  { key: 'provider', label: 'Provider', width: 120, min: 72 },
  { key: 'market', label: 'Mercado', width: 170, min: 90 },
  { key: 'selection', label: 'Seleção', width: 110, min: 70 },
  { key: 'event', label: 'Evento', width: 240, min: 120 },
  { key: 'date', label: 'Data', width: 96, min: 72 },
  { key: 'time', label: 'Hora', width: 72, min: 56 },
  { key: 'eventId', label: 'Event ID', width: 96, min: 72 },
  { key: 'odd', label: 'Odd', width: 72, min: 52 },
  { key: 'source', label: 'Fonte', width: 88, min: 56 },
  { key: 'updated', label: 'Atualizada', width: 150, min: 96 }
] as const

function loadTipColumnWidths(): number[] {
  try {
    const raw = localStorage.getItem(TIP_COL_STORAGE)
    if (!raw) return TIP_COLUMNS.map((column) => column.width)
    const parsed = JSON.parse(raw) as unknown
    if (!Array.isArray(parsed) || parsed.length !== TIP_COLUMNS.length) {
      return TIP_COLUMNS.map((column) => column.width)
    }
    return TIP_COLUMNS.map((column, index) => {
      const value = Number(parsed[index])
      return Number.isFinite(value) ? Math.max(column.min, value) : column.width
    })
  } catch {
    return TIP_COLUMNS.map((column) => column.width)
  }
}

function formatWhen(value?: string): string {
  if (!value) return 'Nunca'
  return new Date(value).toLocaleString('pt-BR')
}

function formatDate(value?: string): string {
  if (!value) return '—'
  return new Date(value).toLocaleDateString('pt-BR')
}

function formatTime(value?: string): string {
  if (!value) return '—'
  return new Date(value).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })
}

function formatPrice(value: number): string {
  if (!Number.isFinite(value) || value <= 1) return '—'
  return value.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
}

export function TipsPage() {
  const [sources, setSources] = useState<TipSource[]>([])
  const [tips, setTips] = useState<Tip[]>([])
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [label, setLabel] = useState('')
  const [url, setUrl] = useState('')
  const [intervalSeconds, setIntervalSeconds] = useState<number | undefined>(DEFAULT_INTERVAL)
  const [providerFilter, setProviderFilter] = useState(ALL_PROVIDERS)
  const [tipQuery, setTipQuery] = useState('')
  const [sourceQuery, setSourceQuery] = useState('')
  const [editingId, setEditingId] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [columnWidths, setColumnWidths] = useState<number[]>(loadTipColumnWidths)
  const intervalTimers = useRef<Record<string, ReturnType<typeof setTimeout>>>({})
  const resizeRef = useRef<{ index: number; startX: number; startWidth: number } | null>(null)

  const load = useCallback(async () => {
    const [nextSources, nextTips] = await Promise.all([
      window.boltAPI.listTipSources(),
      window.boltAPI.listTips()
    ])
    setSources(nextSources)
    setTips(nextTips)
    setLoading(false)
  }, [])

  useEffect(() => {
    void load()
    return window.boltAPI.onTipsUpdated(() => {
      void load()
    })
  }, [load])

  const providers = useMemo(
    () =>
      Array.from(new Set(tips.map((tip) => tip.provider.trim()).filter(Boolean))).sort((a, b) =>
        a.localeCompare(b)
      ),
    [tips]
  )

  const visibleTips = useMemo(() => {
    const query = tipQuery.trim().toLowerCase()
    return tips.filter((tip) => {
      if (
        providerFilter !== ALL_PROVIDERS &&
        tip.provider.trim().toLowerCase() !== providerFilter.trim().toLowerCase()
      ) {
        return false
      }
      if (!query) return true
      const haystack = [
        tip.provider,
        tip.marketType,
        tip.selectionName,
        tip.eventName,
        tip.eventId,
        tip.sourceLabel,
        tip.enabled === false ? 'inativa' : 'ativa',
        tip.eventKickoff ? formatDate(tip.eventKickoff) : '',
        tip.eventKickoff ? formatTime(tip.eventKickoff) : '',
        formatPrice(tip.price)
      ]
        .filter(Boolean)
        .join(' ')
        .toLowerCase()
      return haystack.includes(query)
    })
  }, [tips, providerFilter, tipQuery])

  const visibleSources = useMemo(() => {
    const query = sourceQuery.trim().toLowerCase()
    if (!query) return sources
    return sources.filter((source) => {
      return source.label.toLowerCase().includes(query) || source.url.toLowerCase().includes(query)
    })
  }, [sources, sourceQuery])

  const resetForm = () => {
    setEditingId(null)
    setLabel('')
    setUrl('')
    setIntervalSeconds(DEFAULT_INTERVAL)
    setError(null)
  }

  const handleSubmit = async () => {
    setError(null)
    setSaving(true)
    try {
      const current = editingId ? sources.find((source) => source.id === editingId) : undefined
      await window.boltAPI.saveTipSource({
        id: editingId ?? undefined,
        label,
        url,
        enabled: current?.enabled ?? true,
        pollIntervalSeconds: intervalSeconds ?? DEFAULT_INTERVAL
      })
      resetForm()
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err))
    } finally {
      setSaving(false)
    }
  }

  const handleEdit = (source: TipSource) => {
    setEditingId(source.id)
    setLabel(source.label)
    setUrl(source.urlState === 'missing' ? '' : source.url)
    setIntervalSeconds(source.pollIntervalSeconds)
    setError(null)
  }

  const handleSourcePatch = async (source: TipSource, patch: Partial<TipSource>) => {
    setError(null)
    try {
      await window.boltAPI.saveTipSource({
        ...source,
        ...patch
      })
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err))
    }
  }

  const handleToggleTip = async (tip: Tip) => {
    const nextEnabled = tip.enabled !== false ? false : true
    setTips((current) =>
      current.map((item) => (item.id === tip.id ? { ...item, enabled: nextEnabled } : item))
    )
    try {
      await window.boltAPI.setTipEnabled(tip.id, nextEnabled)
    } catch (err) {
      setTips((current) =>
        current.map((item) => (item.id === tip.id ? { ...item, enabled: tip.enabled !== false } : item))
      )
      setError(err instanceof Error ? err.message : String(err))
    }
  }

  const handleDelete = async (id: string) => {
    if (!window.confirm('Remover este CSV e as dicas carregadas dele?')) return
    await window.boltAPI.deleteTipSource(id)
    if (editingId === id) resetForm()
  }

  const handleDeleteVisibleTips = async () => {
    const ids = visibleTips.map((tip) => tip.id)
    if (ids.length === 0) return
    const confirmed = window.confirm(
      `Apagar as ${ids.length} dica(s) visíveis? Uma nova leitura do CSV pode recarregá-las.`
    )
    if (!confirmed) return
    await window.boltAPI.deleteTips(ids)
    await load()
  }

  const tableWidth = useMemo(
    () => columnWidths.reduce((total, width) => total + width, 0),
    [columnWidths]
  )

  const handleResizeStart = (index: number, event: PointerEvent<HTMLSpanElement>) => {
    event.preventDefault()
    event.stopPropagation()
    resizeRef.current = {
      index,
      startX: event.clientX,
      startWidth: columnWidths[index]
    }
    event.currentTarget.setPointerCapture(event.pointerId)
  }

  const handleResizeMove = (event: PointerEvent<HTMLSpanElement>) => {
    const drag = resizeRef.current
    if (!drag) return
    const nextWidth = Math.max(TIP_COLUMNS[drag.index].min, drag.startWidth + (event.clientX - drag.startX))
    setColumnWidths((current) => {
      if (current[drag.index] === nextWidth) return current
      const next = [...current]
      next[drag.index] = nextWidth
      return next
    })
  }

  const handleResizeEnd = (event: PointerEvent<HTMLSpanElement>) => {
    if (!resizeRef.current) return
    resizeRef.current = null
    if (event.currentTarget.hasPointerCapture(event.pointerId)) {
      event.currentTarget.releasePointerCapture(event.pointerId)
    }
    setColumnWidths((current) => {
      localStorage.setItem(TIP_COL_STORAGE, JSON.stringify(current))
      return current
    })
  }

  if (loading) return <div className="bolt-placeholder-card">Carregando dicas...</div>

  return (
    <div className="bolt-tips">
      <header className="bolt-tips__header">
        <div>
          <h2 className="bolt-tips__title">Gerenciar Dicas</h2>
          <p className="bolt-tips__subtitle">
            Cadastre os links CSV no padrão BF Bot Manager. O app busca novas dicas no intervalo
            de cada fonte. O campo Provider é o serviço de tips (ex.: vb_under35).
          </p>
        </div>
        <button
          className="bolt-btn"
          onClick={() => window.boltAPI.refreshAllTips()}
          disabled={sources.every((source) => !source.enabled)}
        >
          Atualizar agora
        </button>
      </header>

      <section className="bolt-tips__form">
        <div className="bolt-tips__form-grid">
          <div className="bolt-tips__field">
            <label>Nome da fonte</label>
            <input
              value={label}
              onChange={(e) => setLabel(e.target.value)}
              placeholder="Opcional — ex.: Valuebet Under"
            />
          </div>
          <div className="bolt-tips__field bolt-tips__field--url">
            <label>URL do CSV</label>
            <input
              value={url}
              onChange={(e) => setUrl(e.target.value)}
              placeholder="https://csv.futodds.com/functions/v1/valuebet-automation-csv?token=…"
            />
          </div>
          <div className="bolt-tips__field bolt-tips__field--interval">
            <label>Intervalo (seg)</label>
            <NumberField
              min={15}
              max={3600}
              value={intervalSeconds}
              onChange={setIntervalSeconds}
            />
          </div>
          <div className="bolt-tips__field bolt-tips__field--action">
            <div className="bolt-tips__form-actions">
              <button className="bolt-btn bolt-btn--primary" onClick={handleSubmit} disabled={saving || !url.trim()}>
                {editingId ? 'Salvar alterações' : 'Adicionar CSV'}
              </button>
              {editingId ? (
                <button className="bolt-btn" type="button" onClick={resetForm}>
                  Cancelar
                </button>
              ) : null}
            </div>
          </div>
        </div>
        {error ? <p className="bolt-tips__error">{error}</p> : null}
      </section>

      {sources.length === 0 ? (
        <div className="bolt-placeholder-card">Nenhum CSV cadastrado ainda.</div>
      ) : (
        <div className="bolt-tips__sources">
          <div className="bolt-tips__search">
            <input
              value={sourceQuery}
              onChange={(e) => setSourceQuery(e.target.value)}
              placeholder="Buscar por nome ou link do CSV"
            />
          </div>
          {visibleSources.length === 0 ? (
            <div className="bolt-placeholder-card">Nenhum CSV encontrado para essa busca.</div>
          ) : visibleSources.map((source) => (
            <article
              key={source.id}
              className={`bolt-tips-source ${editingId === source.id ? 'bolt-tips-source--editing' : ''}`}
            >
              <div className="bolt-tips-source__main">
                <div className="bolt-tips-source__name">{source.label}</div>
                <div className="bolt-tips-source__url" title={source.url}>{source.url}</div>
                <div className="bolt-tips-source__meta">
                  {source.lastError
                    ? `Erro: ${source.lastError}`
                    : `${source.lastTipCount} dica(s) · última leitura ${formatWhen(source.lastFetchedAt)}`}
                </div>
                {source.urlState && (
                  <div className="bolt-tips-source__meta" role="status">
                    {source.urlState === 'memory'
                      ? 'URL só em memória: este computador não tem armazenamento seguro, e ela terá de ser informada de novo ao reabrir o OpenBot (docs/CREDENCIAIS.md).'
                      : 'O token desta URL não está gravado: clique em Editar e informe a URL completa.'}
                  </div>
                )}
              </div>
              <div className="bolt-tips-source__actions">
                <label className="bolt-tips-source__interval">
                  <span>Intervalo (seg)</span>
                  <NumberField
                    min={15}
                    max={3600}
                    value={source.pollIntervalSeconds}
                    onChange={(value) => {
                      if (value === undefined) return
                      setSources((current) =>
                        current.map((item) =>
                          item.id === source.id ? { ...item, pollIntervalSeconds: value } : item
                        )
                      )
                      clearTimeout(intervalTimers.current[source.id])
                      intervalTimers.current[source.id] = setTimeout(() => {
                        void handleSourcePatch(source, { pollIntervalSeconds: value })
                      }, 800)
                    }}
                  />
                </label>
                <button
                  type="button"
                  className={`bolt-switch ${source.enabled ? 'bolt-switch--on' : ''}`}
                  role="switch"
                  aria-checked={source.enabled}
                  onClick={() => handleSourcePatch(source, { enabled: !source.enabled })}
                >
                  <span className="bolt-switch__track" aria-hidden="true">
                    <span className="bolt-switch__thumb" />
                  </span>
                  <span className="bolt-switch__label">{source.enabled ? 'Ativa' : 'Pausada'}</span>
                </button>
                <button className="bolt-tips-source__btn" onClick={() => window.boltAPI.refreshTipSource(source.id)}>
                  Ler agora
                </button>
                <button className="bolt-tips-source__btn" onClick={() => handleEdit(source)}>
                  Editar
                </button>
                <button className="bolt-tips-source__btn" onClick={() => handleDelete(source.id)}>
                  Excluir
                </button>
              </div>
            </article>
          ))}
        </div>
      )}

      <section className="bolt-tips__table-card">
        <div className="bolt-tips__table-head">
          <h3>Dicas carregadas</h3>
          <div className="bolt-tips__table-tools">
            <input
              className="bolt-tips__tip-search"
              value={tipQuery}
              onChange={(e) => setTipQuery(e.target.value)}
              placeholder="Buscar nas dicas"
            />
            <select value={providerFilter} onChange={(e) => setProviderFilter(e.target.value)}>
              <option value={ALL_PROVIDERS}>Todos os providers</option>
              {providers.map((provider) => (
                <option key={provider} value={provider}>{provider}</option>
              ))}
            </select>
            <button
              type="button"
              className="bolt-btn bolt-tips__danger-btn"
              disabled={visibleTips.length === 0}
              onClick={() => void handleDeleteVisibleTips()}
            >
              Excluir visíveis
            </button>
            <span>{visibleTips.length} dica(s)</span>
          </div>
        </div>
        {visibleTips.length === 0 ? (
          <div className="bolt-tips__empty">
            {tips.length === 0 ? 'Nenhuma dica carregada no momento.' : 'Nenhuma dica encontrada para essa busca.'}
          </div>
        ) : (
          <div className="bolt-tips__table-wrap">
            <table className="bolt-tips__table" style={{ width: tableWidth }}>
              <colgroup>
                {columnWidths.map((width, index) => (
                  <col key={TIP_COLUMNS[index].key} style={{ width }} />
                ))}
              </colgroup>
              <thead>
                <tr>
                  {TIP_COLUMNS.map((column, index) => (
                    <th key={column.key}>
                      {column.label}
                      <span
                        className="bolt-tips__col-resizer"
                        title="Arraste para ajustar a largura"
                        onPointerDown={(event) => handleResizeStart(index, event)}
                        onPointerMove={handleResizeMove}
                        onPointerUp={handleResizeEnd}
                        onPointerCancel={handleResizeEnd}
                      />
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {visibleTips.map((tip) => (
                  <tr key={tip.id} className={tip.enabled === false ? 'bolt-tips__row--off' : undefined}>
                    <td>
                      <button
                        type="button"
                        className={`bolt-switch bolt-tips__tip-switch ${tip.enabled !== false ? 'bolt-switch--on' : ''}`}
                        role="switch"
                        aria-checked={tip.enabled !== false}
                        aria-label={tip.enabled !== false ? 'Inativar dica' : 'Ativar dica'}
                        onClick={() => handleToggleTip(tip)}
                      >
                        <span className="bolt-switch__track" aria-hidden="true">
                          <span className="bolt-switch__thumb" />
                        </span>
                        <span className="bolt-switch__label">{tip.enabled !== false ? 'Ativa' : 'Inativa'}</span>
                      </button>
                    </td>
                    <td className="bolt-tips__provider">{tip.provider}</td>
                    <td>{tip.marketType}</td>
                    <td>{tip.selectionName}</td>
                    <td className="bolt-tips__event-name">{tip.eventName ?? 'Evento não encontrado'}</td>
                    <td className="bolt-tips__nowrap">{formatDate(tip.eventKickoff)}</td>
                    <td className="bolt-tips__nowrap">{formatTime(tip.eventKickoff)}</td>
                    <td className="bolt-tips__event-id">{tip.eventId}</td>
                    <td className="bolt-tips__price">{formatPrice(tip.price)}</td>
                    <td>{tip.sourceLabel}</td>
                    <td className="bolt-tips__nowrap">{formatWhen(tip.fetchedAt)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  )
}
