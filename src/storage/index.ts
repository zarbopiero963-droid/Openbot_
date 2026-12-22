import { AsyncLocalStorage } from 'async_hooks'
import { randomUUID } from 'crypto'
import { existsSync, readFileSync, rmSync } from 'fs'
import { mkdir, open, readFile, stat, unlink } from 'fs/promises'
import { setTimeout as delay } from 'timers/promises'
import type { SqlValue } from 'sql.js'
import type { SimulationBookSnapshot } from '../execution/SimulationMatchingEngine'
import type {
  AppSettings,
  BetRecord,
  BetSide,
  Bookmaker,
  BackupInfo,
  BackupStatus,
  OperationMode,
  OrderDecision,
  OrderEvent,
  OrderToReview,
  Strategy,
  StrategyCondition,
  StrategyStake,
  Tip,
  TipSource
} from '@bolt-types/index'
import { getDefaultSettings, mergeSettingsWithDefaults } from '@config/index'
import { redact } from '@secrets/redact'
import { normalizeStrategyMarketSelection } from '@betfair/betfairMarketCatalog'
import { normalizeFixedStake } from '@strategies/stakeCalculator'
import {
  clampOrderDurationSeconds,
  normalizeExchangeMode
} from '@strategies/orderExecutionOptions'
import { isTipPastRetention } from '@tips/tipRetention'
import { MemoryTipUrls, isIncompleteTipUrl, redactTipUrl, type TipUrlStore } from '@tips/tipUrl'
import {
  isKillSwitchReason,
  killSwitch,
  type KillSwitchReason,
  type KillSwitchRecord,
  type KillSwitchState
} from '../execution/killSwitch'
import { realGate } from '../execution/realGate'
import type { RiskSnapshot } from '../execution/RiskManager'
import { logger } from '@logging/index'
import {
  databaseProblem,
  exportDatabase,
  isDatabaseFileMissing,
  isDatabaseOutdated,
  initDatabase,
  loadEngine,
  queryAll,
  queryGet,
  runSql,
  runTransaction,
  closeDatabase,
  reloadDatabase
} from './database'

import {
  AUTO_BACKUP_EVERY_MS,
  backupDirectory,
  listBackups,
  pastAutoBackups,
  pruneAutoBackups,
  readBackup,
  readRestoreRequest,
  removeRestoreRequest,
  replaceFile,
  sha256,
  writeBackup,
  writeRestoreRequest
} from './backup'

/** RC-C01: who writes a change of an order, recorded with its event. */
export type OrderEventSource = 'EXECUTION' | 'SETTLEMENT' | 'RECONCILIATION' | 'SIM_LEDGER' | 'OPERATOR' | 'APPLICATION'

/** Details of the events (never the events) expire after this time; the database refuses less than 30 days. */
const EVENT_PAYLOAD_DAYS = 365
const MAX_PAYLOAD_LENGTH = 4_000
/** RC-R02: how long an order resolved by hand stays in the list of the orders to check, to be reopened. */
const RESOLUTION_SHOWN_DAYS = 30

/** Runs `write` in one transaction whose events carry `source`; changes and events are stored together or not at all. */
function writeAs(source: OrderEventSource, write: () => void, accountKey?: string): void {
  runTransaction(() => {
    runSql('UPDATE order_event_context SET source = ?, account_key = ? WHERE id = 1', [source, accountKey || null])
    write()
    runSql('UPDATE order_event_context SET source = NULL, account_key = NULL WHERE id = 1')
  })
}

/** Always valid JSON: the redaction may break the syntax, then the redacted text is kept as a string. */
function sanitizedPayload(payload: unknown): string {
  const text = redact(JSON.stringify(payload ?? null))
  try {
    if (text.length > MAX_PAYLOAD_LENGTH) throw new Error('too long')
    JSON.parse(text)
    return text
  } catch {
    return JSON.stringify({ text: text.slice(0, MAX_PAYLOAD_LENGTH) })
  }
}

/** A payload already stored. */
function cleanPayload(text: string): string {
  try {
    return sanitizedPayload(JSON.parse(text))
  } catch {
    return sanitizedPayload({ text })
  }
}

/** The local SIM ledger: its account is the one declared by the SIM provider. */
function writeAsLedger(bookmaker: Bookmaker, write: () => void): void {
  writeAs('SIM_LEDGER', write, `simulation:${bookmaker}`)
}

function insertEvent(
  event: { type: string; source: OrderEventSource; betId?: string; from?: string; to?: string; outcome?: string; mode?: OperationMode; bookmaker?: Bookmaker | null; accountKey?: string },
  payload?: unknown
): void {
  // Order events copy the identity of the row they are about.
  runSql(
    `INSERT INTO order_events (event_type, bet_id, client_reference, external_bet_id, mode, bookmaker, account_key, from_status, to_status, outcome, source)
     SELECT ?, ?, b.client_reference, b.external_bet_id, COALESCE(?, b.mode), COALESCE(?, b.bookmaker),
       COALESCE(?, (SELECT account_key FROM order_events WHERE bet_id = b.id AND account_key IS NOT NULL ORDER BY id DESC LIMIT 1)), COALESCE(?, b.status), COALESCE(?, b.status), ?, ?
     FROM (SELECT 1) LEFT JOIN bets b ON b.id = ?`,
    [event.type, event.betId ?? null, event.mode ?? null, event.bookmaker ?? null, event.accountKey || null, event.from ?? null, event.to ?? null,
      event.outcome ?? null, event.source, event.betId ?? null]
  )
  if (payload === undefined) return
  runSql('INSERT INTO order_event_payloads (event_id, payload_sanitized) VALUES (last_insert_rowid(), ?)', [
    sanitizedPayload(payload)
  ])
}

/** What the provider says of a REAL order. Without `matchedStake` nothing is known of its quantities. */
export interface OrderFill {
  matchedStake?: number
  matchedOdds?: number
  remainingStake?: number
}

/** RC-C03: what the settlement service stores after a read. */
export interface SettlementChange {
  status: BetRecord['status']
  result?: number
  externalBetId?: string
  odds?: number
  message?: string
  fill?: OrderFill
}
const SETTLEMENT_FIELDS = ['status', 'externalBetId', 'result', 'stake', 'odds', 'limitOdds', 'matchedStake', 'matchedOdds', 'remainingStake', 'reviewMark'] as const
const OVERDUE_UNMATCHED_MS = 3_600_000
const OVERDUE_ACCEPTED_MS = 6 * 3_600_000

const CLOSED_STATUSES: ReadonlySet<BetRecord['status']> = new Set(['SETTLED', 'LAPSED', 'CANCELLED', 'VOIDED', 'REJECTED'])
const isAmount = (value: number | undefined): value is number => typeof value === 'number' && Number.isFinite(value) && value >= 0

/**
 * RC-C02: SET clause for the quantities of a REAL row that takes `status`. They are written together: a new
 * matched stake never stays next to an older remainder. An answer without a usable matched stake keeps what is
 * known only while the status is the same (or the order was already complete); otherwise they become unknown.
 */
function setFill(status: BetRecord['status'], fill: OrderFill = {}): { sql: string; params: SqlValue[] } {
  const { matchedStake, matchedOdds, remainingStake } = fill
  // Matched or settled for zero contradicts itself.
  if (!isAmount(matchedStake) || (matchedStake === 0 && (status === 'ACCEPTED' || status === 'SETTLED'))) {
    const keep = (column: string): string =>
      `${column} = CASE WHEN status = ? OR (? = 'SETTLED' AND matched_stake > 0 AND remaining_stake = 0) THEN ${column} END`
    return { sql: ['matched_stake', 'matched_odds', 'remaining_stake'].map(keep).join(', '), params: [status, status, status, status, status, status] }
  }
  return {
    sql: 'matched_stake = ?, matched_odds = ?, remaining_stake = ?',
    params: [
      matchedStake,
      matchedStake > 0 && isAmount(matchedOdds) && matchedOdds > 1 ? matchedOdds : null,
      CLOSED_STATUSES.has(status) ? 0 : isAmount(remainingStake) ? remainingStake : null
    ]
  }
}

const optionalAmount = <K extends string>(key: K, value: unknown): { [key in K]?: number } =>
  (value === null || value === undefined ? {} : { [key]: Number(value) }) as { [key in K]?: number }

/** Money at risk for one unit of stake. */
const unitRisk = (price: string): string => `CASE WHEN b.side = 'LAY' THEN MAX(${price} - 1, 0) ELSE 1 END`
/** Price of what is not matched, or not known to be: the one sent (older rows do not have it). */
const SENT_ODDS = 'COALESCE(b.limit_odds, b.odds)'
/**
 * RC-C02: risk of a REAL row `b`: the matched stake at its price plus the open remainder at the price sent. The
 * whole stake counts while the order is uncertain, and when its quantities are not known or contradict its status.
 */
const REAL_RISK = `CASE
  WHEN b.matched_stake IS NOT NULL AND b.status NOT IN ('PENDING', 'UNKNOWN')
    AND (b.matched_stake > 0 OR (b.status = 'UNMATCHED' AND COALESCE(b.remaining_stake, b.stake) > 0))
  THEN b.matched_stake * (${unitRisk(`COALESCE(b.matched_odds, ${SENT_ODDS})`)})
    + COALESCE(b.remaining_stake, MAX(b.stake - b.matched_stake, 0)) * (${unitRisk(SENT_ODDS)})
  ELSE b.stake * (${unitRisk(SENT_ODDS)}) END`

type ResolutionRow = {
  id: number
  decision: OrderDecision
  author: string
  reason: string
  created_at: string
  from_status: BetRecord['status']
  to_status: BetRecord['status']
  from_external_bet_id: string | null
  to_external_bet_id: string | null
  from_review_mark: string | null
  from_message: string | null
}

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
    useImportedTips: Boolean(row.use_imported_tips),
    tipProvider: typeof row.tip_provider === 'string' ? row.tip_provider : '',
    useTipMarket: Boolean(row.use_tip_market),
    useTipPrice: Boolean(row.use_tip_price),
    persistInPlay: Boolean(row.persist_in_play),
    exchangeMode: normalizeExchangeMode(row.exchange_mode),
    orderDurationSeconds: clampOrderDurationSeconds(row.order_duration_seconds),
    createdAt: row.created_at as string,
    updatedAt: row.updated_at as string
  })
}

export interface DatabaseStatus {
  initialized: boolean
  path?: string
  error?: string
}

/**
 * RC-N03 (S3): on Windows, while the previous owner's lock file is being deleted ("delete
 * pending"), opening or reading it fails with EPERM/EACCES/EBUSY instead of EEXIST/ENOENT
 * (evidence: Issue #16, diagnostic round 3). That state is transient: keep waiting for the lock
 * within the same deadline. Elsewhere these codes are real errors and are still thrown.
 */
function isTransientWindowsLockError(error: unknown): boolean {
  if (process.platform !== 'win32') return false
  const code = (error as NodeJS.ErrnoException | undefined)?.code
  return code === 'EPERM' || code === 'EACCES' || code === 'EBUSY'
}

const ORDER_LOCK_WAIT_MS = 120_000

async function acquireOrderExecutionLock(lockPath: string, deadline = Date.now() + ORDER_LOCK_WAIT_MS): Promise<() => Promise<void>> {
  const token = randomUUID()
  let lastTransientCode: string | undefined
  while (Date.now() < deadline) {
    try {
      const handle = await open(lockPath, 'wx', 0o600)
      await handle.writeFile(JSON.stringify({ pid: process.pid, token, createdAt: Date.now() }))
      await handle.close()
      return async () => {
        try {
          const owner = JSON.parse(await readFile(lockPath, 'utf8')) as { token?: string }
          if (owner.token === token) await unlink(lockPath)
        } catch (error) {
          if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error
        }
      }
    } catch (error) {
      if (isTransientWindowsLockError(error)) {
        lastTransientCode = (error as NodeJS.ErrnoException).code
        await delay(25)
        continue
      }
      if ((error as NodeJS.ErrnoException).code !== 'EEXIST') throw error
      try {
        const owner = JSON.parse(await readFile(lockPath, 'utf8')) as { pid?: number; createdAt?: number }
        let alive = false
        if (Number.isInteger(owner.pid) && owner.pid! > 0) {
          try { process.kill(owner.pid!, 0); alive = true }
          catch (probeError) {
            if ((probeError as NodeJS.ErrnoException).code === 'EPERM') alive = true
            else if ((probeError as NodeJS.ErrnoException).code !== 'ESRCH') throw probeError
          }
        }
        if (!alive && Date.now() - (owner.createdAt ?? 0) > 1000) {
          await unlink(lockPath).catch((unlinkError) => {
            if ((unlinkError as NodeJS.ErrnoException).code !== 'ENOENT') throw unlinkError
          })
          continue
        }
      } catch (readError) {
        if ((readError as NodeJS.ErrnoException).code === 'ENOENT') continue
        if (isTransientWindowsLockError(readError)) {
          lastTransientCode = (readError as NodeJS.ErrnoException).code
        } else if (readError instanceof SyntaxError) {
          const info = await stat(lockPath).catch(() => undefined)
          if (info && Date.now() - info.mtimeMs > 30000) await unlink(lockPath).catch(() => undefined)
        } else {
          throw readError
        }
      }
      await delay(25)
    }
  }
  throw new Error(
    `Timed out waiting for cross-process order execution lock${lastTransientCode ? ` (last transient error: ${lastTransientCode})` : ''}`
  )
}

/** SQLite messages for a damaged database file (as opposed to a lock, permission or schema error). */
function isDatabaseIntegrityError(error: unknown): boolean {
  const message = error instanceof Error ? error.message : String(error)
  return /file is not a database|malformed|integrity_check|disk image|arquivo do banco de dados ausente/i.test(message)
}

const MODE_WRITES_CLOSE_MS = 2000

export class StorageManager {
  private initialized = false
  private dbPath?: string
  private bookmaker: Bookmaker | null = null

  setBookmaker(bookmaker: Bookmaker): void {
    this.bookmaker = bookmaker
  }

  getBookmaker(): Bookmaker | null {
    return this.bookmaker
  }

  async initialize(userDataPath: string): Promise<DatabaseStatus> {
    try {
      this.dbPath = `${userDataPath}/openbot.db`
      // Before anything that can fail: without its file the switch would read OFF.
      killSwitch.configure(`${this.dbPath}.kill-switch.json`)
      // RC-N03: read (and migrate) the database file only while owning the cross-process
      // order lock. On Windows an unlocked read in a second process makes the owner's
      // atomic rename in persist() fail with EPERM (evidence: Issue #16, T-N03-05).
      await mkdir(userDataPath, { recursive: true })
      const release = await acquireOrderExecutionLock(`${this.dbPath}.order.lock`)
      try {
        await loadEngine()
        await this.openDatabase(this.dbPath)
        const verdict = queryGet<{ integrity_check: string }>('PRAGMA integrity_check')?.integrity_check
        if (verdict !== 'ok') killSwitch.trip('DB_INTEGRITY', `integrity_check: ${String(verdict)}`)
        killSwitch.redactDetail()
        this.syncKillSwitch()
        this.loadLive()
        this.expireEventPayloads()
      } finally {
        await release()
      }
      this.initialized = true
      return { initialized: true, path: this.dbPath }
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err)
      if (isDatabaseIntegrityError(err)) killSwitch.trip('DB_INTEGRITY', message)
      return { initialized: false, error: message }
    }
  }

  isInitialized(): boolean {
    return this.initialized
  }

  async withOrderExecutionLock<T>(operation: () => Promise<T>): Promise<T> {
    if (!this.initialized || !this.dbPath) throw new Error('Storage must be initialized before acquiring the order lock')
    const { release, leave } = await this.nextTurn(`${this.dbPath}.order.lock`)
    const owner = { held: true }
    try {
      // sql.js keeps a process-local in-memory copy. Reload only after owning the
      // inter-process lock, otherwise a second app instance could overwrite newer rows.
      try {
        await reloadDatabase(this.dbPath, this.hideOldSecrets)
      } catch (error) {
        if (isDatabaseIntegrityError(error)) {
          this.rescue()
          killSwitch.trip('DB_INTEGRITY', error instanceof Error ? error.message : String(error))
        }
        throw error
      }
      this.syncKillSwitch()
      this.loadLive()
      try {
        return await this.lockOwner.run(owner, operation)
      } finally {
        // Records an activation that happened during the operation, while the lock is still owned.
        this.syncKillSwitch()
      }
    } finally {
      owner.held = false
      try {
        await release()
      } finally {
        leave()
      }
    }
  }

  private lastTurn: Promise<void> = Promise.resolve()

  /**
   * RC-D05: in this process the lock goes to who asked first. Without a turn, orders in a row (each with a delay) took it
   * again before anybody else, who asks only every 25 ms.
   */
  private async nextTurn(lockPath: string): Promise<{ release: () => Promise<void>; leave: () => void }> {
    const deadline = Date.now() + ORDER_LOCK_WAIT_MS
    const before = this.lastTurn
    let leave!: () => void
    const mine = new Promise<void>((resolve) => { leave = resolve })
    this.lastTurn = before.then(() => mine)
    let timer: ReturnType<typeof setTimeout> | undefined
    try {
      const late = new Promise<never>((_, reject) => {
        timer = setTimeout(() => reject(new Error('Timed out waiting for cross-process order execution lock (turn)')), ORDER_LOCK_WAIT_MS)
      })
      await Promise.race([before, late])
      if (!this.initialized) throw new Error('Storage closed while waiting for the order lock')
      return { release: await acquireOrderExecutionLock(lockPath, deadline), leave }
    } catch (error) {
      leave()
      throw error
    } finally {
      clearTimeout(timer)
    }
  }

  /** Set while the calling code runs inside the order lock; a timer started there outlives it, hence `held`. */
  private readonly lockOwner = new AsyncLocalStorage<{ held: boolean }>()

  /** One write under the order lock, also from code that already owns it: that code would wait for itself. */
  private async underLock<T>(write: () => T | Promise<T>): Promise<T> {
    if (this.lockOwner.getStore()?.held) return write()
    return this.withOrderExecutionLock(async () => write())
  }

  private tipUrls: TipUrlStore = new MemoryTipUrls()
  private registerSecrets: () => void = () => {}

  /** RC-C04: where the addresses of the tips are kept, and how the credentials become known to the redaction. */
  useSecrets(tipUrls: TipUrlStore, registerSecrets: () => void): void {
    this.tipUrls = tipUrls
    this.registerSecrets = registerSecrets
  }

  /** Migration 026 (FU-B06-A, FU-B06-D): what versions before RC-B06 wrote as it came. Nothing else changes. */
  private readonly hideOldSecrets = (): void => {
    this.registerSecrets()
    const tables = new Set(queryAll<{ name: string }>("SELECT name FROM sqlite_master WHERE type = 'table'").map((row) => row.name))
    for (const row of tables.has('tip_sources') ? queryAll<{ id: string; url: string }>('SELECT id, url FROM tip_sources') : []) {
      const shown = redactTipUrl(row.url)
      if (shown === row.url) continue
      if (isIncompleteTipUrl(shown)) {
        try {
          // Older data restored later: the address in use now may be a newer one.
          if (this.tipUrls.read(row.id, shown) === null) this.tipUrls.save(row.id, shown, row.url)
        } catch (error) {
          logger.warning(`URL de dicas não transferida (${shown}): ${redact(error instanceof Error ? error.message : String(error))}`, 'StorageManager')
        }
      }
      runSql('UPDATE tip_sources SET url = ? WHERE id = ?', [shown, row.id])
    }
    for (const [table, column] of [
      ['bets', 'status_message'], ['tip_sources', 'last_error'], ['kill_switch', 'detail'], ['logs', 'message'], ['logs', 'context']
    ].filter(([table]) => tables.has(table))) {
      for (const row of queryAll<{ row: number; text: string }>(`SELECT rowid AS row, ${column} AS text FROM ${table} WHERE ${column} IS NOT NULL`)) {
        const text = redact(String(row.text))
        if (text !== row.text) runSql(`UPDATE ${table} SET ${column} = ? WHERE rowid = ?`, [text, row.row])
      }
    }
    // Tables that accept no change: the trigger that refuses it comes back at once, in the same transaction.
    for (const [table, column, clean] of [
      ['order_resolutions', 'from_message', redact],
      ['order_event_payloads', 'payload_sanitized', cleanPayload]
    ] as Array<[string, string, (text: string) => string]>) {
      if (!tables.has(table)) continue
      const old = queryAll<{ row: number; text: string }>(`SELECT rowid AS row, ${column} AS text FROM ${table} WHERE ${column} IS NOT NULL`).filter(({ text }) => redact(text) !== text)
      if (old.length === 0) continue
      const guard = queryGet<{ sql: string }>("SELECT sql FROM sqlite_master WHERE type = 'trigger' AND name = ?", [`${table}_no_update`])
      if (!guard) throw new Error(`proteção de ${table} ausente`)
      runSql(`DROP TRIGGER ${table}_no_update`)
      for (const { row, text } of old) runSql(`UPDATE ${table} SET ${column} = ? WHERE rowid = ?`, [clean(text), row])
      runSql(guard.sql)
    }
  }

  private lastRestore: BackupStatus['lastRestore']

  /** Call it while owning the order lock. First the restore asked by the operator, if any. */
  private async openDatabase(path: string): Promise<void> {
    const request = readRestoreRequest(path)
    if (request) {
      this.lastRestore = { name: request.name }
      const before = existsSync(path) ? readFileSync(path) : null
      let replaced = false
      try {
        const bytes = readBackup(path, request.name)
        if (sha256(bytes) !== request.sha256) throw new Error('a cópia mudou depois do pedido')
        const problem = databaseProblem(bytes)
        if (problem) throw new Error(problem)
        // Orders sent after the copy was made are not in it: they would count neither for the limits nor as duplicates.
        killSwitch.tripAlways('DB_RESTORED', `Banco de dados restaurado da cópia ${request.name}: confira na casa as ordens feitas depois dela`)
        if (before && !before.equals(bytes)) writeBackup(path, 'pre-restore', before)
        replaced = true
        replaceFile(path, bytes)
        await initDatabase(path, this.hideOldSecrets)
        runSql('UPDATE live_gate SET enabled = 0, changed_at = ? WHERE id = 1 AND enabled <> 0', [new Date().toISOString()])
        logger.warning(`Banco de dados restaurado da cópia ${request.name}`, 'StorageManager')
      } catch (error) {
        this.lastRestore.error = redact(error instanceof Error ? error.message : String(error))
        logger.error(`Restauração não feita (${request.name}): ${this.lastRestore.error}`, 'StorageManager')
        if (replaced) {
          closeDatabase()
          if (before) replaceFile(path, before)
          else rmSync(path, { force: true })
        }
      }
      removeRestoreRequest(path)
      if (!this.lastRestore.error) return
    }
    // Before the new file exists: if this start is interrupted, the next one finds a database like any other.
    if (isDatabaseFileMissing(path) && listBackups(path).length > 0) {
      killSwitch.tripAlways('DB_INTEGRITY', 'Arquivo do banco de dados ausente ao iniciar: o histórico está vazio. Restaure uma cópia de segurança em Configurações')
    }
    await initDatabase(path, this.hideOldSecrets)
  }

  private rescued: string | null = null

  /** FU-C03-C: the file is lost or damaged, but the last good copy is in memory. Once for each content. */
  private rescue(): void {
    try {
      if (!this.dbPath || !this.initialized) return
      const bytes = exportDatabase()
      const id = sha256(bytes)
      if (id === this.rescued || databaseProblem(bytes)) return
      const { name } = writeBackup(this.dbPath, 'rescue', bytes)
      this.rescued = id
      logger.error(`Arquivo do banco de dados perdido ou danificado: dados em memória salvos na cópia ${name}`, 'StorageManager')
    } catch (error) {
      logger.error(`Dados em memória não salvos: ${error instanceof Error ? error.message : String(error)}`, 'StorageManager')
    }
  }

  private isFileLost(path: string): boolean {
    try {
      return isDatabaseFileMissing(path) || databaseProblem(readFileSync(path)) !== null
    } catch {
      return true
    }
  }

  /** Under the order lock, so never in the middle of an order; verified before it counts as a copy. */
  async createBackup(kind: 'manual' | 'auto'): Promise<BackupInfo> {
    return this.underLock(() => {
      const bytes = readFileSync(this.dbPath!)
      const problem = databaseProblem(bytes)
      if (problem) {
        killSwitch.trip('DB_INTEGRITY', `Cópia de segurança recusada: ${problem}`)
        throw new Error(`Cópia de segurança não feita: ${problem}`)
      }
      const backup = writeBackup(this.dbPath!, kind, bytes)
      logger.info(`Cópia de segurança criada: ${backup.name}`, 'StorageManager')
      // With the switch on, the current data may be the wrong ones: the older copies are not touched.
      if (kind === 'auto' && !killSwitch.isActive()) pruneAutoBackups(this.dbPath!)
      return backup
    })
  }

  /** Once a day, also if the application was closed at that time. */
  async backupIfDue(): Promise<BackupInfo | null> {
    if (!this.initialized || !this.dbPath) return null
    const last = pastAutoBackups(this.dbPath)[0]
    if (last && Date.now() - Date.parse(last.createdAt) < AUTO_BACKUP_EVERY_MS) return null
    return this.createBackup('auto')
  }

  getBackupStatus(): BackupStatus {
    if (!this.dbPath) throw new Error('Armazenamento não inicializado')
    return {
      directory: backupDirectory(this.dbPath),
      logDirectory: logger.getDirectory(),
      backups: listBackups(this.dbPath),
      pendingRestore: readRestoreRequest(this.dbPath)?.name,
      lastRestore: this.lastRestore
    }
  }

  isRestorePending(): boolean {
    return Boolean(this.dbPath) && readRestoreRequest(this.dbPath!) !== null
  }

  /** Also when the database cannot be opened. The current data are replaced at the next start, not now. */
  async requestRestore(name: string): Promise<void> {
    if (!this.dbPath) throw new Error('Armazenamento não inicializado')
    await loadEngine()
    const bytes = readBackup(this.dbPath, name)
    const problem = databaseProblem(bytes)
    if (problem) throw new Error(`Esta cópia não pode ser restaurada: ${problem}`)
    writeRestoreRequest(this.dbPath, { name, sha256: sha256(bytes) })
    logger.warning(`Restauração pedida pelo operador para o próximo início: ${name}`, 'StorageManager')
  }

  /** After a failed reload nothing can be written: tried again at every check, also when no order changed. */
  private async rereadIfOutdated(): Promise<void> {
    if (!isDatabaseOutdated()) return
    try {
      await this.underLock(() => undefined)
      logger.info('Banco de dados relido: escrita liberada', 'StorageManager')
    } catch (error) {
      logger.warning(`Banco de dados ainda não relido, escrita recusada: ${error instanceof Error ? error.message : String(error)}`, 'StorageManager')
    }
  }

  /** Details of old events, except those of orders still uncertain. A failure only postpones the clean-up. */
  private expireEventPayloads(): void {
    try {
      const expired = `event_id IN (SELECT id FROM order_events WHERE created_at < ?
        AND (bet_id IS NULL OR bet_id NOT IN (SELECT id FROM bets WHERE status IN ('PENDING', 'UNKNOWN'))))`
      const limit = [new Date(Date.now() - EVENT_PAYLOAD_DAYS * 86_400_000).toISOString()]
      if (queryGet(`SELECT 1 AS found FROM order_event_payloads WHERE ${expired} LIMIT 1`, limit)) {
        runSql(`DELETE FROM order_event_payloads WHERE ${expired}`, limit)
      }
    } catch (error) {
      logger.warning(`Detalhes antigos do histórico de ordens não removidos: ${error instanceof Error ? error.message : String(error)}`, 'StorageManager')
    }
  }

  private lastProviderEvent(betId: string, types: string): { event_type: string; outcome: string } | undefined {
    return queryGet(`SELECT event_type, outcome FROM order_events WHERE bet_id = ? AND event_type IN (${types}) ORDER BY id DESC LIMIT 1`, [betId])
  }

  /**
   * Written before the provider is called. Without a PLACE request the order was not sent. A cancellation does not
   * wait for it, and is attempted at every cycle: only its first request and each new outcome are recorded.
   */
  async recordProviderRequest(betId: string, action: 'PLACE' | 'CANCEL', source: OrderEventSource, request: unknown): Promise<void> {
    if (!this.initialized) throw new Error('histórico de ordens fechado')
    await this.underLock(() => {
      if (this.lastProviderEvent(betId, "'PROVIDER_REQUEST'")?.outcome === action) return
      runTransaction(() => insertEvent({ type: 'PROVIDER_REQUEST', source, betId, outcome: action }, request))
    })
  }

  async recordProviderResult(betId: string, outcome: string, source: OrderEventSource, result: unknown): Promise<void> {
    if (!this.initialized) throw new Error('histórico de ordens fechado')
    await this.underLock(() => {
      const last = this.lastProviderEvent(betId, "'PROVIDER_REQUEST', 'PROVIDER_RESULT'")
      if (last?.event_type === 'PROVIDER_RESULT' && last.outcome === outcome) return
      runTransaction(() => insertEvent({ type: 'PROVIDER_RESULT', source, betId, outcome }, result))
    })
  }

  /** One event per decision: repeating the same outcome for an order adds nothing. */
  recordReconciliation(outcomes: Array<{ betId: string; outcome: string }>, accountKey: string): void {
    if (!this.initialized) return
    const changed = outcomes.filter(({ betId, outcome }) => outcome !== 'skipped' && queryGet<{ outcome: string }>(
      "SELECT outcome FROM order_events WHERE bet_id = ? AND event_type = 'RECONCILIATION' AND source = 'RECONCILIATION' ORDER BY id DESC LIMIT 1", [betId]
    )?.outcome !== outcome)
    if (changed.length === 0) return
    runTransaction(() => {
      for (const { betId, outcome } of changed) insertEvent({ type: 'RECONCILIATION', source: 'RECONCILIATION', betId, outcome, accountKey })
    })
  }

  /** The order lock does not serve its waiters in turn: the changes of mode are written one after the other. */
  private modeWrites: Promise<void> = Promise.resolve()

  /** The change is effective at once; its event waits for the order lock, so the time of the change is in its details. */
  async recordModeChange(from: OperationMode, to: OperationMode, source: OrderEventSource): Promise<void> {
    if (!this.initialized || from === to) return
    const bookmaker = this.bookmaker
    const changedAt = new Date().toISOString()
    const write = this.modeWrites.then(() => this.withOrderExecutionLock(async () => {
      runTransaction(() => insertEvent({ type: 'MODE', source, from, to, mode: to, bookmaker }, { changedAt }))
    }))
    this.modeWrites = write.catch(() => {})
    await write
  }

  /** Read-only history of one order of the selected bookmaker, oldest first. */
  async getOrderEvents(betId: string): Promise<OrderEvent[]> {
    if (!this.initialized || !this.bookmaker) return []
    return queryAll<Record<string, unknown>>(
      `SELECT e.*, p.payload_sanitized FROM order_events e LEFT JOIN order_event_payloads p ON p.event_id = e.id
       WHERE e.bet_id = ? AND e.bookmaker = ? ORDER BY e.id`,
      [String(betId), this.bookmaker]
    ).map((row) => {
      const text = (key: string): string | undefined => (row[key] === null || row[key] === undefined ? undefined : String(row[key]))
      return {
        id: Number(row.id),
        type: String(row.event_type) as OrderEvent['type'],
        fromStatus: text('from_status'),
        toStatus: text('to_status'),
        outcome: text('outcome'),
        source: String(row.source),
        createdAt: String(row.created_at),
        payload: text('payload_sanitized')
      }
    })
  }

  /** RC-B03: copies the persisted LIVE flag to the gate; anything but an explicit 1 is OFF. */
  private loadLive(): void {
    let enabled = false
    try {
      enabled = queryGet<{ enabled: number }>('SELECT enabled FROM live_gate WHERE id = 1')?.enabled === 1
    } catch (error) {
      logger.error(`Estado LIVE ilegível, tratado como desativado: ${error instanceof Error ? error.message : String(error)}`, 'StorageManager')
    }
    realGate.setLive(enabled)
  }

  /** OFF applies at once in this process; the other processes read it when they take the order lock. */
  async setLiveEnabled(enabled: boolean): Promise<void> {
    if (!enabled) realGate.setLive(false)
    await this.withOrderExecutionLock(async () => {
      runSql('UPDATE live_gate SET enabled = ?, changed_at = ? WHERE id = 1', [enabled ? 1 : 0, new Date().toISOString()])
      this.loadLive()
    })
  }

  /**
   * RC-B02: aligns the flag file and the `kill_switch` row; ON wins. Call only while owning the
   * order lock. A failure never masks the caller's outcome: the flag file keeps the switch ON, and
   * an unreadable row turns it ON.
   */
  private syncKillSwitch(): void {
    try {
      const row = queryGet<Record<string, unknown>>('SELECT * FROM kill_switch WHERE id = 1')
      if (!row) throw new Error('estado do kill switch ausente no banco de dados')
      const state = killSwitch.getState()
      if (state.active && state.record) {
        if (!row.active || row.activation_id !== state.record.id || row.detail !== state.record.detail) this.writeKillSwitchActivation(state.record)
      } else if (row.active) {
        killSwitch.restore({
          id: String(row.activation_id || randomUUID()),
          reason: isKillSwitchReason(row.reason) ? row.reason : 'STATE_UNREADABLE',
          detail: String(row.detail ?? ''),
          activatedAt: String(row.activated_at ?? '')
        })
      }
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error)
      killSwitch.trip('DB_INTEGRITY', `Estado do kill switch não sincronizado: ${message}`)
      logger.error(`Kill switch não sincronizado com o banco de dados: ${message}`, 'StorageManager')
    }
  }

  private writeKillSwitchActivation(record: KillSwitchRecord): void {
    runSql(
      `UPDATE kill_switch SET active = 1, activation_id = ?, reason = ?, detail = ?, activated_at = ?,
        deactivated_at = NULL WHERE id = 1`,
      [record.id, record.reason, record.detail, record.activatedAt]
    )
  }

  /** Effective at once in every process; the promise resolves when the database copy is written too. */
  async activateKillSwitch(reason: KillSwitchReason, detail: string): Promise<KillSwitchState> {
    const state = killSwitch.activate(reason, detail)
    try {
      await this.withOrderExecutionLock(async () => undefined)
    } catch (error) {
      // The flag file already keeps the switch ON; the row is aligned at the next locked operation.
      logger.error(`Kill switch ativo, cópia no banco pendente: ${error instanceof Error ? error.message : String(error)}`, 'StorageManager')
    }
    return state
  }

  /**
   * Explicit operator action only. Turns off exactly the activation `expectedId`; a different one
   * (activated meanwhile, here or in another process) stays ON. The row is written first: a crash
   * in between leaves the flag file, hence the switch, ON.
   */
  async deactivateKillSwitch(expectedId: string): Promise<KillSwitchState> {
    return this.withOrderExecutionLock(async () => {
      if (killSwitch.getState().record?.id !== expectedId) return killSwitch.getState()
      const uncertain = queryAll<{ id: string }>(
        "SELECT id FROM bets WHERE mode = 'REAL' AND status IN ('PENDING', 'UNKNOWN')"
      ).map((row) => row.id)
      runSql(
        `UPDATE kill_switch SET active = 0, deactivated_at = ?, acknowledged_bet_ids = ? WHERE id = 1`,
        [new Date().toISOString(), JSON.stringify(uncertain)]
      )
      killSwitch.clear(expectedId)
      return killSwitch.getState()
    })
  }

  /** PENDING/UNKNOWN REAL orders of every bookmaker, or null when the database cannot be read. */
  countUncertainRealOrders(): number | null {
    try {
      return Number(queryGet<{ n: number }>("SELECT COUNT(*) AS n FROM bets WHERE mode = 'REAL' AND status IN ('PENDING', 'UNKNOWN')")?.n ?? 0)
    } catch {
      return null
    }
  }

  /** Uncertain REAL orders already acknowledged by the operator when turning the switch off. */
  getKillSwitchAcknowledgedBetIds(): ReadonlySet<string> {
    const row = queryGet<{ acknowledged_bet_ids: string }>('SELECT acknowledged_bet_ids FROM kill_switch WHERE id = 1')
    try {
      const ids: unknown = JSON.parse(row?.acknowledged_bet_ids ?? '[]')
      return new Set(Array.isArray(ids) ? ids.map(String) : [])
    } catch {
      return new Set()
    }
  }

  async getSettings(): Promise<AppSettings> {
    if (!this.initialized || !this.bookmaker) return getDefaultSettings()

    const rows = queryAll<{ key: string; value: string }>(
      'SELECT key, value FROM settings WHERE bookmaker = ?',
      [this.bookmaker]
    )
    if (rows.length === 0) return getDefaultSettings()

    const partial: Record<string, unknown> = {}
    for (const row of rows) {
      try {
        partial[row.key] = JSON.parse(row.value)
      } catch {
        partial[row.key] = row.value
      }
    }

    return mergeSettingsWithDefaults(partial as Partial<AppSettings>)
  }

  async saveSettings(settings: Partial<AppSettings>): Promise<void> {
    if (!this.initialized || !this.bookmaker) return

    for (const [key, value] of Object.entries(settings)) {
      runSql(
        `INSERT OR REPLACE INTO settings (bookmaker, key, value, updated_at)
         VALUES (?, ?, ?, datetime('now'))`,
        [this.bookmaker, key, JSON.stringify(value)]
      )
    }
  }

  async getStrategies(): Promise<Strategy[]> {
    if (!this.initialized || !this.bookmaker) return []

    const rows = queryAll<Record<string, unknown>>(
      'SELECT * FROM strategies WHERE bookmaker = ? ORDER BY created_at DESC',
      [this.bookmaker]
    )

    return rows.map((row) => {
      const conditionRows = queryAll<{
        field: string
        operator: StrategyCondition['operator']
        value: string
      }>(
        'SELECT field, operator, value FROM strategy_conditions WHERE strategy_id = ? ORDER BY sort_order',
        [row.id as string]
      )

      const conditions: StrategyCondition[] = conditionRows.map((c) => {
        const num = Number(c.value)
        const value = c.value !== '' && !Number.isNaN(num) ? num : c.value
        return { field: c.field, operator: c.operator, value }
      })

      return rowToStrategy(row, conditions)
    })
  }

  async getStrategy(id: string): Promise<Strategy | null> {
    if (!this.initialized || !this.bookmaker) return null

    const row = queryGet<Record<string, unknown>>(
      'SELECT * FROM strategies WHERE id = ? AND bookmaker = ?',
      [id, this.bookmaker]
    )
    if (!row) return null

    const conditionRows = queryAll<{
      field: string
      operator: StrategyCondition['operator']
      value: string
    }>(
      'SELECT field, operator, value FROM strategy_conditions WHERE strategy_id = ? ORDER BY sort_order',
      [id]
    )

    const conditions: StrategyCondition[] = conditionRows.map((c) => {
      const num = Number(c.value)
      const value = c.value !== '' && !Number.isNaN(num) ? num : c.value
      return { field: c.field, operator: c.operator, value }
    })

    return rowToStrategy(row, conditions)
  }

  async saveStrategy(strategy: Strategy): Promise<void> {
    if (!this.initialized || !this.bookmaker) return

    runTransaction(() => {
      runSql(
        `INSERT OR REPLACE INTO strategies
        (id, name, description, enabled, market, selection_template, side, stake_type, stake_value, min_odds, max_odds,
         disadvantage_ticks, cooldown_minutes,
         max_entries_per_event, max_entries_per_market, max_entries_total, use_imported_tips, tip_provider, use_tip_market, use_tip_price,
         persist_in_play, exchange_mode, order_duration_seconds, bookmaker, created_at, updated_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          strategy.id,
          strategy.name,
          strategy.description?.trim() ?? '',
          strategy.enabled ? 1 : 0,
          strategy.market,
          strategy.selection,
          strategy.side,
          strategy.stake.type,
          normalizeFixedStake(strategy.stake.value),
          strategy.minOdds ?? null,
          strategy.maxOdds ?? null,
          strategy.disadvantageTicks ?? 0,
          strategy.cooldownMinutes ?? null,
          strategy.maxEntriesPerEvent ?? 1,
          strategy.maxEntriesPerMarket ?? 1,
          strategy.maxEntriesTotal ?? null,
          strategy.useImportedTips ? 1 : 0,
          strategy.tipProvider?.trim() ?? '',
          strategy.useTipMarket ? 1 : 0,
          strategy.useTipPrice ? 1 : 0,
          strategy.persistInPlay ? 1 : 0,
          normalizeExchangeMode(strategy.exchangeMode),
          clampOrderDurationSeconds(strategy.orderDurationSeconds),
          this.bookmaker,
          strategy.createdAt,
          strategy.updatedAt
        ]
      )

      runSql('DELETE FROM strategy_conditions WHERE strategy_id = ?', [strategy.id])

      strategy.conditions.forEach((cond, index) => {
        runSql(
          'INSERT INTO strategy_conditions (id, strategy_id, field, operator, value, sort_order) VALUES (?, ?, ?, ?, ?, ?)',
          [
            crypto.randomUUID(),
            strategy.id,
            cond.field,
            cond.operator,
            String(cond.value),
            index
          ]
        )
      })
    })
  }

  async deleteStrategy(strategyId: string): Promise<void> {
    if (!this.initialized || !this.bookmaker) return
    runSql('DELETE FROM strategies WHERE id = ? AND bookmaker = ?', [strategyId, this.bookmaker])
  }

  /**
   * Clears history rows and returns how many were deleted. RC-B04: orders still open or uncertain, and
   * those placed or settled today (UTC), are kept, because the operating limits are computed from them.
   * RC-R02: so are the orders the operator has to check or has resolved.
   */
  async deleteBets(ids: string[]): Promise<number> {
    if (!this.initialized || !this.bookmaker) return 0

    const betIds = [...new Set(ids.map((id) => String(id).trim()).filter(Boolean))]
    if (betIds.length === 0) return 0

    let deleted = 0
    await this.underLock(() => { deleted = this.deleteClosedBets(betIds) })
    return deleted
  }

  private deleteClosedBets(betIds: string[]): number {
    let deleted = 0
    for (let index = 0; index < betIds.length; index += 400) {
      const chunk = betIds.slice(index, index + 400)
      const where = `bookmaker = ? AND id IN (${chunk.map(() => '?').join(', ')})
        AND review_mark IS NULL AND id NOT IN (SELECT bet_id FROM order_resolutions WHERE outcome = 'APPLIED') AND (
          (status = 'REJECTED' AND TRIM(COALESCE(external_bet_id, '')) = '')
          OR (status IN ('SETTLED', 'REJECTED', 'LAPSED', 'CANCELLED', 'VOIDED')
            AND placed_at < date('now') AND COALESCE(settled_at, placed_at) < date('now')))`
      const params = [this.bookmaker, ...chunk]
      deleted += queryGet<{ count: number }>(`SELECT COUNT(*) AS count FROM bets WHERE ${where}`, params)?.count ?? 0
      writeAs('OPERATOR', () => runSql(`DELETE FROM bets WHERE ${where}`, params))
    }

    return deleted
  }

  async getBets(filter?: {
    strategyId?: string
    eventId?: string
    mode?: OperationMode
    status?: string
    fromDate?: string
    toDate?: string
  }): Promise<BetRecord[]> {
    if (!this.initialized || !this.bookmaker) return []

    let query = 'SELECT * FROM bets WHERE bookmaker = ?'
    const params: SqlValue[] = [this.bookmaker]

    if (filter?.strategyId) {
      query += ' AND strategy_id = ?'
      params.push(filter.strategyId)
    }
    if (filter?.eventId) {
      query += ' AND event_id = ?'
      params.push(filter.eventId)
    }
    if (filter?.mode) {
      query += ' AND mode = ?'
      params.push(filter.mode)
    }
    if (filter?.status) {
      query += ' AND status = ?'
      params.push(filter.status)
    }
    if (filter?.fromDate) {
      query += ' AND placed_at >= ?'
      params.push(filter.fromDate)
    }
    if (filter?.toDate) {
      query += ' AND placed_at <= ?'
      params.push(filter.toDate)
    }

    query += ' ORDER BY placed_at DESC'

    const rows = queryAll<Record<string, unknown>>(query, params)

    return rows.map((row) => this.rowToBet(row))
  }

  async getBetByDuplicationKey(
    key: string,
    legacyKey?: string,
    legacyIdentity?: { strategyId: string; eventId: string; marketId: string }
  ): Promise<BetRecord | null> {
    if (!this.initialized || !this.bookmaker) return null

    const keys = [...new Set([key, legacyKey].filter((value): value is string => Boolean(value)))]
    const row = queryGet<Record<string, unknown>>(
      `SELECT * FROM bets
       WHERE bookmaker = ?
         AND (
           duplication_key IN (${keys.map(() => '?').join(', ')})
           OR (
             duplication_key IS NULL
             AND strategy_id = ? AND event_id = ? AND market_id = ?
           )
         )
         AND (
           status IN ('ACCEPTED', 'PENDING', 'UNKNOWN', 'UNMATCHED', 'SETTLED', 'LAPSED', 'CANCELLED', 'VOIDED')
           OR (status = 'REJECTED' AND external_bet_id IS NOT NULL AND TRIM(external_bet_id) != '')
           -- RC-R02: a rejection without evidence may hide an accepted order, reviewed or not.
           OR review_mark IS NOT NULL
         )
       ORDER BY placed_at DESC
       LIMIT 1`,
      [this.bookmaker, ...keys, legacyIdentity?.strategyId ?? '', legacyIdentity?.eventId ?? '', legacyIdentity?.marketId ?? '']
    )

    return row ? this.rowToBet(row) : null
  }

  async saveBet(bet: BetRecord, duplicationKey?: string, accountKey?: string): Promise<void> {
    if (!this.initialized || !this.bookmaker) return

    writeAs('EXECUTION', () => runSql(
      `INSERT OR REPLACE INTO bets
      (id, strategy_id, strategy_name, event_id, event_name, market_id, market_name,
       selection_id, selection_name, side, odds, stake, result, status, mode,
       external_bet_id, duplication_key, placed_at, settled_at, tip_id, status_message, bookmaker, client_reference, limit_odds)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        bet.id,
        bet.strategyId,
        bet.strategyName,
        bet.eventId,
        bet.eventName,
        bet.marketId,
        bet.marketName,
        bet.selectionId,
        bet.selectionName,
        bet.side,
        bet.odds,
        bet.stake,
        bet.result ?? null,
        bet.status,
        bet.mode,
        bet.externalBetId ?? null,
        duplicationKey ?? null,
        bet.placedAt,
        bet.settledAt ?? null,
        bet.tipId ?? null,
        bet.statusMessage === undefined ? null : redact(bet.statusMessage),
        this.bookmaker,
        bet.clientReference ?? null,
        bet.mode === 'REAL' ? bet.limitOdds ?? bet.odds : null
      ]
    ), accountKey)
  }

  /** RC-C02: price an adapter is about to send, when it is not the one of the signal. */
  async recordSentOdds(betId: string, odds: number): Promise<void> {
    if (!this.initialized || !this.bookmaker) throw new Error('banco de dados indisponível')
    writeAs('EXECUTION', () => runSql(`UPDATE bets SET limit_odds = ? WHERE id = ? AND bookmaker = ? AND mode = 'REAL'`, [odds, betId, this.bookmaker]))
  }

  async updateBetStatus(
    betId: string,
    status: BetRecord['status'],
    result?: number,
    externalBetId?: string,
    odds?: number,
    statusMessage?: string,
    /** RC-C01: set by the execution engine; every other caller is the settlement service. */
    execution?: { accountKey?: string; result?: { outcome: string; data: unknown } },
    /** RC-C02: REAL only; the quantities the provider gave with this status. */
    fill?: OrderFill
  ): Promise<void> {
    if (!this.initialized || !this.bookmaker) return

    const message =
      // A provider can repeat the credential it received (RC-B06).
      statusMessage === undefined || statusMessage === null ? null : redact(statusMessage)

    const quantities = setFill(status, fill)
    const write = (sql: string, params: SqlValue[]): void => writeAs(execution ? 'EXECUTION' : 'SETTLEMENT', () => {
      // The answer of the provider and the status it leads to are stored together.
      if (execution?.result) insertEvent({ type: 'PROVIDER_RESULT', source: 'EXECUTION', betId, outcome: execution.result.outcome, accountKey: execution.accountKey }, execution.result.data)
      runSql(sql, params)
    }, execution?.accountKey)

    if (status === 'SETTLED' || status === 'CANCELLED' || status === 'LAPSED' || status === 'VOIDED') {
      write(
        `UPDATE bets SET status = ?, result = ?, external_bet_id = COALESCE(?, external_bet_id),
         settled_at = datetime('now'),
         odds = COALESCE(?, odds), ${quantities.sql},
         status_message = COALESCE(?, status_message) WHERE id = ? AND bookmaker = ?`,
        [status, result ?? null, externalBetId ?? null, odds ?? null, ...quantities.params, message, betId, this.bookmaker]
      )
      return
    }

    // ACCEPTED/PENDING/UNMATCHED: limpa result/settled_at residuais (ex.: 0 de LAPSED → fill)
    write(
      `UPDATE bets SET status = ?,
       result = NULL,
       settled_at = NULL,
       external_bet_id = COALESCE(?, external_bet_id),
       odds = COALESCE(?, odds), ${quantities.sql},
       status_message = ?
       WHERE id = ? AND bookmaker = ?`,
      [
        status,
        externalBetId ?? null,
        odds ?? null,
        ...quantities.params,
        message,
        betId,
        this.bookmaker
      ]
    )
  }

  /**
   * RC-C03: a change decided on what the bookmaker answered, applied under the order lock and only if the row still
   * is as `seen` (another writer may have resolved it during the read). Returns the row as stored, or null.
   */
  async applySettlement(seen: BetRecord, change: SettlementChange): Promise<BetRecord | null> {
    return this.underLock(async () => {
      const read = (): BetRecord | null => {
        const row = this.orderRow(seen.id)
        return row && row.bookmaker === this.bookmaker ? this.rowToBet(row) : null
      }
      const now = read()
      if (!now || SETTLEMENT_FIELDS.some((field) => (now[field] ?? undefined) !== (seen[field] ?? undefined))) return null
      // Read-only from now on (E03 R1): stored before the status leaves the uncertain set.
      // Taking an uncertain row out of its state is a recovery: no automatic cancellation of that order afterwards.
      this.markRecoveredIfUncertain(seen.id)
      await this.updateBetStatus(seen.id, change.status, change.result, change.externalBetId ?? seen.externalBetId, change.odds, change.message, undefined, change.fill)
      return read()
    })
  }

  /** REAL order open for longer than it can normally be: the operator may have to check it. */
  isOverdue(bet: BetRecord): boolean {
    if (bet.mode !== 'REAL' || (bet.status !== 'ACCEPTED' && bet.status !== 'UNMATCHED')) return false
    if (bet.status === 'UNMATCHED') return Date.now() - Date.parse(bet.placedAt) >= OVERDUE_UNMATCHED_MS
    const kickoff = Date.parse(queryGet<{ kickoff_at: string | null }>('SELECT kickoff_at FROM events WHERE id = ?', [bet.eventId])?.kickoff_at ?? '')
    return Date.now() - Math.max(Date.parse(bet.placedAt), Number.isFinite(kickoff) ? kickoff : 0) >= OVERDUE_ACCEPTED_MS
  }

  async saveSimulatedProviderOrder(order: {
    clientReference: string
    externalBetId: string
    bookmaker: Bookmaker
    accountKey: string
    status: 'ACCEPTED' | 'UNMATCHED' | 'REJECTED' | 'LAPSED'
    eventId: string
    marketId: string
    selectionId: string
    side: BetSide
    execution?: {
      requestedStake: number
      limitOdds: number
      bookSnapshot: SimulationBookSnapshot
      matchedStake: number
      remainingStake: number
      averageMatchedOdds?: number
      snapshotAt: string
      expiresAt?: string
      fills: Array<{ odds: number; stake: number; capturedAt: string }>
    }
  }): Promise<{ externalBetId: string; clientReference: string }> {
    if (!this.initialized || !order.clientReference.trim() || !order.accountKey.trim()) {
      throw new Error('Simulation provider order requires an initialized store and stable identity')
    }
    if (this.bookmaker !== order.bookmaker) {
      throw new Error('Simulation bookmaker scope changed before provider-order persistence')
    }
    const existing = await this.findSimulatedProviderOrdersByReference(order.clientReference)
    if (this.bookmaker !== order.bookmaker) {
      throw new Error('Simulation bookmaker scope changed during provider-order lookup')
    }
    if (existing.length > 1) throw new Error('Ambiguous simulated provider reference; refusing duplicate placement')
    if (existing.length === 1) {
      const previous = existing[0]
      if (previous.bookmaker !== order.bookmaker || previous.accountKey !== order.accountKey ||
          previous.eventId !== order.eventId || previous.marketId !== order.marketId ||
          previous.selectionId !== order.selectionId || previous.side !== order.side) {
        throw new Error('Client reference already belongs to a different simulated order identity')
      }
      if (order.execution && (previous.execution?.requestedStake !== order.execution.requestedStake ||
          previous.execution?.limitOdds !== order.execution.limitOdds)) {
        throw new Error('Client reference already belongs to a simulated order with different stake or limit odds')
      }
      return { externalBetId: previous.externalBetId, clientReference: previous.clientReference }
    }
    runTransaction(() => {
      runSql(
        `INSERT OR IGNORE INTO simulated_provider_orders
         (client_reference, external_bet_id, bookmaker, account_key, status, event_id, market_id, selection_id, side)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [order.clientReference, order.externalBetId, order.bookmaker, order.accountKey, order.status,
          order.eventId, order.marketId, order.selectionId, order.side]
      )
      const inserted = queryGet<{ changes: number }>('SELECT changes() as changes')?.changes ?? 0
      if (inserted > 0 && order.execution) {
        runSql(
          `INSERT INTO simulation_execution_details
           (bookmaker, account_key, client_reference, requested_stake, limit_odds, book_snapshot_json,
            matched_stake, remaining_stake, average_matched_odds, snapshot_at, expires_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          [order.bookmaker, order.accountKey, order.clientReference, order.execution.requestedStake,
            order.execution.limitOdds, JSON.stringify(order.execution.bookSnapshot),
            order.execution.matchedStake, order.execution.remainingStake,
            order.execution.averageMatchedOdds ?? null, order.execution.snapshotAt, order.execution.expiresAt ?? null]
        )
        order.execution.fills.forEach((fill, index) => runSql(
          `INSERT INTO simulation_order_fills
           (bookmaker, account_key, client_reference, fill_index, odds, stake, captured_at)
           VALUES (?, ?, ?, ?, ?, ?, ?)`,
          [order.bookmaker, order.accountKey, order.clientReference, index, fill.odds, fill.stake, fill.capturedAt]
        ))
      }
    })
    const saved = await this.findSimulatedProviderOrdersByReference(order.clientReference)
    if (saved.length !== 1) throw new Error('Simulated provider ledger did not persist a unique reference')
    const persisted = saved[0]
    if (persisted.bookmaker !== order.bookmaker || persisted.accountKey !== order.accountKey ||
        persisted.eventId !== order.eventId || persisted.marketId !== order.marketId ||
        persisted.selectionId !== order.selectionId || persisted.side !== order.side) {
      throw new Error('Concurrent simulated placement reused a reference for a different order identity')
    }
    if (order.execution && (persisted.execution?.requestedStake !== order.execution.requestedStake ||
        persisted.execution?.limitOdds !== order.execution.limitOdds)) {
      throw new Error('Concurrent simulated placement reused a reference with different stake or limit odds')
    }
    return { externalBetId: persisted.externalBetId, clientReference: persisted.clientReference }
  }

  async findSimulatedProviderOrdersByReference(reference: string): Promise<Array<{
    clientReference: string
    externalBetId: string
    bookmaker: Bookmaker
    accountKey: string
    status: 'ACCEPTED' | 'UNMATCHED' | 'REJECTED' | 'LAPSED' | 'CANCELLED'
    eventId: string
    marketId: string
    selectionId: string
    side: BetSide
    execution?: {
      requestedStake: number
      limitOdds: number
      bookSnapshot: SimulationBookSnapshot
      matchedStake: number
      remainingStake: number
      averageMatchedOdds?: number
      snapshotAt: string
      expiresAt?: string
      fills: Array<{ odds: number; stake: number; capturedAt: string }>
    }
  }>> {
    if (!this.initialized || !this.bookmaker || !reference.trim()) return []
    const rows = queryAll<Record<string, unknown>>(
      `SELECT * FROM simulated_provider_orders WHERE bookmaker = ? AND client_reference = ?`,
      [this.bookmaker, reference]
    )
    return rows.map((row) => {
      const detail = queryGet<Record<string, unknown>>(
        `SELECT * FROM simulation_execution_details
         WHERE bookmaker = ? AND account_key = ? AND client_reference = ?`,
        [row.bookmaker as string, row.account_key as string, row.client_reference as string]
      )
      const fills = detail ? queryAll<Record<string, unknown>>(
        `SELECT odds, stake, captured_at FROM simulation_order_fills
         WHERE bookmaker = ? AND account_key = ? AND client_reference = ? ORDER BY fill_index ASC`,
        [row.bookmaker as string, row.account_key as string, row.client_reference as string]
      ) : []
      return {
        clientReference: row.client_reference as string,
        externalBetId: row.external_bet_id as string,
        bookmaker: row.bookmaker as Bookmaker,
        accountKey: row.account_key as string,
        status: row.status as 'ACCEPTED' | 'UNMATCHED' | 'REJECTED' | 'LAPSED' | 'CANCELLED',
        eventId: row.event_id as string,
        marketId: row.market_id as string,
        selectionId: row.selection_id as string,
        side: row.side as BetSide,
        execution: detail ? {
          requestedStake: Number(detail.requested_stake),
          limitOdds: Number(detail.limit_odds),
          bookSnapshot: JSON.parse(String(detail.book_snapshot_json)) as SimulationBookSnapshot,
          matchedStake: Number(detail.matched_stake),
          remainingStake: Number(detail.remaining_stake),
          averageMatchedOdds: detail.average_matched_odds == null ? undefined : Number(detail.average_matched_odds),
          snapshotAt: String(detail.snapshot_at),
          expiresAt: typeof detail.expires_at === 'string' ? detail.expires_at : undefined,
          fills: fills.map((fill) => ({ odds: Number(fill.odds), stake: Number(fill.stake), capturedAt: String(fill.captured_at) }))
        } : undefined
      }
    })
  }

  /** Keep the local SIM bet equal to its executed exposure; the unmatched remainder lives in the fill ledger. */
  async updateSimulatedBetMatchedStake(betId: string, matchedStake: number, averageMatchedOdds?: number): Promise<void> {
    if (!this.initialized || !this.bookmaker || !Number.isFinite(matchedStake) || matchedStake < 0) return
    writeAsLedger(this.bookmaker, () => runSql(
      `UPDATE bets SET stake = ?, odds = COALESCE(?, odds),
       status_message = 'SIM matched exposure updated from execution ledger'
       WHERE id = ? AND bookmaker = ? AND mode = 'SIMULATION'`,
      [matchedStake, averageMatchedOdds ?? null, betId, this.bookmaker]
    ))
  }

  /** Expires SIM unmatched orders without losing already matched exposure. */
  async expireSimulatedOrders(now: Date = new Date()): Promise<number> {
    if (!this.initialized || !this.bookmaker) return 0
    const rows = queryAll<Record<string, unknown>>(
      `SELECT o.external_bet_id, o.client_reference, d.matched_stake, d.average_matched_odds
       FROM simulated_provider_orders o
       JOIN simulation_execution_details d
         ON d.bookmaker = o.bookmaker AND d.account_key = o.account_key AND d.client_reference = o.client_reference
       WHERE o.bookmaker = ? AND o.status = 'UNMATCHED' AND d.expires_at IS NOT NULL AND d.expires_at <= ?`,
      [this.bookmaker, now.toISOString()]
    )
    if (rows.length === 0) return 0
    writeAsLedger(this.bookmaker, () => {
      for (const row of rows) {
        const matched = Number(row.matched_stake ?? 0)
        const nextStatus = matched > 0 ? 'ACCEPTED' : 'LAPSED'
        runSql(`UPDATE simulated_provider_orders SET status = ? WHERE bookmaker = ? AND external_bet_id = ? AND status = 'UNMATCHED'`,
          [nextStatus, this.bookmaker, row.external_bet_id as string])
        if (matched > 0) {
          runSql(`UPDATE bets SET status = 'ACCEPTED', external_bet_id = ?, stake = ?, odds = COALESCE(?, odds),
            status_message = 'SIM order expired after partial match; unmatched remainder lapsed'
            WHERE bookmaker = ? AND mode = 'SIMULATION' AND client_reference = ? AND status IN ('PENDING','UNKNOWN','UNMATCHED')`,
            [row.external_bet_id as string, matched, row.average_matched_odds == null ? null : Number(row.average_matched_odds), this.bookmaker, row.client_reference as string])
        } else {
          runSql(`UPDATE bets SET status = 'LAPSED', external_bet_id = ?, stake = 0, result = 0, settled_at = datetime('now'),
            status_message = 'SIM order expired without a match'
            WHERE bookmaker = ? AND mode = 'SIMULATION' AND client_reference = ? AND status IN ('PENDING','UNKNOWN','UNMATCHED')`,
            [row.external_bet_id as string, this.bookmaker, row.client_reference as string])
        }
      }
    })
    return rows.length
  }

  /** Cancels only a still-unmatched SIM order; any matched portion remains settleable. */
  async cancelSimulatedProviderOrder(externalBetId: string, now: Date = new Date()): Promise<boolean> {
    if (!this.initialized || !this.bookmaker || !externalBetId.trim()) return false
    const row = queryGet<Record<string, unknown>>(
      `SELECT o.client_reference, d.matched_stake, d.average_matched_odds, d.expires_at
       FROM simulated_provider_orders o
       JOIN simulation_execution_details d
         ON d.bookmaker = o.bookmaker AND d.account_key = o.account_key AND d.client_reference = o.client_reference
       WHERE o.bookmaker = ? AND o.external_bet_id = ? AND o.status = 'UNMATCHED'`,
      [this.bookmaker, externalBetId]
    )
    if (!row) return false
    if (typeof row.expires_at === 'string' && row.expires_at <= now.toISOString()) {
      await this.expireSimulatedOrders(now)
      return false
    }
    const matched = Number(row.matched_stake ?? 0)
    const nextStatus = matched > 0 ? 'ACCEPTED' : 'CANCELLED'
    writeAsLedger(this.bookmaker, () => {
      runSql(`UPDATE simulated_provider_orders SET status = ? WHERE bookmaker = ? AND external_bet_id = ? AND status = 'UNMATCHED'`,
        [nextStatus, this.bookmaker, externalBetId])
      if (matched > 0) {
        runSql(`UPDATE bets SET status = 'ACCEPTED', external_bet_id = ?, stake = ?, odds = COALESCE(?, odds),
          status_message = 'SIM order cancelled after partial match; matched portion retained'
          WHERE bookmaker = ? AND mode = 'SIMULATION' AND client_reference = ? AND status IN ('PENDING','UNKNOWN','UNMATCHED')`,
          [externalBetId, matched, row.average_matched_odds == null ? null : Number(row.average_matched_odds), this.bookmaker, row.client_reference as string])
      } else {
        runSql(`UPDATE bets SET status = 'CANCELLED', external_bet_id = ?, stake = 0, result = 0, settled_at = datetime('now'),
          status_message = 'SIM order cancelled without a match'
          WHERE bookmaker = ? AND mode = 'SIMULATION' AND client_reference = ? AND status IN ('PENDING','UNKNOWN','UNMATCHED')`,
          [externalBetId, this.bookmaker, row.client_reference as string])
      }
    })
    return true
  }

  /** Returns persisted uncertain orders, including rows without a provider bet id. */
  async getOrdersAwaitingReconciliation(mode: OperationMode): Promise<BetRecord[]> {
    if (!this.initialized || !this.bookmaker) return []
    const rows = queryAll<Record<string, unknown>>(
      `SELECT * FROM bets
       WHERE bookmaker = ? AND mode = ?
         AND status IN ('PENDING', 'UNKNOWN')
       ORDER BY placed_at ASC`,
      [this.bookmaker, mode]
    )
    return rows.map((row) => this.rowToBet(row))
  }

  /** Apply a read-only lookup result only while the row is still uncertain. */
  async applyReconciliationResult(
    betId: string,
    mode: OperationMode,
    status: 'ACCEPTED' | 'UNMATCHED' | 'REJECTED' | 'LAPSED' | 'CANCELLED' | 'VOIDED',
    externalBetId: string,
    matchedStake?: number,
    matchedOdds?: number,
    accountKey?: string,
    remainingStake?: number
  ): Promise<boolean> {
    if (!this.initialized || !this.bookmaker || !externalBetId.trim()) return false
    const current = queryGet<{ status: string; external_bet_id: string | null }>(
      'SELECT status, external_bet_id FROM bets WHERE id = ? AND bookmaker = ? AND mode = ?',
      [betId, this.bookmaker, mode]
    )
    if (!current || !['PENDING', 'UNKNOWN'].includes(current.status)) return false
    if (current.external_bet_id && current.external_bet_id !== externalBetId) return false
    const quantities = setFill(status, mode === 'REAL' ? { matchedStake, matchedOdds, remainingStake } : {})
    writeAs('RECONCILIATION', () => runSql(
      `UPDATE bets SET status = ?, external_bet_id = ?, ${quantities.sql},
       stake = CASE WHEN mode = 'SIMULATION' AND ? IS NOT NULL THEN ? ELSE stake END,
       odds = CASE WHEN mode = 'SIMULATION' AND ? IS NOT NULL THEN ? ELSE odds END,
       -- REAL rows closed without a fill are booked like the settlement service does
       -- (result 0, settled_at); SIM rows keep their existing semantics.
       result = CASE WHEN mode = 'REAL' AND ? IN ('LAPSED', 'CANCELLED', 'VOIDED') THEN 0 ELSE result END,
       settled_at = CASE WHEN mode = 'REAL' AND ? IN ('LAPSED', 'CANCELLED', 'VOIDED') THEN datetime('now') ELSE settled_at END,
       status_message = 'Reconciled by stable client reference',
       -- Persistent marker: a recovered order is excluded from automatic mutative operations.
       recovered_at = COALESCE(recovered_at, datetime('now'))
       WHERE id = ? AND bookmaker = ? AND mode = ?
         AND status IN ('PENDING', 'UNKNOWN')
         AND (external_bet_id IS NULL OR TRIM(external_bet_id) = '' OR external_bet_id = ?)`,
      [status, externalBetId, ...quantities.params, matchedStake ?? null, matchedStake ?? null, matchedOdds ?? null, matchedOdds ?? null, status, status, betId, this.bookmaker, mode, externalBetId]
    ), accountKey)
    const row = queryGet<{ status: string; external_bet_id: string }>(
      'SELECT status, external_bet_id FROM bets WHERE id = ? AND bookmaker = ? AND mode = ?',
      [betId, this.bookmaker, mode]
    )
    return Boolean(row && row.status === status && row.external_bet_id === externalBetId)
  }

  /**
   * Marks a still-uncertain (PENDING/UNKNOWN) row as recovered before a read-only provider
   * snapshot resolves it outside OrderReconciliationService (e.g. the settlement refresh of a
   * PENDING row that already carries a provider id after a restart). The row then keeps the
   * same read-only protection as a row resolved by the recovery itself. No-op otherwise.
   */
  markRecoveredIfUncertain(betId: string): boolean {
    if (!this.initialized || !this.bookmaker) return false
    runSql(
      `UPDATE bets SET recovered_at = COALESCE(recovered_at, datetime('now'))
       WHERE id = ? AND bookmaker = ? AND status IN ('PENDING', 'UNKNOWN')`,
      [betId, this.bookmaker]
    )
    return this.getAutoMutationGuard(betId).recovered
  }

  /**
   * Fresh read used right before any automatic mutative provider call (e.g. expiry
   * cancellation). `recovered` is true when the row was restored by the read-only E03
   * recovery; `uncertain` while the row is still PENDING/UNKNOWN (recovery's jurisdiction).
   * A missing row reports `exists: false`; callers must then fail closed.
   */
  getAutoMutationGuard(betId: string): { exists: boolean; recovered: boolean; uncertain: boolean } {
    if (!this.initialized || !this.bookmaker) return { exists: false, recovered: false, uncertain: false }
    const row = queryGet<{ status: string; recovered_at: string | null }>(
      'SELECT status, recovered_at FROM bets WHERE id = ? AND bookmaker = ?',
      [betId, this.bookmaker]
    )
    if (!row) return { exists: false, recovered: false, uncertain: false }
    return {
      exists: true,
      recovered: row.recovered_at !== null && row.recovered_at !== undefined && String(row.recovered_at).trim() !== '',
      uncertain: row.status === 'PENDING' || row.status === 'UNKNOWN'
    }
  }

  /** RC-R02: the orders the operator may have to check, and those resolved by hand that can still be reopened. */
  getOrdersToReview(): Array<Omit<OrderToReview, 'otherAccount' | 'evidence' | 'blocked'> & { accountChangedAt?: string }> {
    if (!this.initialized || !this.bookmaker) return []
    const last = (betId: string, where: string): { outcome: string; at: string } | undefined =>
      queryGet(`SELECT outcome, created_at AS at FROM order_events WHERE bet_id = ? AND ${where} ORDER BY id DESC LIMIT 1`, [betId])
    const accountChangedAt = queryGet<{ changed_at: string }>('SELECT changed_at FROM account_changes WHERE bookmaker = ?', [this.bookmaker])?.changed_at
    return queryAll<Record<string, unknown>>(
      `SELECT * FROM bets WHERE bookmaker = ? AND (status IN ('PENDING', 'UNKNOWN') OR review_mark = 'LEGACY_REJECTED'
         OR (mode = 'REAL' AND status IN ('ACCEPTED', 'UNMATCHED'))
         OR id IN (SELECT bet_id FROM order_resolutions WHERE outcome = 'APPLIED')) ORDER BY placed_at DESC`,
      [this.bookmaker]
    ).flatMap((row) => {
      const bet = this.rowToBet(row)
      const uncertain = bet.status === 'PENDING' || bet.status === 'UNKNOWN'
      const resolved = this.lastResolution(bet.id)
      const shownSince = new Date(Date.now() - RESOLUTION_SHOWN_DAYS * 86_400_000).toISOString()
      const reopenable = this.canReopen(bet, resolved) && resolved!.created_at >= shownSince
      const kind = uncertain ? 'UNCERTAIN' as const : bet.reviewMark === 'LEGACY_REJECTED' ? 'LEGACY_REJECTED' as const
        : this.isOverdue(bet) ? 'OVERDUE' as const : reopenable ? 'RESOLVED' as const : null
      if (!kind) return []
      return [{
        bet, kind, reopenable, accountChangedAt,
        accountKey: queryGet<{ account_key: string }>(
          'SELECT account_key FROM order_events WHERE bet_id = ? AND account_key IS NOT NULL ORDER BY id LIMIT 1', [bet.id])?.account_key,
        lastLookup: last(bet.id, "event_type = 'RECONCILIATION' AND source = 'RECONCILIATION'"),
        lastProviderResult: last(bet.id, "event_type = 'PROVIDER_RESULT'"),
        ...(resolved ? { resolution: { decision: resolved.decision, author: resolved.author, reason: resolved.reason, at: resolved.created_at } } : {})
      }]
    })
  }

  private lastResolution(betId: string): ResolutionRow | undefined {
    return queryGet<ResolutionRow>("SELECT * FROM order_resolutions WHERE bet_id = ? AND outcome = 'APPLIED' ORDER BY id DESC LIMIT 1", [betId])
  }

  /** Only while the row still is what the operator made of it; a SIM order found in its ledger has nothing to reopen. */
  private canReopen(bet: BetRecord, last: ResolutionRow | undefined): boolean {
    return Boolean(last && last.decision !== 'REOPEN' && !(bet.mode === 'SIMULATION' && last.decision === 'EVIDENCE') &&
      last.to_status === bet.status && (last.to_external_bet_id ?? undefined) === bet.externalBetId)
  }

  /** Of any bookmaker: a refusal is recorded even when another one was selected meanwhile. */
  private orderRow(betId: string): Record<string, unknown> | undefined {
    return queryGet<Record<string, unknown>>('SELECT * FROM bets WHERE id = ?', [betId]) ?? undefined
  }

  /**
   * Reopening never lowers the exposure. An old rejection that was resolved as an order at risk (or settled) was
   * contradicted by that resolution: it comes back as uncertain, not as rejected.
   */
  private reopenTo(last: ResolutionRow): BetRecord['status'] {
    const existed = last.to_status === 'ACCEPTED' || last.to_status === 'UNMATCHED' || last.to_status === 'SETTLED'
    return last.from_status === 'REJECTED' && existed ? 'UNKNOWN' : last.from_status
  }

  /** The row as it is stored now, and a version that changes with its status, its data and every applied resolution. */
  getOrderForResolution(betId: string): { bet: BetRecord; version: string; reopenTo?: BetRecord['status']; accountKey?: string; accountChangedAt?: string } | null {
    if (!this.initialized || !this.bookmaker) return null
    const row = this.orderRow(betId)
    if (!row || row.bookmaker !== this.bookmaker) return null
    const bet = this.rowToBet(row)
    const last = this.lastResolution(betId)
    const change = queryGet<{ id: number }>("SELECT MAX(id) AS id FROM order_events WHERE bet_id = ? AND event_type IN ('BASELINE', 'STATUS', 'DATA', 'DELETED')", [betId])?.id
    return {
      bet,
      version: `${change ?? 0}:${last?.id ?? 0}`,
      reopenTo: last && this.canReopen(bet, last) ? this.reopenTo(last) : undefined,
      accountChangedAt: queryGet<{ changed_at: string }>('SELECT changed_at FROM account_changes WHERE bookmaker = ?', [this.bookmaker])?.changed_at,
      accountKey: queryGet<{ account_key: string }>(
        'SELECT account_key FROM order_events WHERE bet_id = ? AND account_key IS NOT NULL ORDER BY id LIMIT 1', [betId])?.account_key
    }
  }

  /** Another order of the same bookmaker and mode that already has this number. */
  isExternalBetIdUsed(externalBetId: string, bet: Pick<BetRecord, 'id' | 'mode'>): boolean {
    // One order, several ways to write its number: Betfair's "1:" prefix, leading zeros.
    const key = (id: string): string => (this.bookmaker === 'betfair' ? id.trim().replace(/^1:/, '') : id.trim()).replace(/^0+(?=\d+$)/, '')
    const wanted = key(externalBetId)
    return queryAll<{ external_bet_id: string }>(
      'SELECT external_bet_id FROM bets WHERE bookmaker = ? AND mode = ? AND id <> ? AND external_bet_id IS NOT NULL AND instr(external_bet_id, ?) > 0',
      [this.bookmaker, bet.mode, bet.id, wanted]
    ).some((other) => key(other.external_bet_id) === wanted)
  }

  /**
   * RC-R02: stores a decision of the operator with the change it makes, together or not at all; a refusal
   * (or a row that changed since `version`) changes nothing but is stored too. Call it while owning the
   * order lock. Returns the refusal, or null when applied.
   */
  resolveOrder(input: {
    betId: string; decision: OrderDecision; author: string; reason: string; evidence: unknown; refusal?: string
    version?: string; toStatus?: BetRecord['status']; externalBetId?: string; result?: number; matchedStake?: number; matchedOdds?: number; remainingStake?: number
  }): string | null {
    const stored = this.initialized && this.bookmaker ? this.orderRow(input.betId) : undefined
    if (!stored) return 'ordem não encontrada'
    const bet = this.rowToBet(stored)
    const current = this.getOrderForResolution(input.betId)
    const last = this.lastResolution(bet.id)
    const refusal = input.refusal ?? (!current ? 'a casa selecionada mudou desde a primeira etapa' : input.version !== current.version
      ? 'a ordem mudou desde a primeira etapa: outra resolução ou uma leitura da casa já foi aplicada'
      : !input.toStatus ? 'decisão sem estado de destino'
      : input.externalBetId && this.isExternalBetIdUsed(input.externalBetId, bet) ? 'esse número já pertence a outra aposta' : null)
    const reopening = input.decision === 'REOPEN' && last
    const toStatus = refusal ? bet.status : input.toStatus as BetRecord['status']
    const externalBetId = refusal ? bet.externalBetId : reopening ? last.from_external_bet_id ?? undefined : input.externalBetId ?? bet.externalBetId
    writeAs('OPERATOR', () => {
      runSql(
        `INSERT INTO order_resolutions (bet_id, bookmaker, mode, decision, outcome, refusal, author, reason, evidence,
           from_status, to_status, from_external_bet_id, to_external_bet_id, from_review_mark, from_message)
         SELECT id, bookmaker, mode, ?, ?, ?, ?, ?, ?, status, ?, external_bet_id, ?, review_mark, status_message FROM bets WHERE id = ?`,
        [input.decision, refusal ? 'REFUSED' : 'APPLIED', refusal && redact(refusal), input.author, redact(input.reason), sanitizedPayload(input.evidence),
          toStatus, externalBetId ?? null, bet.id]
      )
      if (!refusal) {
        const closed = toStatus === 'LAPSED' || toStatus === 'CANCELLED' || toStatus === 'VOIDED'
        const keepsResult = toStatus === bet.status
        const quantities = setFill(toStatus, bet.mode === 'REAL' && !reopening ? input : {})
        runSql(
          `UPDATE bets SET status = ?, external_bet_id = ?, result = ?, ${quantities.sql},
             settled_at = CASE WHEN ? THEN datetime('now') WHEN ? THEN settled_at END,
             stake = CASE WHEN mode = 'SIMULATION' THEN COALESCE(?, stake) ELSE stake END,
             odds = CASE WHEN mode = 'SIMULATION' THEN COALESCE(?, odds) ELSE odds END,
             status_message = ?, review_mark = ?,
             -- As after any other recovery: no automatic cancellation of this order from now on.
             recovered_at = COALESCE(recovered_at, datetime('now'))
           WHERE id = ?`,
          [toStatus, externalBetId ?? null,
            closed ? 0 : toStatus === 'SETTLED' ? input.result ?? null : keepsResult ? bet.result ?? null : null, ...quantities.params,
            closed || toStatus === 'SETTLED' ? 1 : 0, keepsResult ? 1 : 0,
            input.matchedStake ?? null, input.matchedOdds ?? null,
            reopening ? (toStatus === last.from_status ? last.from_message : 'Reaberta pelo operador: a verificar') : `Resolvida pelo operador (${input.decision})`,
            reopening ? last.from_review_mark : bet.reviewMark ? 'REVIEWED' : null, bet.id]
        )
      }
      insertEvent({ type: 'RECONCILIATION', source: 'OPERATOR', betId: bet.id, outcome: `OPERATOR_${refusal ? 'REFUSED' : input.decision}`, from: bet.status, to: toStatus },
        { author: input.author, decision: input.decision, reason: input.reason, ...(refusal ? { refusal } : {}), evidence: input.evidence })
    })
    return refusal
  }

  /** FU-R01-B: from now on the credentials are, or may be, of another account. */
  async recordAccountChange(bookmaker: Bookmaker): Promise<void> {
    if (!this.initialized) return
    await this.withOrderExecutionLock(async () => {
      runSql('INSERT OR REPLACE INTO account_changes (bookmaker, changed_at) VALUES (?, ?)', [bookmaker, new Date().toISOString()])
    })
  }

  async getUnsettedBets(): Promise<BetRecord[]> {
    await this.rereadIfOutdated()
    if (!this.initialized || !this.bookmaker) return []

    // status é a fonte da verdade: ACCEPTED com settled_at/result=0 residual
    // (ex.: veio de LAPSED e depois fill) ainda precisa liquidar.
    const rows = queryAll<Record<string, unknown>>(
      `SELECT * FROM bets
       WHERE bookmaker = ?
         AND (
           (mode = 'SIMULATION' AND status = 'ACCEPTED')
           -- 96EX lists a settled order only there, also when nothing was matched at the last read.
           OR (mode = 'REAL' AND (status IN ('ACCEPTED', 'PENDING', 'UNKNOWN') OR (status = 'UNMATCHED' AND (matched_stake > 0 OR bookmaker = 'ex96'))))
         )
       ORDER BY placed_at ASC`,
      [this.bookmaker]
    )

    return rows.map((row) => this.rowToBet(row))
  }

  async getOpenRealBets(): Promise<BetRecord[]> {
    await this.rereadIfOutdated()
    if (!this.initialized || !this.bookmaker) return []

    const rows = queryAll<Record<string, unknown>>(
      `SELECT * FROM bets
       WHERE bookmaker = ?
         AND mode = 'REAL'
         AND status IN ('UNMATCHED', 'PENDING', 'UNKNOWN', 'ACCEPTED')
       ORDER BY placed_at ASC`,
      [this.bookmaker]
    )

    return rows.map((row) => this.rowToBet(row))
  }

  async getRealBetsToReconcile(): Promise<BetRecord[]> {
    await this.rereadIfOutdated()
    if (!this.initialized || !this.bookmaker) return []

    const rows = queryAll<Record<string, unknown>>(
      `SELECT * FROM bets
       WHERE bookmaker = ?
         AND mode = 'REAL'
         AND external_bet_id IS NOT NULL
         AND TRIM(external_bet_id) != ''
         AND status IN ('UNMATCHED', 'PENDING', 'UNKNOWN', 'ACCEPTED', 'LAPSED', 'CANCELLED', 'REJECTED')
         AND placed_at >= datetime('now', '-7 days')
       ORDER BY placed_at ASC`,
      [this.bookmaker]
    )

    return rows.map((row) => this.rowToBet(row))
  }

  async getEvent(eventId: string): Promise<{
    id: string
    homeTeam: string
    awayTeam: string
    competition?: string
    status: string
    homeScore?: number
    awayScore?: number
    minute?: number
  } | null> {
    if (!this.initialized) return null
    const row = queryGet<Record<string, unknown>>('SELECT * FROM events WHERE id = ?', [eventId])
    if (!row) return null
    return {
      id: row.id as string,
      homeTeam: row.home_team as string,
      awayTeam: row.away_team as string,
      competition: row.competition as string | undefined,
      status: row.status as string,
      homeScore: row.home_score as number | undefined,
      awayScore: row.away_score as number | undefined,
      minute: row.minute as number | undefined
    }
  }

  private rowToBet(row: Record<string, unknown>): BetRecord {
    return {
      id: row.id as string,
      strategyId: row.strategy_id as string,
      strategyName: row.strategy_name as string,
      eventId: row.event_id as string,
      eventName: row.event_name as string,
      marketId: row.market_id as string,
      marketName: row.market_name as string,
      selectionId: row.selection_id as string,
      selectionName: row.selection_name as string,
      side: row.side as BetSide,
      odds: row.odds as number,
      stake: row.stake as number,
      ...optionalAmount('limitOdds', row.limit_odds),
      ...optionalAmount('matchedStake', row.matched_stake),
      ...optionalAmount('matchedOdds', row.matched_odds),
      ...optionalAmount('remainingStake', row.remaining_stake),
      result: row.result === null || row.result === undefined ? undefined : Number(row.result),
      status: row.status as BetRecord['status'],
      mode: row.mode as OperationMode,
      placedAt: row.placed_at as string,
      settledAt: row.settled_at as string | undefined,
      externalBetId: (row.external_bet_id as string | null) ?? undefined,
      clientReference: (row.client_reference as string | null) ?? undefined,
      tipId: (row.tip_id as string | null) ?? undefined,
      statusMessage: typeof row.status_message === 'string' ? row.status_message : undefined,
      ...(row.review_mark ? { reviewMark: row.review_mark as BetRecord['reviewMark'] } : {})
    }
  }

  async getBetsTodayCount(mode?: OperationMode): Promise<number> {
    if (!this.initialized || !this.bookmaker) return 0
    const row = queryGet<{ count: number }>(
      `SELECT COUNT(*) as count FROM bets
       WHERE bookmaker = ? AND mode = COALESCE(?, mode) AND placed_at >= date('now') AND status IN ('ACCEPTED', 'PENDING', 'UNKNOWN', 'UNMATCHED', 'SETTLED')`,
      [this.bookmaker, mode ?? null]
    )
    return row?.count ?? 0
  }

  async getOpenExposure(mode?: OperationMode): Promise<number> {
    if (!this.initialized || !this.bookmaker) return 0
    const row = queryGet<{ total: number }>(
      `SELECT COALESCE(SUM(
         CASE WHEN b.mode = 'REAL' THEN ${REAL_RISK} ELSE b.stake * (${unitRisk('b.odds')}) END
       ), 0) as total FROM bets b
       WHERE bookmaker = ? AND mode = COALESCE(?, mode) AND status IN ('ACCEPTED', 'PENDING', 'UNKNOWN', 'UNMATCHED')`,
      [this.bookmaker, mode ?? null]
    )
    return row?.total ?? 0
  }

  async getOpenBetsCount(strategyId?: string, mode?: OperationMode): Promise<number> {
    if (!this.initialized || !this.bookmaker) return 0
    if (strategyId) {
      const row = queryGet<{ count: number }>(
        `SELECT COUNT(*) as count FROM bets
         WHERE bookmaker = ? AND mode = COALESCE(?, mode) AND strategy_id = ?
           AND status IN ('ACCEPTED', 'PENDING', 'UNKNOWN', 'UNMATCHED')`,
        [this.bookmaker, mode ?? null, strategyId]
      )
      return row?.count ?? 0
    }
    const row = queryGet<{ count: number }>(
      `SELECT COUNT(*) as count FROM bets
       WHERE bookmaker = ? AND mode = COALESCE(?, mode) AND status IN ('ACCEPTED', 'PENDING', 'UNKNOWN', 'UNMATCHED')`,
      [this.bookmaker, mode ?? null]
    )
    return row?.count ?? 0
  }

  /**
   * RC-B04: the numbers the operating limits are checked against. SIM and REAL never offset each other;
   * all accounts of a bookmaker are counted together (rows carry no account). A SIM order partly filled
   * keeps only the filled stake in `bets`: while it is open, its requested stake and limit count. For a REAL
   * order see REAL_RISK. An
   * order settled today without a known result counts as lost. Throws instead of answering "zero".
   */
  getRiskSnapshot(mode: OperationMode, scope: { strategyId: string; eventId: string; marketId: string }): RiskSnapshot {
    if (!this.initialized || !this.bookmaker) throw new Error('casa de apostas ou banco de dados indisponível')
    const open = `b.status IN ('ACCEPTED', 'PENDING', 'UNKNOWN', 'UNMATCHED')`
    const row = queryGet<Record<string, number>>(
      `WITH rows AS (
         SELECT b.*,
           CASE WHEN b.status = 'UNMATCHED' THEN MAX(b.stake, COALESCE(d.requested_stake, 0)) ELSE b.stake END AS risk_stake,
           CASE WHEN b.status = 'UNMATCHED' THEN MAX(b.odds, COALESCE(d.limit_odds, 0)) ELSE b.odds END AS risk_odds
         FROM bets b
         LEFT JOIN simulation_execution_details d
           ON b.mode = 'SIMULATION' AND d.bookmaker = b.bookmaker AND d.client_reference = b.client_reference
         WHERE b.bookmaker = ? AND b.mode = ?
       ), r AS (
         SELECT b.*, CASE WHEN b.mode = 'REAL' THEN ${REAL_RISK} ELSE risk_stake * (${unitRisk('risk_odds')}) END AS risk FROM rows b
       )
       SELECT
         COALESCE(SUM(CASE WHEN ${open} THEN risk END), 0) AS openExposure,
         COALESCE(SUM(b.placed_at >= date('now') AND (${open} OR b.status = 'SETTLED')), 0) AS betsToday,
         COALESCE(SUM(${open} AND b.strategy_id = ?), 0) AS openBetsCount,
         COALESCE(SUM(b.strategy_id = ? AND b.event_id = ? AND b.market_id = ? AND (
           b.status != 'REJECTED' OR TRIM(COALESCE(b.external_bet_id, '')) != '')), 0) AS betsOnScope,
         COALESCE(SUM(CASE WHEN b.status = 'SETTLED' AND COALESCE(b.settled_at, b.placed_at) >= date('now')
           THEN COALESCE(b.result, -b.risk) END), 0) AS resultToday
       FROM r b`,
      [this.bookmaker, mode, scope.strategyId, scope.strategyId, scope.eventId, scope.marketId]
    )
    if (!row) throw new Error('consulta de exposição sem resposta')
    return {
      openExposure: row.openExposure, betsToday: row.betsToday, openBetsCount: row.openBetsCount,
      betsOnScope: row.betsOnScope, resultToday: row.resultToday
    }
  }

  async getStrategyEntryStats(): Promise<
    Array<{
      strategyId: string
      eventId: string
      marketId: string
      count: number
      lastPlacedAt?: string
    }>
  > {
    if (!this.initialized || !this.bookmaker) return []
    return queryAll<{
      strategy_id: string
      event_id: string
      market_id: string
      count: number
      last_placed_at: string | null
    }>(
      `SELECT strategy_id, event_id, market_id, COUNT(*) as count, MAX(placed_at) as last_placed_at
       FROM bets
       WHERE bookmaker = ?
         AND (
           status IN ('ACCEPTED', 'PENDING', 'UNKNOWN', 'UNMATCHED', 'SETTLED', 'LAPSED', 'CANCELLED', 'VOIDED')
           OR (status = 'REJECTED' AND external_bet_id IS NOT NULL AND TRIM(external_bet_id) != '')
         )
       GROUP BY strategy_id, event_id, market_id`,
      [this.bookmaker]
    ).map((row) => ({
      strategyId: String(row.strategy_id),
      eventId: String(row.event_id),
      marketId: String(row.market_id),
      count: Number(row.count) || 0,
      lastPlacedAt: row.last_placed_at ?? undefined
    }))
  }

  async getBetsCountByScope(
    strategyId: string,
    eventId: string,
    marketId: string,
    mode?: OperationMode
  ): Promise<number> {
    if (!this.initialized || !this.bookmaker) return 0
    const row = queryGet<{ count: number }>(
      `SELECT COUNT(*) as count FROM bets
       WHERE bookmaker = ? AND mode = COALESCE(?, mode) AND strategy_id = ? AND event_id = ? AND market_id = ?
         AND (
           status IN ('ACCEPTED', 'PENDING', 'UNKNOWN', 'UNMATCHED', 'SETTLED', 'LAPSED', 'CANCELLED', 'VOIDED')
           OR (status = 'REJECTED' AND external_bet_id IS NOT NULL AND TRIM(external_bet_id) != '')
         )`,
      [this.bookmaker, mode ?? null, strategyId, eventId, marketId]
    )
    return row?.count ?? 0
  }

  async getBetsCountByEvent(eventId: string): Promise<number> {
    if (!this.initialized || !this.bookmaker) return 0
    const row = queryGet<{ count: number }>(
      `SELECT COUNT(*) as count FROM bets
       WHERE bookmaker = ? AND event_id = ? AND status IN ('ACCEPTED', 'PENDING', 'UNKNOWN', 'UNMATCHED')`,
      [this.bookmaker, eventId]
    )
    return row?.count ?? 0
  }

  async getProfitLossToday(): Promise<number> {
    if (!this.initialized || !this.bookmaker) return 0
    const row = queryGet<{ total: number }>(
      `SELECT COALESCE(SUM(result), 0) as total FROM bets
       WHERE bookmaker = ? AND placed_at >= date('now') AND result IS NOT NULL`,
      [this.bookmaker]
    )
    return row?.total ?? 0
  }

  async getOperationsTodayCount(): Promise<number> {
    if (!this.initialized || !this.bookmaker) return 0
    const row = queryGet<{ count: number }>(
      `SELECT COUNT(*) as count FROM bets
       WHERE bookmaker = ? AND placed_at >= date('now') AND status != 'REJECTED'`,
      [this.bookmaker]
    )
    return row?.count ?? 0
  }

  async upsertGames(games: Array<{
    id: string
    homeTeam: string
    awayTeam: string
    competition?: string
    status: string
    homeScore?: number
    awayScore?: number
    minute?: number
    kickoffAt?: string
  }>): Promise<void> {
    await this.rereadIfOutdated()
    if (!this.initialized || games.length === 0) return
    runTransaction(() => {
      for (const game of games) {
        writeEventRow(game)
      }
    })
  }

  async getEventNameMap(): Promise<Map<string, string>> {
    const names = new Map<string, string>()
    if (!this.initialized) return names
    const rows = queryAll<{ id: string; home_team: string; away_team: string }>(
      'SELECT id, home_team, away_team FROM events'
    )
    for (const row of rows) {
      const id = String(row.id)
      names.set(id, `${row.home_team} x ${row.away_team}`)
    }
    return names
  }

  async upsertEvent(event: {
    id: string
    homeTeam: string
    awayTeam: string
    competition?: string
    status: string
    homeScore?: number
    awayScore?: number
    minute?: number
    kickoffAt?: string
  }): Promise<void> {
    if (!this.initialized) return
    writeEventRow(event)
  }

  async getTipSources(): Promise<TipSource[]> {
    if (!this.initialized || !this.bookmaker) return []
    return queryAll<Record<string, unknown>>(
      'SELECT * FROM tip_sources WHERE bookmaker = ? ORDER BY created_at DESC',
      [this.bookmaker]
    ).map((row) => this.rowToTipSource(row))
  }

  async getTipSource(id: string): Promise<TipSource | null> {
    if (!this.initialized || !this.bookmaker) return null
    const row = queryGet<Record<string, unknown>>(
      'SELECT * FROM tip_sources WHERE id = ? AND bookmaker = ?',
      [id, this.bookmaker]
    )
    return row ? this.rowToTipSource(row) : null
  }

  async saveTipSource(source: TipSource): Promise<void> {
    if (!this.initialized || !this.bookmaker) return
    const shown = source.urlState === 'missing' ? source.url : redactTipUrl(source.url)
    const before = queryGet<{ url: string }>('SELECT url FROM tip_sources WHERE id = ?', [source.id])?.url
    if (isIncompleteTipUrl(shown)) {
      if (source.urlState !== 'missing') this.tipUrls.save(source.id, shown, source.url)
    }
    runSql(
      `INSERT OR REPLACE INTO tip_sources
      (id, label, url, enabled, poll_interval_seconds, last_fetched_at, last_error, last_tip_count, bookmaker, created_at, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        source.id,
        source.label,
        shown,
        source.enabled ? 1 : 0,
        source.pollIntervalSeconds,
        source.lastFetchedAt ?? null,
        source.lastError ? redact(source.lastError) : null,
        source.lastTipCount,
        this.bookmaker,
        source.createdAt,
        source.updatedAt
      ]
    )
    // Only when it changes: after a restore, the data that were replaced may still need another one.
    if (before !== undefined && before !== shown) this.tipUrls.keepOnly(source.id, shown)
  }

  async deleteTipSource(id: string): Promise<void> {
    if (!this.initialized || !this.bookmaker) return
    const found = queryGet('SELECT id FROM tip_sources WHERE id = ? AND bookmaker = ?', [id, this.bookmaker])
    runTransaction(() => {
      runSql('DELETE FROM tip_source_items WHERE source_id = ?', [id])
      runSql(
        `UPDATE tips
         SET source_id = (
           SELECT source_id FROM tip_source_items WHERE tip_id = tips.id LIMIT 1
         )
         WHERE source_id = ?`,
        [id]
      )
      runSql('DELETE FROM tip_sources WHERE id = ? AND bookmaker = ?', [id, this.bookmaker])
    })
    if (found) this.tipUrls.keepOnly(id, null)
  }

  async getTips(): Promise<Tip[]> {
    if (!this.initialized || !this.bookmaker) return []
    return queryAll<Record<string, unknown>>(
      `SELECT t.*, s.label AS source_label
       FROM tips t
       LEFT JOIN tip_sources s ON s.id = t.source_id
       WHERE t.bookmaker = ?
       ORDER BY t.provider, t.event_id`,
      [this.bookmaker]
    ).map((row) => ({
      id: row.id as string,
      sourceId: (row.source_id as string | null) ?? '',
      sourceLabel: (row.source_label as string | null) ?? '',
      provider: row.provider as string,
      marketType: row.market_type as string,
      selectionName: row.selection_name as string,
      eventId: row.event_id as string,
      price: row.price as number,
      fetchedAt: row.fetched_at as string,
      enabled: row.enabled === undefined || row.enabled === null ? true : Boolean(row.enabled),
      side: row.side === 'LAY' ? 'LAY' : 'BACK'
    }))
  }

  async setTipEnabled(id: string, enabled: boolean): Promise<void> {
    if (!this.initialized || !this.bookmaker) return
    runSql('UPDATE tips SET enabled = ? WHERE id = ? AND bookmaker = ?', [
      enabled ? 1 : 0,
      id,
      this.bookmaker
    ])
  }

  async deleteTips(ids: string[]): Promise<number> {
    if (!this.initialized || !this.bookmaker) return 0

    const tipIds = [...new Set(ids.map((id) => String(id).trim()).filter(Boolean))]
    if (tipIds.length === 0) return 0

    runTransaction(() => {
      for (let index = 0; index < tipIds.length; index += 400) {
        const chunk = tipIds.slice(index, index + 400)
        const placeholders = chunk.map(() => '?').join(', ')
        runSql(`DELETE FROM tip_source_items WHERE tip_id IN (${placeholders})`, chunk)
        runSql(
          `DELETE FROM tips WHERE bookmaker = ? AND id IN (${placeholders})`,
          [this.bookmaker, ...chunk]
        )
      }
    })

    return tipIds.length
  }

  async disableTipsUsedInBets(): Promise<string[]> {
    if (!this.initialized || !this.bookmaker) return []
    const used = queryAll<{ tip_id: string }>(
      `SELECT DISTINCT tip_id FROM bets WHERE bookmaker = ? AND tip_id IS NOT NULL AND tip_id != ''`,
      [this.bookmaker]
    ).map((row) => String(row.tip_id))
    if (used.length === 0) return []
    const active = queryAll<{ id: string }>(
      `SELECT id FROM tips
       WHERE bookmaker = ? AND enabled != 0 AND id IN (${used.map(() => '?').join(', ')})`,
      [this.bookmaker, ...used]
    ).map((row) => String(row.id))
    if (active.length === 0) return []
    runSql(
      `UPDATE tips SET enabled = 0 WHERE bookmaker = ? AND id IN (${active.map(() => '?').join(', ')})`,
      [this.bookmaker, ...active]
    )
    return active
  }

  async replaceTipsForSource(sourceId: string, tips: Tip[]): Promise<void> {
    if (!this.initialized || !this.bookmaker) return
    const idPrefix = TIP_ID_PREFIX[this.bookmaker]
    const storedIdFor = (id: string) => (idPrefix && !id.startsWith(idPrefix) ? `${idPrefix}${id}` : id)
    const incomingIds = [...new Set(tips.map((tip) => storedIdFor(tip.id)))]
    const previous = incomingIds.length === 0
      ? []
      : queryAll<{ id: string; enabled: number | null }>(
          `SELECT id, enabled FROM tips WHERE id IN (${incomingIds.map(() => '?').join(', ')})`,
          incomingIds
        )
    const enabledById = new Map(
      previous.map((row) => [row.id, row.enabled === undefined || row.enabled === null ? true : Boolean(row.enabled)])
    )
    runTransaction(() => {
      for (const tip of tips) {
        const tipId = storedIdFor(tip.id)
        const existing = queryGet<{ id: string }>(
          'SELECT id FROM tips WHERE id = ? AND bookmaker = ?',
          [tipId, this.bookmaker]
        )
        if (existing) {
          runSql(
            `UPDATE tips
             SET source_id = ?, provider = ?, market_type = ?, selection_name = ?, event_id = ?, price = ?, fetched_at = ?, side = ?, bookmaker = ?
             WHERE id = ?`,
            [
              tip.sourceId,
              tip.provider,
              tip.marketType,
              tip.selectionName,
              tip.eventId,
              tip.price,
              tip.fetchedAt,
              tip.side === 'LAY' ? 'LAY' : 'BACK',
              this.bookmaker,
              tipId
            ]
          )
        } else {
          runSql(
            `INSERT INTO tips
            (id, source_id, provider, market_type, selection_name, event_id, price, fetched_at, enabled, side, bookmaker)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
            [
              tipId,
              tip.sourceId,
              tip.provider,
              tip.marketType,
              tip.selectionName,
              tip.eventId,
              tip.price,
              tip.fetchedAt,
              (enabledById.get(tipId) ?? tip.enabled ?? true) ? 1 : 0,
              tip.side === 'LAY' ? 'LAY' : 'BACK',
              this.bookmaker
            ]
          )
        }
        runSql(
          'INSERT OR IGNORE INTO tip_source_items (source_id, tip_id) VALUES (?, ?)',
          [sourceId, tipId]
        )
      }
    })
  }

  async purgeExpiredTips(knownKickoffs?: Map<string, string>): Promise<number> {
    if (!this.initialized || !this.bookmaker) return 0
    const events = queryAll<{
      id: string
      kickoff_at: string | null
    }>('SELECT id, kickoff_at FROM events')
    const kickoffsByEvent = new Map<string, string>()
    for (const [eventId, kickoff] of knownKickoffs ?? []) {
      if (kickoff) kickoffsByEvent.set(String(eventId), kickoff)
    }
    for (const row of events) {
      if (row.kickoff_at) kickoffsByEvent.set(String(row.id), row.kickoff_at)
    }
    const protectedTipIds = new Set(
      queryAll<{ tip_id: string }>(
        'SELECT tip_id FROM bets WHERE bookmaker = ? AND tip_id IS NOT NULL',
        [this.bookmaker]
      ).map((row) => String(row.tip_id))
    )
    const protectedEventIds = new Set(
      queryAll<{ event_id: string }>(
        'SELECT DISTINCT event_id FROM bets WHERE bookmaker = ?',
        [this.bookmaker]
      ).map((row) => String(row.event_id))
    )
    const tips = queryAll<{ id: string; event_id: string }>(
      'SELECT id, event_id FROM tips WHERE bookmaker = ?',
      [this.bookmaker]
    )
    const expiredIds = tips
      .filter((tip) => {
        if (protectedTipIds.has(tip.id) || protectedEventIds.has(String(tip.event_id))) return false
        return isTipPastRetention({ kickoffAt: kickoffsByEvent.get(String(tip.event_id)) })
      })
      .map((tip) => tip.id)

    if (expiredIds.length === 0) return 0
    runTransaction(() => {
      runSql(
        `DELETE FROM tip_source_items WHERE tip_id IN (${expiredIds.map(() => '?').join(', ')})`,
        expiredIds
      )
      runSql(
        `DELETE FROM tips WHERE bookmaker = ? AND id IN (${expiredIds.map(() => '?').join(', ')})`,
        [this.bookmaker, ...expiredIds]
      )
    })
    return expiredIds.length
  }

  private rowToTipSource(row: Record<string, unknown>): TipSource {
    const id = row.id as string
    const shown = row.url as string
    const url = isIncompleteTipUrl(shown) ? this.tipUrls.read(id, shown) : shown
    const urlState = url === null ? 'missing' : isIncompleteTipUrl(shown) && !this.tipUrls.isDurable(id, shown) ? 'memory' : undefined
    return {
      id: row.id as string,
      label: row.label as string,
      url: url ?? shown,
      enabled: Boolean(row.enabled),
      pollIntervalSeconds: (row.poll_interval_seconds as number) ?? 60,
      lastFetchedAt: (row.last_fetched_at as string | null) ?? undefined,
      lastError: (row.last_error as string | null) ?? undefined,
      lastTipCount: (row.last_tip_count as number) ?? 0,
      createdAt: row.created_at as string,
      updatedAt: row.updated_at as string,
      ...(urlState ? { urlState } : {})
    }
  }

  async close(): Promise<void> {
    // The changes of mode still waiting for the order lock and who has it now; not longer than this, the application is closing.
    let timer: ReturnType<typeof setTimeout> | undefined
    await Promise.race([Promise.all([this.modeWrites, this.lastTurn]), new Promise<void>((resolve) => { timer = setTimeout(resolve, MODE_WRITES_CLOSE_MS) })])
    clearTimeout(timer)
    if (this.initialized && this.dbPath && this.isFileLost(this.dbPath)) this.rescue()
    closeDatabase()
    this.initialized = false
  }
}

export const storageManager = new StorageManager()
