import { randomUUID } from 'crypto'
import { open, readFile, stat, unlink } from 'fs/promises'
import { setTimeout as delay } from 'timers/promises'
import type { SqlValue } from 'sql.js'
import type { SimulationBookSnapshot } from '../execution/SimulationMatchingEngine'
import type {
  AppSettings,
  BetRecord,
  BetSide,
  Bookmaker,
  LogEntry,
  OperationMode,
  Strategy,
  StrategyCondition,
  StrategyStake,
  Tip,
  TipSource
} from '@bolt-types/index'
import { getDefaultSettings, mergeSettingsWithDefaults } from '@config/index'
import { normalizeStrategyMarketSelection } from '@betfair/betfairMarketCatalog'
import { normalizeFixedStake } from '@strategies/stakeCalculator'
import {
  clampOrderDurationSeconds,
  normalizeExchangeMode
} from '@strategies/orderExecutionOptions'
import { isTipPastRetention } from '@tips/tipRetention'
import {
  initDatabase,
  queryAll,
  queryGet,
  runSql,
  runTransaction,
  closeDatabase,
  reloadDatabase
} from './database'

/** Ids de dica ganham prefixo por casa para não colidir na tabela `tips`. */
const TIP_ID_PREFIX: Record<Bookmaker, string> = {
  betfair: '',
  magicmarkets: 'mm:',
  betdex: 'bdx:',
  fourcasters: '4c:',
  golazo: 'glz:',
  betional: 'btn:',
  ex96: 'ex96:'
}

type EventUpsert = {
  id: string
  homeTeam: string
  awayTeam: string
  competition?: string
  status: string
  homeScore?: number
  awayScore?: number
  minute?: number
  kickoffAt?: string
}

function writeEventRow(event: EventUpsert): void {
  const id = String(event.id ?? '').trim()
  const homeTeam = String(event.homeTeam ?? '').trim()
  const awayTeam = String(event.awayTeam ?? '').trim()
  if (!id || !homeTeam || !awayTeam) return
  runSql(
    `INSERT INTO events
    (id, external_id, home_team, away_team, competition, status, home_score, away_score, minute, last_updated_at, kickoff_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, datetime('now'), ?)
    ON CONFLICT(id) DO UPDATE SET
      home_team = excluded.home_team,
      away_team = excluded.away_team,
      competition = COALESCE(excluded.competition, events.competition),
      status = excluded.status,
      home_score = excluded.home_score,
      away_score = excluded.away_score,
      minute = excluded.minute,
      last_updated_at = datetime('now'),
      kickoff_at = COALESCE(excluded.kickoff_at, events.kickoff_at)`,
    [
      id,
      id,
      homeTeam,
      awayTeam,
      event.competition ?? null,
      event.status || 'UNKNOWN',
      event.homeScore ?? null,
      event.awayScore ?? null,
      event.minute ?? null,
      event.kickoffAt ?? null
    ]
  )
}

function rowToStrategy(
  row: Record<string, unknown>,
  conditions: StrategyCondition[]
): Strategy {
  return normalizeStrategyMarketSelection({
    id: row.id as string,
    name: row.name as string,
    description: typeof row.description === 'string' ? row.description : '',
    enabled: Boolean(row.enabled),
    market: row.market as string,
    selection: (row.selection_template as string | undefined) ?? 'Empate',
    side: row.side as BetSide,
    conditions,
    stake: {
      type: row.stake_type as StrategyStake['type'],
      value: normalizeFixedStake(row.stake_value as number)
    },
    minOdds: row.min_odds !== null && row.min_odds !== undefined ? (row.min_odds as number) : undefined,
    maxOdds: row.max_odds !== null && row.max_odds !== undefined ? (row.max_odds as number) : undefined,
    disadvantageTicks:
      row.disadvantage_ticks !== null && row.disadvantage_ticks !== undefined
        ? (row.disadvantage_ticks as number)
        : 0,
    cooldownMinutes: row.cooldown_minutes as number | undefined,
    maxEntriesPerEvent: row.max_entries_per_event as number | undefined,
    maxEntriesPerMarket:
      row.max_entries_per_market !== null && row.max_entries_per_market !== undefined
        ? (row.max_entries_per_market as number)
        : 1,
    maxEntriesTotal: row.max_entries_total as number | undefined,
    useImportedTips: Boolean(row.use_imported_