import { Fragment, useCallback, useEffect, useMemo, useState } from 'react'
import type { BetRecord, Bookmaker, OperationMode, OrderEvent, Strategy } from '@bolt-types/index'
import { formatHouseMoney, isBookmaker } from '@bolt-types/houses'
import {
  DATE_RANGE_PRESET_LABELS,
  type DateRangePreset,
  resolveBetDateFilter
} from '../../utils/betDateFilter'
import { betTotals, stakeSplit } from '../utils/betTotals'
import { OrdersToReviewPanel } from '../components/OrdersToReviewPanel'
import './HistoryPage.css'

function formatMoney(v: number, bookmaker?: string): string {
  return formatHouseMoney(v, isBookmaker(bookmaker) ? bookmaker : null)
}

function formatDate(d: string): string {
  return new Date(d).toLocaleString('pt-BR')
}

function formatBetStatus(status: BetRecord['status']): string {
  switch (status) {
    case 'UNMATCHED':
      return 'UNMATCHED — aguardando corresponder'
    case 'SETTLED':
      return 'SETTLED'
    case 'ACCEPTED':
      return 'ACCEPTED — aguardando liquidação'
    case 'LAPSED':
      return 'NÃO CORRESPONDIDA'
    case 'VOIDED':
      return 'ANULADA'
    case 'CANCELLED':
      return 'CANCELADA'
    case 'PENDING':
      return 'PENDING'
    case 'REJECTED':
      return 'RECUSADA'
    default:
      return status
  }
}

function betStatusClass(status: BetRecord['status']): string {
  switch (status) {
    case 'UNMATCHED':
      return 'bolt-history__status bolt-history__status--unmatched'
    case 'SETTLED':
      return 'bolt-history__status'
    case 'LAPSED':
    case 'CANCELLED':
    case 'VOIDED':
    case 'REJECTED':
      return 'bolt-history__status bolt-history__status--closed'
    default:
      return 'bolt-history__status'
  }
}

const EVENT_LABELS: Record<OrderEvent['type'], string> = {
  BASELINE: 'Estado antes do registro',
  STATUS: 'Status',
  DATA: 'Dados atualizados',
  DELETED: 'Removida do histórico visível',
  PROVIDER_REQUEST: 'Pedido à casa',
  PROVIDER_RESULT: 'Resposta da casa',
  RECONCILIATION: 'Reconciliação'
}

/** RC-C01: append-only history of one order. Read only: no action starts from here. */
function OrderEvents({ bet }: { bet: BetRecord }) {
  const [events, setEvents] = useState<OrderEvent[] | null>(null)
  const [failed, setFailed] = useState(false)

  useEffect(() => {
    let current = true
    setFailed(false)
    window.boltAPI
      .listOrderEvents(bet.id)
      .then((list) => current && setEvents(list))
      .catch(() => current && setFailed(true))
    return () => {
      current = false
    }
    // Every reload of the list brings new objects: the events are read again too.
  }, [bet])

  if (failed) return <p>Não foi possível ler o histórico desta ordem.</p>
  if (!events) return <p>Carregando…</p>
  if (events.length === 0) return <p>Nenhum evento registrado.</p>
  return (
    <ol className="bolt-history__events">
      {events.map((event) => (
        <li key={event.id}>
          <time dateTime={event.createdAt}>{formatDate(event.createdAt)}</time>
          <strong>{EVENT_LABELS[event.type] ?? event.type}</strong>
          {event.type === 'STATUS' || event.type === 'DELETED' ? (
            <span>{[event.fromStatus, event.type === 'STATUS' ? event.toStatus : undefined].filter(Boolean).join(' → ')}</span>
          ) : (
            <span>{event.outcome ?? event.toStatus}</span>
          )}
          {event.payload ? <code>{event.payload}</code> : null}
        </li>
      ))}
    </ol>
  )
}

/** What the bookmaker matched, left open and cancelled of a REAL order that was not matched whole. */
function StakeSplit({ bet, bookmaker }: { bet: BetRecord; bookmaker: Bookmaker }) {
  const split = stakeSplit(bet)
  if (!split || split.matched >= bet.stake) return null
  const parts = [`correspondido ${formatMoney(split.matched, bookmaker)}`]
  if (split.open) parts.push(`em aberto ${formatMoney(split.open, bookmaker)}`)
  if (split.cancelled) parts.push(`cancelado ${formatMoney(split.cancelled, bookmaker)}`)
  return <div className="bolt-history__status-reason">{parts.join(' · ')}</div>
}

interface StrategyBetGroup {
  strategyId: string
  strategyName: string
  bets: BetRecord[]
}

const STATUS_FILTERS: Array<{ value: BetRecord['status'] | ''; label: string }> = [
  { value: '', label: 'Todos os status' },
  { value: 'UNMATCHED', label: 'UNMATCHED' },
  { value: 'ACCEPTED', label: 'ACCEPTED' },
  { value: 'SETTLED', label: 'SETTLED' },
  { value: 'REJECTED', label: 'REJECTED' },
  { value: 'PENDING', label: 'PENDING' },
  { value: 'LAPSED', label: 'Não correspondida' },
  { value: 'CANCELLED', label: 'Cancelada' },
  { value: 'VOIDED', label: 'Anulada' }
]

function normalizeSearch(value: string): string {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim()
}

function betSearchText(bet: BetRecord): string {
  return [
    bet.eventName,
    bet.marketName,
    bet.selectionName,
    bet.strategyName,
    bet.side,
    bet.status,
    bet.statusMessage ?? '',
    bet.externalBetId ?? '',
    bet.eventId,
    bet.mode,
    String(bet.odds),
    String(bet.stake)
  ].join(' ')
}

function uniqueSorted(values: string[]): string[] {
  return [...new Set(values.map((value) => value.trim()).filter(Boolean))].sort((a, b) =>
    a.localeCompare(b, 'pt-BR')
  )
}

export function HistoryPage({ bookmaker }: { bookmaker: Bookmaker }) {
  const [bets, setBets] = useState<BetRecord[]>([])
  const [strategies, setStrategies] = useState<Strategy[]>([])
  const [filterStrategy, setFilterStrategy] = useState('')
  const [filterMode, setFilterMode] = useState<OperationMode | ''>('')
  const [filterDatePreset, setFilterDatePreset] = useState<DateRangePreset>('all')
  const [customFromDate, setCustomFromDate] = useState('')
  const [customToDate, setCustomToDate] = useState('')
  const [searchQuery, setSearchQuery] = useState('')
  const [filterSide, setFilterSide] = useState<'' | 'BACK' | 'LAY'>('')
  const [filterStatus, setFilterStatus] = useState<BetRecord['status'] | ''>('')
  const [filterMarket, setFilterMarket] = useState('')
  const [filterSelection, setFilterSelection] = useState('')
  const [clearing, setClearing] = useState(false)
  const [openBetId, setOpenBetId] = useState('')

  const load = useCallback(async () => {
    const filter: Record<string, string> = {}
    if (filterStrategy) filter.strategyId = filterStrategy
    if (filterMode) filter.mode = filterMode

    const dateFilter = resolveBetDateFilter(filterDatePreset, customFromDate, customToDate)
    if (dateFilter.fromDate) filter.fromDate = dateFilter.fromDate
    if (dateFilter.toDate) filter.toDate = dateFilter.toDate

    const list = await window.boltAPI.listBets(filter)
    setBets(list)
  }, [filterStrategy, filterMode, filterDatePreset, customFromDate, customToDate])

  useEffect(() => {
    window.boltAPI.listStrategies().then(setStrategies)
  }, [])

  useEffect(() => {
    load()
  }, [load])

  useEffect(() => {
    if (!window.boltAPI.onBetsUpdated) return
    return window.boltAPI.onBetsUpdated(() => {
      void load()
    })
  }, [load])

  const handleClearVisible = async (ids: string[], label?: string) => {
    if (ids.length === 0) return
    const confirmed = window.confirm(
      label
        ? `Apagar as ${ids.length} aposta(s) visíveis de "${label}"? Os limites de entrada dessa estratégia podem ser reduzidos. Apostas abertas, incertas, verificadas à mão ou de hoje (UTC) são mantidas, porque contam nos limites operacionais.`
        : `Apagar as ${ids.length} aposta(s) visíveis? Os limites de entrada das estratégias podem ser reduzidos. Apostas abertas, incertas, verificadas à mão ou de hoje (UTC) são mantidas, porque contam nos limites operacionais.`
    )
    if (!confirmed) return

    setClearing(true)
    try {
      const kept = ids.length - (await window.boltAPI.clearBets(ids))
      await load()
      if (kept > 0) window.alert(`${kept} aposta(s) mantida(s): abertas, incertas, verificadas à mão ou de hoje (UTC).`)
    } finally {
      setClearing(false)
    }
  }

  const marketOptions = useMemo(() => uniqueSorted(bets.map((bet) => bet.marketName)), [bets])
  const selectionOptions = useMemo(
    () => uniqueSorted(bets.map((bet) => bet.selectionName)),
    [bets]
  )

  useEffect(() => {
    if (filterMarket && !marketOptions.includes(filterMarket)) setFilterMarket('')
  }, [filterMarket, marketOptions])

  useEffect(() => {
    if (filterSelection && !selectionOptions.includes(filterSelection)) setFilterSelection('')
  }, [filterSelection, selectionOptions])

  const visibleBets = useMemo(() => {
    const query = normalizeSearch(searchQuery)
    return bets.filter((bet) => {
      if (filterSide && bet.side !== filterSide) return false
      if (filterStatus && bet.status !== filterStatus) return false
      if (filterMarket && bet.marketName !== filterMarket) return false
      if (filterSelection && bet.selectionName !== filterSelection) return false
      if (query && !normalizeSearch(betSearchText(bet)).includes(query)) return false
      return true
    })
  }, [bets, searchQuery, filterSide, filterStatus, filterMarket, filterSelection])

  const hasExtraFilters = Boolean(
    searchQuery.trim() || filterSide || filterStatus || filterMarket || filterSelection
  )

  const clearExtraFilters = () => {
    setSearchQuery('')
    setFilterSide('')
    setFilterStatus('')
    setFilterMarket('')
    setFilterSelection('')
  }

  const groups = useMemo(() => {
    const map = new Map<string, StrategyBetGroup>()

    for (const bet of visibleBets) {
      const existing = map.get(bet.strategyId)
      if (existing) {
        existing.bets.push(bet)
      } else {
        map.set(bet.strategyId, {
          strategyId: bet.strategyId,
          strategyName: bet.strategyName,
          bets: [bet]
        })
      }
    }

    return Array.from(map.values())
      .map((group) => ({
        ...group,
        bets: [...group.bets].sort((a, b) => b.placedAt.localeCompare(a.placedAt))
      }))
      .sort((a, b) => a.strategyName.localeCompare(b.strategyName))
  }, [visibleBets])

  return (
    <div className="bolt-history">
      <OrdersToReviewPanel bookmaker={bookmaker} />
      <div className="bolt-history__filters">
        <div className="bolt-history__filters-row">
          <select value={filterStrategy} onChange={(e) => setFilterStrategy(e.target.value)}>
            <option value="">Todas estratégias</option>
            {strategies.map((s) => (
              <option key={s.id} value={s.id}>{s.name}</option>
            ))}
          </select>
          <select
            value={filterMarket}
            onChange={(e) => setFilterMarket(e.target.value)}
          >
            <option value="">Todos os mercados</option>
            {marketOptions.map((market) => (
              <option key={market} value={market}>{market}</option>
            ))}
          </select>
          <select
            value={filterSelection}
            onChange={(e) => setFilterSelection(e.target.value)}
          >
            <option value="">Todas as seleções</option>
            {selectionOptions.map((selection) => (
              <option key={selection} value={selection}>{selection}</option>
            ))}
          </select>
          <select
            value={filterSide}
            onChange={(e) => setFilterSide(e.target.value as '' | 'BACK' | 'LAY')}
          >
            <option value="">BACK + LAY</option>
            <option value="BACK">BACK</option>
            <option value="LAY">LAY</option>
          </select>
          <select
            value={filterStatus}
            onChange={(e) => setFilterStatus(e.target.value as BetRecord['status'] | '')}
          >
            {STATUS_FILTERS.map((option) => (
              <option key={option.value || 'all'} value={option.value}>{option.label}</option>
            ))}
          </select>
          <select
            value={filterMode}
            onChange={(e) => setFilterMode(e.target.value as OperationMode | '')}
          >
            <option value="">Real + Simulação</option>
            <option value="SIMULATION">Simulação</option>
            <option value="REAL">Real</option>
          </select>
          <select
            value={filterDatePreset}
            onChange={(e) => setFilterDatePreset(e.target.value as DateRangePreset)}
          >
            {(Object.keys(DATE_RANGE_PRESET_LABELS) as DateRangePreset[]).map((preset) => (
              <option key={preset} value={preset}>
                {DATE_RANGE_PRESET_LABELS[preset]}
              </option>
            ))}
          </select>
          {filterDatePreset === 'custom' && (
            <div className="bolt-history__date-range">
              <label className="bolt-history__date-field">
                <span>De</span>
                <input
                  type="date"
                  value={customFromDate}
                  onChange={(e) => setCustomFromDate(e.target.value)}
                />
              </label>
              <label className="bolt-history__date-field">
                <span>Até</span>
                <input
                  type="date"
                  value={customToDate}
                  onChange={(e) => setCustomToDate(e.target.value)}
                />
              </label>
            </div>
          )}
          <input
            className="bolt-history__search"
            type="search"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Buscar evento, mercado, seleção…"
          />
        </div>
        <div className="bolt-history__filters-row bolt-history__filters-row--actions">
          <button className="bolt-btn" onClick={load}>Atualizar</button>
          <button
            type="button"
            className="bolt-btn bolt-history__reset"
            onClick={clearExtraFilters}
            disabled={!hasExtraFilters}
          >
            Limpar busca
          </button>
          <span className="bolt-history__result-count">
            {visibleBets.length} de {bets.length} aposta(s)
          </span>
          <button
            type="button"
            className="bolt-btn bolt-btn--danger bolt-history__clear-all"
            disabled={clearing || visibleBets.length === 0}
            onClick={() => handleClearVisible(visibleBets.map((bet) => bet.id))}
          >
            Limpar visíveis
          </button>
        </div>
      </div>

      {groups.length === 0 ? (
        <div className="bolt-history__empty">
          {bets.length === 0
            ? 'Nenhuma aposta registrada.'
            : 'Nenhuma aposta encontrada para essa busca.'}
        </div>
      ) : (
        <div className="bolt-history__sections">
          {groups.map((group) => (
            <section key={group.strategyId} className="bolt-history__section">
              <header className="bolt-history__section-header">
                <h3 className="bolt-history__section-title">{group.strategyName}</h3>
                <div className="bolt-history__section-actions">
                  <span className="bolt-history__section-count">
                    {group.bets.length} aposta(s)
                    {betTotals(group.bets).map((totals) => (
                      <span key={totals.mode}>
                        {' · '}
                        {totals.mode === 'REAL' ? 'REAL' : 'SIM'}: correspondido {formatMoney(totals.staked, bookmaker)}, resultado {formatMoney(totals.result, bookmaker)}
                        {totals.roi === undefined ? '' : `, ROI ${(totals.roi * 100).toFixed(1)}%`}
                        {totals.unknown > 0 ? ` (${totals.unknown} liquidada(s) sem quantidade conhecida, fora do cálculo)` : ''}
                      </span>
                    ))}
                  </span>
                  <button
                    type="button"
                    className="bolt-btn bolt-btn--danger bolt-btn--small"
                    disabled={clearing}
                    onClick={() =>
                      handleClearVisible(
                        group.bets.map((bet) => bet.id),
                        group.strategyName
                      )
                    }
                  >
                    Limpar visíveis
                  </button>
                </div>
              </header>

              <div className="bolt-history__table-wrap">
                <table className="bolt-history__table">
                  <thead>
                    <tr>
                      <th>Data</th>
                      <th>Evento</th>
                      <th>Mercado</th>
                      <th>Seleção</th>
                      <th>Side</th>
                      <th>Odd</th>
                      <th>Stake</th>
                      <th>Resultado</th>
                      <th>Status</th>
                      <th>Bet ID</th>
                      <th>Modo</th>
                      <th>Histórico</th>
                    </tr>
                  </thead>
                  <tbody>
                    {group.bets.map((bet) => (
                      <Fragment key={bet.id}>
                      <tr>
                        <td>{formatDate(bet.placedAt)}</td>
                        <td>{bet.eventName}</td>
                        <td>{bet.marketName}</td>
                        <td>{bet.selectionName}</td>
                        <td>{bet.side}</td>
                        <td>{bet.odds.toFixed(2)}</td>
                        <td>
                          <div>{formatMoney(bet.stake, bookmaker)}</div>
                          <StakeSplit bet={bet} bookmaker={bookmaker} />
                        </td>
                        <td
                          className={
                            typeof bet.result === 'number'
                              ? bet.result >= 0
                                ? 'bolt-history__positive'
                                : 'bolt-history__negative'
                              : ''
                          }
                        >
                          {typeof bet.result === 'number' ? formatMoney(bet.result, bookmaker) : '—'}
                        </td>
                        <td className={betStatusClass(bet.status)}>
                          <div>{formatBetStatus(bet.status)}</div>
                          {bet.statusMessage ? (
                            <div className="bolt-history__status-reason">{bet.statusMessage}</div>
                          ) : null}
                        </td>
                        <td className="bolt-history__bet-id">{bet.externalBetId ?? '—'}</td>
                        <td
                          className={
                            bet.mode === 'REAL'
                              ? 'bolt-history__mode-real'
                              : 'bolt-history__mode-sim'
                          }
                        >
                          {bet.mode}
                        </td>
                        <td>
                          <button
                            type="button"
                            className="bolt-btn bolt-btn--small"
                            aria-expanded={openBetId === bet.id}
                            onClick={() => setOpenBetId(openBetId === bet.id ? '' : bet.id)}
                          >
                            Eventos
                          </button>
                        </td>
                      </tr>
                      {openBetId === bet.id ? (
                        <tr>
                          <td colSpan={12}>
                            <OrderEvents bet={bet} />
                          </td>
                        </tr>
                      ) : null}
                      </Fragment>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>
          ))}
        </div>
      )}
    </div>
  )
}
