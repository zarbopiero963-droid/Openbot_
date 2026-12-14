import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type { Bookmaker, DashboardStats, Game, Strategy } from '@bolt-types/index'
import { findMarketDefinition, getMarketUILabel } from '@betfair/betfairMarketCatalog'
import { findMagicMarketDefinition } from '@magicmarkets/magicMarketCatalog'
import { findBetdexMarketDefinition } from '@betdex/betdexMarketCatalog'
import { findFourcastersMarketDefinition } from '@fourcasters/fourcastersMarketCatalog'
import { findBetionalMarketDefinition } from '../../betional/betionalMarketCatalog'
import {
  BOOKMAKER_CURRENCY,
  bookmakerLabel,
  houseGameLink,
  isApiExchange,
  isFourcastersFamily,
  usesHouseLinks
} from '@bolt-types/houses'
import { buildBetfairFootballEventUrl } from '@betfair/betfairSite'
import { countryNameFromCode } from '../utils/countryName'
import './DashboardPage.css'

const GAMES_PAGE_SIZE = 15
type MonitoredGamesView = 'live' | 'upcoming'

function formatCurrency(value: number, bookmaker: Bookmaker): string {
  if (isApiExchange(bookmaker) || bookmaker === 'betional' || bookmaker === 'ex96') {
    return `${BOOKMAKER_CURRENCY[bookmaker]} ${value.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
  }
  return new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(value)
}

function formatKickoff(value?: string): string {
  if (!value) return '—'
  const time = Date.parse(value)
  if (!Number.isFinite(time)) return '—'
  return new Date(time).toLocaleString('pt-BR', {
    day: '2-digit',
    month: '2-digit',
    hour: '2-digit',
    minute: '2-digit'
  })
}

function formatScore(game: Game): string {
  if (game.homeScore === undefined || game.awayScore === undefined) return '—'
  return `${game.homeScore}–${game.awayScore}`
}

function gamePhase(game: Game, liveIds: Set<string>): 'LIVE' | 'PRÉ-LIVE' {
  return liveIds.has(String(game.id)) ? 'LIVE' : 'PRÉ-LIVE'
}

function gameMatchesQuery(game: Game, query: string, liveIds: Set<string>): boolean {
  const term = query.trim().toLowerCase()
  if (!term) return true
  return [
    game.homeTeam,
    game.awayTeam,
    game.competition,
    game.countryCode,
    countryNameFromCode(game.countryCode),
    gamePhase(game, liveIds),
    game.id,
    game.magicEventId,
    game.betdexEventId,
    game.fourcastersGameId,
    game.betionalEventId,
    game.fixtureId,
    `${game.homeTeam} x ${game.awayTeam}`
  ]
    .filter(Boolean)
    .join(' ')
    .toLowerCase()
    .includes(term)
}

function StatusIndicator({ status, label }: { status: string; label: string }) {
  const dotClass =
    status === 'connected'
      ? 'bolt-status-dot--connected'
      : status === 'error'
        ? 'bolt-status-dot--error'
        : 'bolt-status-dot--disconnected'

  const statusLabel =
    status === 'connected' ? 'Conectado' : status === 'error' ? 'Erro' : 'Desconectado'

  return (
    <div className="bolt-status-row">
      <span className={`bolt-status-dot ${dotClass}`} />
      <span>
        {label}: {statusLabel}
      </span>
    </div>
  )
}

export function DashboardPage({ bookmaker }: { bookmaker: Bookmaker }) {
  const [stats, setStats] = useState<DashboardStats | null>(null)
  const [strategies, setStrategies] = useState<Strategy[]>([])
  const [liveGames, setLiveGames] = useState<Game[]>([])
  const [upcomingGames, setUpcomingGames] = useState<Game[]>([])
  const [gamesView, setGamesView] = useState<MonitoredGamesView>('live')
  const [gamesPage, setGamesPage] = useState(1)
  const [loadingGames, setLoadingGames] = useState(false)
  const [searchOpen, setSearchOpen] = useState(false)
  const [gameQuery, setGameQuery] = useState('')
  const searchInputRef = useRef<HTMLInputElement>(null)

  const loadGames = useCallback(async () => {
    if (typeof window.boltAPI.getMonitoredGames !== 'function') return
    setLoadingGames(true)
    try {
      const games = await window.boltAPI.getMonitoredGames()
      setLiveGames(games.live)
      setUpcomingGames(games.upcoming)
    } finally {
      setLoadingGames(false)
    }
  }, [])

  const loadData = useCallback(async () => {
    try {
      const [dashboard, strats] = await Promise.all([
        window.boltAPI.getDashboard(),
        window.boltAPI.listStrategies()
      ])
      setStats(dashboard)
      setStrategies(strats.filter((s) => s.enabled))
      if (dashboard.liveGames && dashboard.liveGames.length > 0) {
        setLiveGames(dashboard.liveGames)
      }
      if (dashboard.upcomingGames && dashboard.upcomingGames.length > 0) {
        setUpcomingGames(dashboard.upcomingGames)
      }
    } catch {
      setStats((current) => current ?? {
        futoddsStatus: 'disconnected',
        betfairStatus: 'disconnected',
        mode: 'SIMULATION',
        balance: 0,
        activeStrategies: 0,
        monitoredGames: 0,
        operationsToday: 0,
        profitLossToday: 0
      })
    }
  }, [])

  useEffect(() => {
    void loadData()
    void loadGames()
    const interval = setInterval(() => {
      void loadData()
      void loadGames()
    }, 15000)
    return () => clearInterval(interval)
  }, [loadData, loadGames])

  const liveIds = useMemo(() => new Set(liveGames.map((game) => String(game.id))), [liveGames])
  const catalogGames = gamesView === 'live' ? liveGames : upcomingGames
  const monitoredGames = useMemo(
    () => catalogGames.filter((game) => gameMatchesQuery(game, gameQuery, liveIds)),
    [catalogGames, gameQuery, liveIds]
  )
  const gamesPageCount = Math.max(1, Math.ceil(monitoredGames.length / GAMES_PAGE_SIZE))

  useEffect(() => {
    setGamesPage((current) => Math.min(current, gamesPageCount))
  }, [gamesPageCount])

  const pagedGames = useMemo(() => {
    const start = (gamesPage - 1) * GAMES_PAGE_SIZE
    return monitoredGames.slice(start, start + GAMES_PAGE_SIZE)
  }, [gamesPage, monitoredGames])

  if (!stats) {
    return <div className="bolt-placeholder-card">Carregando dashboard...</div>
  }

  const plClass =
    stats.profitLossToday >= 0 ? 'bolt-stat-card__value--positive' : 'bolt-stat-card__value--negative'

  return (
    <div className="bolt-dashboard">
      <div className="bolt-dashboard__main">
        <div className="bolt-dashboard__grid bolt-dashboard__grid--main">
          <div className="bolt-stat-card">
            <div className="bolt-stat-card__label">Status Futodds</div>
            <StatusIndicator status={stats.futoddsStatus} label="Futodds" />
          </div>
          <div className="bolt-stat-card">
            <div className="bolt-stat-card__label">
              Status {bookmakerLabel(bookmaker)}
            </div>
            <StatusIndicator status={stats.betfairStatus} label={bookmakerLabel(bookmaker)} />
          </div>
          <div className="bolt-stat-card">
            <div
              className="bolt-stat-card__label"
              title={
                isFourcastersFamily(bookmaker)
                  ? `Saldo livre: saldo da conta ${bookmakerLabel(bookmaker)} menos o que já está em jogo (o site mostra sem descontar)`
                  : undefined
              }
            >
              {isFourcastersFamily(bookmaker) ? 'Saldo livre' : 'Saldo'}
            </div>
            <div className="bolt-stat-card__value">{formatCurrency(stats.balance, bookmaker)}</div>
          </div>
          <div className="bolt-stat-card">
            <div className="bolt-stat-card__label">Operações hoje</div>
            <div className="bolt-stat-card__value">{stats.operationsToday}</div>
          </div>
          <div className="bolt-stat-card">
            <div className="bolt-stat-card__label">Lucro/prejuízo</div>
            <div className={`bolt-stat-card__value ${plClass}`}>
              {stats.profitLossToday >= 0 ? '+' : ''}
              {formatCurrency(stats.profitLossToday, bookmaker)}
            </div>
          </div>
          <div className="bolt-stat-card">
            <div className="bolt-stat-card__label">Estratégias / jogos</div>
            <div className="bolt-stat-card__value" style={{ fontSize: 18 }}>
              {stats.activeStrategies} · {stats.monitoredGames}
            </div>
          </div>
        </div>

        <div className="bolt-dashboard__section">
          <div className="bolt-dashboard__section-title">Estratégias ativas</div>
          {strategies.length === 0 ? (
            <div className="bolt-placeholder-card">
              Nenhuma estratégia ativa. Crie uma em Estratégias.
            </div>
          ) : (
            <div className="bolt-dashboard__grid bolt-dashboard__grid--strategies">
              {strategies.map((s) => {
                const definition =
                  bookmaker === 'magicmarkets'
                    ? findMagicMarketDefinition(s.market)
                    : bookmaker === 'betdex'
                      ? findBetdexMarketDefinition(s.market)
                      : isFourcastersFamily(bookmaker)
                        ? findFourcastersMarketDefinition(s.market)
                        : bookmaker === 'betional'
                          ? findBetionalMarketDefinition(s.market)
                          : findMarketDefinition(s.market)
                const marketLabel = definition
                  ? getMarketUILabel(s.market, definition.displayName)
                  : s.market.startsWith('VAR_')
                    ? s.market.replace('VAR_', '')
                    : s.market
                const sideLabel =
                  isApiExchange(bookmaker)
                    ? s.side === 'LAY'
                      ? 'contra'
                      : 'a favor'
                    : s.side

                return (
                  <div key={s.id} className="bolt-stat-card bolt-stat-card--strategy">
                    <div className="bolt-stat-card__label" title={s.name}>
                      {s.name}
                    </div>
                    <div className="bolt-stat-card__meta" title={`${marketLabel} · ${sideLabel}`}>
                      <span className="bolt-stat-card__market">{marketLabel}</span>
                      <span className="bolt-stat-card__side">{sideLabel}</span>
                    </div>
                  </div>
                )
              })}
            </div>
          )}
        </div>

        <div className="bolt-dashboard__section">
          <div className="bolt-dashboard__section-head">
            <div className="bolt-dashboard__section-title">Jogos em monitoramento</div>
            <div className="bolt-dashboard__games-actions">
              <button
                type="button"
                className="bolt-dashboard__games-toggle"
                onClick={() => {
                  const next: MonitoredGamesView = gamesView === 'live' ? 'upcoming' : 'live'
                  setGamesView(next)
                  setGamesPage(1)
                  if (next === 'upcoming') void loadGames()
                }}
              >
                {gamesView === 'live'
                  ? `Ao vivo (${liveGames.length})`
                  : `Futuros (${upcomingGames.length})`}
              </button>
              {searchOpen ? (
                <input
                  ref={searchInputRef}
                  className="bolt-dashboard__games-search"
                  type="search"
                  value={gameQuery}
                  placeholder="Time ou competição"
                  onChange={(e) => {
                    setGameQuery(e.target.value)
                    setGamesPage(1)
                  }}
                />
              ) : null}
              <button
                type="button"
                className="bolt-dashboard__games-toggle"
                onClick={() => {
                  if (!searchOpen) {
                    setSearchOpen(true)
                    requestAnimationFrame(() => searchInputRef.current?.focus())
                    return
                  }
                  setGamesPage(1)
                  searchInputRef.current?.focus()
                }}
              >
                Buscar
              </button>
            </div>
          </div>

          {pagedGames.length === 0 ? (
            <div className="bolt-placeholder-card">
              {gameQuery.trim()
                ? `Nenhum jogo encontrado para “${gameQuery.trim()}”.`
                : gamesView === 'live'
                  ? 'Nenhum jogo ao vivo no cache da Futodds.'
                  : loadingGames
                    ? 'Carregando jogos futuros...'
                    : 'Nenhum jogo futuro no cache da Futodds.'}
            </div>
          ) : (
            <div className="bolt-dashboard__games">
              <div className="bolt-dashboard__games-wrap">
                <table className="bolt-dashboard__games-table">
                  <colgroup>
                    <col className="bolt-dashboard__col-phase" />
                    <col className="bolt-dashboard__col-time" />
                    <col className="bolt-dashboard__col-score" />
                    <col className="bolt-dashboard__col-match" />
                    <col className="bolt-dashboard__col-country" />
                    <col className="bolt-dashboard__col-comp" />
                    <col className="bolt-dashboard__col-event" />
                    <col className="bolt-dashboard__col-link" />
                  </colgroup>
                  <thead>
                    <tr>
                      <th>Status</th>
                      <th>{gamesView === 'live' ? 'Min' : 'Início'}</th>
                      <th>Placar</th>
                      <th>Jogo</th>
                      <th>País</th>
                      <th>Competição</th>
                      <th>Event ID</th>
                      <th>{bookmakerLabel(bookmaker)}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {pagedGames.map((game) => {
                      const country = countryNameFromCode(game.countryCode)
                      const matchLabel = `${game.homeTeam} x ${game.awayTeam}`
                      const phase = gamePhase(game, liveIds)
                      const houseLink = houseGameLink(game, bookmaker)
                      const eventId = usesHouseLinks(bookmaker) ? houseLink.id : game.id
                      const eventUrl = usesHouseLinks(bookmaker)
                        ? houseLink.url
                        : buildBetfairFootballEventUrl(game.id)
                      return (
                        <tr key={game.id}>
                          <td>
                            <span
                              className={
                                phase === 'LIVE'
                                  ? 'bolt-dashboard__phase bolt-dashboard__phase--live'
                                  : 'bolt-dashboard__phase bolt-dashboard__phase--prelive'
                              }
                            >
                              {phase}
                            </span>
                          </td>
                          <td>
                            {gamesView === 'live'
                              ? game.minute !== undefined
                                ? `${game.minute}'`
                                : '—'
                              : formatKickoff(game.kickoffAt)}
                          </td>
                          <td>{formatScore(game)}</td>
                          <td title={matchLabel}>{matchLabel}</td>
                          <td title={country}>{country}</td>
                          <td title={game.competition || ''}>{game.competition || '—'}</td>
                          <td className="bolt-dashboard__event-id" title={eventId || undefined}>
                            {eventId || '—'}
                          </td>
                          <td>
                            {eventUrl ? (
                              <button
                                type="button"
                                className="bolt-dashboard__event-link"
                                title={eventUrl}
                                onClick={() => {
                                  void window.boltAPI.openMonitoredGame(game.id).catch((err) => {
                                    const message = err instanceof Error ? err.message : String(err)
                                    window.alert(message || 'Não foi possível abrir o jogo')
                                  })
                                }}
                              >
                                Abrir
                              </button>
                            ) : (
                              <span
                                className="bolt-dashboard__event-missing"
                                title="Este jogo não tem página nesta casa"
                              >
                                —
                              </span>
                            )}
                          </td>
                        </tr>
                      )
                    })}
                  </tbody>
                </table>
              </div>
              {monitoredGames.length > GAMES_PAGE_SIZE ? (
                <div className="bolt-dashboard__pager">
                  <button
                    type="button"
                    className="bolt-dashboard__pager-btn"
                    disabled={gamesPage <= 1}
                    onClick={() => setGamesPage((page) => Math.max(1, page - 1))}
                  >
                    Anterior
                  </button>
                  <span>
                    Página {gamesPage} de {gamesPageCount} · {monitoredGames.length} jogo(s)
                  </span>
                  <button
                    type="button"
                    className="bolt-dashboard__pager-btn"
                    disabled={gamesPage >= gamesPageCount}
                    onClick={() => setGamesPage((page) => Math.min(gamesPageCount, page + 1))}
                  >
                    Próxima
                  </button>
                </div>
              ) : (
                <div className="bolt-dashboard__pager bolt-dashboard__pager--count">
                  {monitoredGames.length} jogo(s)
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  )
}
