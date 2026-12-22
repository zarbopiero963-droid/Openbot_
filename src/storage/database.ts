import initSqlJs, { type Database as SqlJsDatabase, type SqlValue } from 'sql.js'
import { existsSync, readFileSync, statSync, writeFileSync, mkdirSync, renameSync, unlinkSync } from 'fs'
import { dirname, join } from 'path'
import { createRequire } from 'module'
import { MIGRATION_001, MIGRATION_002, MIGRATION_003, MIGRATION_004, MIGRATION_005, MIGRATION_006, MIGRATION_007, MIGRATION_008, MIGRATION_009, MIGRATION_010, MIGRATION_011, MIGRATION_012, MIGRATION_013, MIGRATION_014, MIGRATION_015, MIGRATION_016, MIGRATION_017, MIGRATION_018, MIGRATION_019, MIGRATION_020, MIGRATION_021, MIGRATION_022, MIGRATION_023, MIGRATION_024, MIGRATION_025 } from './migrations'

const require = createRequire(import.meta.url)

let db: SqlJsDatabase | null = null
let dbPath: string | null = null
let SQL: Awaited<ReturnType<typeof initSqlJs>> | null = null
let inTransaction = false
let dbNeedsInitializationRetry = false
/** The last reload failed: this copy may be older than the file. It can be read, never written to the file. */
let outdated = false
/** Id of the newest migration; the ids grow in alphabetical order. */
const LAST_MIGRATION = '026'

/** True after a failed reload, until one succeeds. */
export function isDatabaseOutdated(): boolean {
  return outdated
}

function refuseOutdated(): void {
  if (outdated) throw new Error('Banco de dados não relido: escrita recusada até a próxima leitura correta do arquivo')
}

function persist(): void {
  if (!db || !dbPath || !SQL) return
  refuseOutdated()
  const dir = dirname(dbPath)
  if (!existsSync(dir)) mkdirSync(dir, { recursive: true })
  const data = db.export()
  const temporaryPath = `${dbPath}.${process.pid}.${Date.now()}.tmp`
  writeFileSync(temporaryPath, Buffer.from(data))
  try {
    // Replace the database atomically: a failed write must never leave a truncated
    // SQLite file behind during migration or process shutdown.
    renameSync(temporaryPath, dbPath)
  } catch (error) {
    try { unlinkSync(temporaryPath) } catch { /* temporary file may already be gone */ }
    throw error
  }
}

export async function loadEngine(): Promise<void> {
  const sqlDistDir = dirname(require.resolve('sql.js/dist/sql-wasm.js'))
  SQL ??= await initSqlJs({
    locateFile: (file: string) => join(sqlDistDir, file)
  })
}

/** RC-C04: a database that OpenBot can open and use, else the reason why not. */
export function databaseProblem(bytes: Uint8Array): string | null {
  if (!SQL) throw new Error('SQLite engine not initialised')
  let probe: SqlJsDatabase | null = null
  try {
    // Independent copy: sql.js may change the memory it is given.
    probe = new SQL.Database(Uint8Array.from(bytes))
    const verdict = probe.exec('PRAGMA integrity_check')[0]?.values[0]?.[0]
    if (verdict !== 'ok') return `integrity_check: ${String(verdict)}`
    const tables = Number(probe.exec("SELECT COUNT(*) FROM sqlite_master WHERE type = 'table' AND name IN ('migrations', 'bets')")[0]?.values[0]?.[0])
    if (tables !== 2) return 'não é um banco de dados do OpenBot'
    const newest = String(probe.exec('SELECT MAX(id) FROM migrations')[0]?.values[0]?.[0] ?? '')
    if (newest > LAST_MIGRATION) return `criado por uma versão mais nova do OpenBot (${newest})`
    return null
  } catch (error) {
    return error instanceof Error ? error.message : String(error)
  } finally {
    probe?.close()
  }
}

/** The copy in memory, as the bytes of a database file. */
export function exportDatabase(): Uint8Array {
  return getDatabase().export()
}

/** Missing or empty: SQLite would take both for a new database. */
export function isDatabaseFileMissing(path: string): boolean {
  return (statSync(path, { throwIfNoEntry: false })?.size ?? 0) === 0
}

/** Changes of the data that need the code of the application (migration 026). Runs inside the transaction. */
export type DataMigration = () => void

export async function initDatabase(path: string, hideOldSecrets: DataMigration = () => {}): Promise<void> {
  if (db && !dbNeedsInitializationRetry) return
  if (db && dbNeedsInitializationRetry) {
    try { db.close() } catch { /* failed migration handle may already be closed */ }
    db = null
    dbPath = null
    dbNeedsInitializationRetry = false
  }

  // Already loaded: no pause between closing the old copy and opening the new one, so nobody finds the database closed.
  if (!SQL) await loadEngine()
  if (!SQL) throw new Error('SQLite engine not initialised')
  dbPath = path

  let originalBytes: Buffer | null = null
  if (existsSync(path)) {
    const buffer = readFileSync(path)
    // Independent copy: sql.js may keep using (and mutating) the buffer it is given, so the
    // pre-migration backup must never be taken from the same memory.
    originalBytes = Buffer.from(buffer)
    db = new SQL.Database(buffer)
  } else {
    db = new SQL.Database()
  }

  db.run(
    'CREATE TABLE IF NOT EXISTS migrations (id TEXT PRIMARY KEY, applied_at TEXT NOT NULL DEFAULT (datetime(\'now\')))'
  )

  const applied = queryGet('SELECT id FROM migrations WHERE id = ?', ['001'])
  if (!applied) {
    db.exec(MIGRATION_001)
    db.run('INSERT INTO migrations (id) VALUES (?)', ['001'])
    persist()
  }

  const applied002 = queryGet('SELECT id FROM migrations WHERE id = ?', ['002'])
  if (!applied002) {
    db.exec(MIGRATION_002)
    db.run('INSERT INTO migrations (id) VALUES (?)', ['002'])
    persist()
  }

  const applied003 = queryGet('SELECT id FROM migrations WHERE id = ?', ['003'])
  if (!applied003) {
    db.exec(MIGRATION_003)
    db.run('INSERT INTO migrations (id) VALUES (?)', ['003'])
    persist()
  }

  const applied004 = queryGet('SELECT id FROM migrations WHERE id = ?', ['004'])
  if (!applied004) {
    db.exec(MIGRATION_004)
    db.run('INSERT INTO migrations (id) VALUES (?)', ['004'])
    persist()
  }

  const applied005 = queryGet('SELECT id FROM migrations WHERE id = ?', ['005'])
  if (!applied005) {
    db.exec(MIGRATION_005)
    db.run('INSERT INTO migrations (id) VALUES (?)', ['005'])
    persist()
  }

  const applied006 = queryGet('SELECT id FROM migrations WHERE id = ?', ['006'])
  if (!applied006) {
    db.exec(MIGRATION_006)
    db.run('INSERT INTO migrations (id) VALUES (?)', ['006'])
    persist()
  }

  const applied007 = queryGet('SELECT id FROM migrations WHERE id = ?', ['007'])
  if (!applied007) {
    db.exec(MIGRATION_007)
    db.run('INSERT INTO migrations (id) VALUES (?)', ['007'])
    persist()
  }

  const applied008 = queryGet('SELECT id FROM migrations WHERE id = ?', ['008'])
  if (!applied008) {
    db.exec(MIGRATION_008)
    migrateTipsToProviderIdentity()
    db.exec(`
      DROP TABLE IF EXISTS tips;
      ALTER TABLE tips_by_provider RENAME TO tips;
      CREATE INDEX IF NOT EXISTS idx_tips_source ON tips(source_id);
      CREATE INDEX IF NOT EXISTS idx_tips_provider ON tips(provider);
      CREATE INDEX IF NOT EXISTS idx_tip_source_items_tip ON tip_source_items(tip_id);
    `)
    db.run('INSERT INTO migrations (id) VALUES (?)', ['008'])
    persist()
  }

  const applied009 = queryGet('SELECT id FROM migrations WHERE id = ?', ['009'])
  if (!applied009) {
    db.exec(MIGRATION_009)
    db.run('INSERT INTO migrations (id) VALUES (?)', ['009'])
    persist()
  }

  const applied010 = queryGet('SELECT id FROM migrations WHERE id = ?', ['010'])
  if (!applied010) {
    db.exec(MIGRATION_010)
    db.run('INSERT INTO migrations (id) VALUES (?)', ['010'])
    persist()
  }

  const applied011 = queryGet('SELECT id FROM migrations WHERE id = ?', ['011'])
  if (!applied011) {
    db.exec(MIGRATION_011)
    db.run('INSERT INTO migrations (id) VALUES (?)', ['011'])
    persist()
  }

  const applied012 = queryGet('SELECT id FROM migrations WHERE id = ?', ['012'])
  if (!applied012) {
    db.exec(MIGRATION_012)
    db.run('INSERT INTO migrations (id) VALUES (?)', ['012'])
    persist()
  }

  const applied013 = queryGet('SELECT id FROM migrations WHERE id = ?', ['013'])
  if (!applied013) {
    db.exec(MIGRATION_013)
    db.run('INSERT INTO migrations (id) VALUES (?)', ['013'])
    persist()
  }

  const applied014 = queryGet('SELECT id FROM migrations WHERE id = ?', ['014'])
  if (!applied014) {
    db.exec(MIGRATION_014)
    db.run('INSERT INTO migrations (id) VALUES (?)', ['014'])
    persist()
  }

  const applied015 = queryGet('SELECT id FROM migrations WHERE id = ?', ['015'])
  if (!applied015) {
    db.exec(MIGRATION_015)
    db.run('INSERT INTO migrations (id) VALUES (?)', ['015'])
    persist()
  }

  const applied016 = queryGet('SELECT id FROM migrations WHERE id = ?', ['016'])
  if (!applied016) {
    db.exec(MIGRATION_016)
    db.run('INSERT INTO migrations (id) VALUES (?)', ['016'])
    persist()
  }

  const applied017 = queryGet('SELECT id FROM migrations WHERE id = ?', ['017'])
  if (!applied017) {
    db.exec(MIGRATION_017)
    db.run('INSERT INTO migrations (id) VALUES (?)', ['017'])
    persist()
  }

  const applied018 = queryGet('SELECT id FROM migrations WHERE id = ?', ['018'])
  if (!applied018) {
    const snapshot = db.export()
    db.run('BEGIN TRANSACTION')
    try {
      db.exec(MIGRATION_018)
      db.run('INSERT INTO migrations (id) VALUES (?)', ['018'])
      db.run('COMMIT')
      persist()
    } catch (error) {
      try { db.run('ROLLBACK') } catch { /* transaction may already have rolled back */ }
      try { db.close() } catch { /* the handle may already be closed */ }
      db = new SQL.Database(snapshot)
      dbNeedsInitializationRetry = true
      throw error
    }
  }

  const applied019 = queryGet('SELECT id FROM migrations WHERE id = ?', ['019'])
  if (!applied019) {
    const snapshot = db.export()
    db.run('BEGIN TRANSACTION')
    try {
      db.exec(MIGRATION_019)
      db.run('INSERT INTO migrations (id) VALUES (?)', ['019'])
      db.run('COMMIT')
      persist()
    } catch (error) {
      try { db.run('ROLLBACK') } catch { /* transaction may already have rolled back */ }
      try { db.close() } catch { /* the handle may already be closed */ }
      db = new SQL.Database(snapshot)
      dbNeedsInitializationRetry = true
      throw error
    }
  }

  applyBackedUpMigration(path, originalBytes, '020', MIGRATION_020)
  applyBackedUpMigration(path, originalBytes, '021', MIGRATION_021)
  applyBackedUpMigration(path, originalBytes, '022', MIGRATION_022)
  applyBackedUpMigration(path, originalBytes, '023', MIGRATION_023)
  applyBackedUpMigration(path, originalBytes, '024', MIGRATION_024)
  applyBackedUpMigration(path, originalBytes, '025', MIGRATION_025)
  // RC-C04: rewritten as a whole, because a replaced text stays readable in the free space of the file.
  applyBackedUpMigration(path, originalBytes, LAST_MIGRATION, hideOldSecrets, true)
}

/**
 * Additive schema change on an existing user database: takes a verified backup of the file as it
 * was before this start-up first, and refuses to migrate if it cannot be made. Atomic on failure.
 */
function applyBackedUpMigration(path: string, originalBytes: Buffer | null, id: string, change: string | DataMigration, rewrite = false): void {
  if (!db || !SQL) throw new Error('Database not initialized')
  if (queryGet('SELECT id FROM migrations WHERE id = ?', [id])) return
  if (originalBytes && originalBytes.length > 0) {
    try {
      backupBeforeMigration(path, originalBytes, id)
    } catch (error) {
      dbNeedsInitializationRetry = true
      throw error
    }
  }
  const snapshot = db.export()
  db.run('BEGIN TRANSACTION')
  try {
    if (typeof change === 'string') db.exec(change)
    else {
      inTransaction = true
      change()
    }
    db.run('INSERT INTO migrations (id) VALUES (?)', [id])
    db.run('COMMIT')
    if (rewrite) db.run('VACUUM')
    persist()
  } catch (error) {
    try { db.run('ROLLBACK') } catch { /* transaction may already have rolled back */ }
    try { db.close() } catch { /* the handle may already be closed */ }
    db = new SQL.Database(snapshot)
    dbNeedsInitializationRetry = true
    throw error
  } finally {
    inTransaction = false
  }
}

/**
 * Writes `<db>.pre-<id>.bak` with the exact bytes of the database file before migration `id`
 * and verifies it can be restored: identical bytes, opens as SQLite and passes
 * `PRAGMA integrity_check`. An existing backup with the same bytes is reused; a different one
 * is never overwritten (a timestamped name is used instead). Throws, leaving the database
 * untouched, if the backup cannot be written or verified.
 */
export function backupBeforeMigration(path: string, originalBytes: Buffer, id: string): string {
  if (!SQL) throw new Error('SQLite engine not initialised')
  let backupPath = `${path}.pre-${id}.bak`
  if (existsSync(backupPath) && !readFileSync(backupPath).equals(originalBytes)) {
    backupPath = `${path}.pre-${id}.${Date.now()}.bak`
  }
  if (!existsSync(backupPath)) {
    const temporaryPath = `${backupPath}.${process.pid}.tmp`
    writeFileSync(temporaryPath, originalBytes, { mode: 0o600 })
    renameSync(temporaryPath, backupPath)
  }
  const written = readFileSync(backupPath)
  if (!written.equals(originalBytes)) throw new Error(`Database backup before migration ${id} does not match the original file`)
  const probe = new SQL.Database(written)
  try {
    const result = probe.exec('PRAGMA integrity_check')
    const verdict = result[0]?.values[0]?.[0]
    if (verdict !== 'ok') throw new Error(`Database backup before migration ${id} failed integrity_check: ${String(verdict)}`)
  } finally {
    probe.close()
  }
  return backupPath
}

function migrateTipsToProviderIdentity(): void {
  const rows = queryAll<Record<string, unknown>>('SELECT * FROM tips')
  const merged = new Map<string, {
    sourceId: string | null
    provider: string
    marketType: string
    selectionName: string
    eventId: string
    price: number
    fetchedAt: string
    enabled: boolean
    sources: Set<string>
  }>()

  for (const row of rows) {
    const provider = String(row.provider ?? '')
    const marketType = String(row.market_type ?? '')
    const selectionName = String(row.selection_name ?? '')
    const eventId = String(row.event_id ?? '')
    const id = `${provider}:${eventId}:${marketType}:${selectionName}`
    const sourceId = row.source_id == null ? null : String(row.source_id)
    const fetchedAt = String(row.fetched_at ?? '')
    const enabled = row.enabled === undefined || row.enabled === null ? true : Boolean(row.enabled)
    const current = merged.get(id)
    if (!current) {
      merged.set(id, {
        sourceId,
        provider,
        marketType,
        selectionName,
        eventId,
        price: Number(row.price),
        fetchedAt,
        enabled,
        sources: new Set(sourceId ? [sourceId] : [])
      })
      continue
    }
    if (!enabled) current.enabled = false
    if (sourceId) current.sources.add(sourceId)
    if (fetchedAt >= current.fetchedAt) {
      current.price = Number(row.price)
      current.fetchedAt = fetchedAt
      current.sourceId = sourceId
    }
  }

  for (const [id, tip] of merged) {
    db!.run(
      `INSERT INTO tips_by_provider
      (id, source_id, provider, market_type, selection_name, event_id, price, fetched_at, enabled)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        id,
        tip.sourceId,
        tip.provider,
        tip.marketType,
        tip.selectionName,
        tip.eventId,
        tip.price,
        tip.fetchedAt,
        tip.enabled ? 1 : 0
      ]
    )
    for (const sourceId of tip.sources) {
      db!.run(
        'INSERT OR IGNORE INTO tip_source_items (source_id, tip_id) VALUES (?, ?)',
        [sourceId, id]
      )
    }
  }
}

export function getDatabase(): SqlJsDatabase {
  if (!db) throw new Error('Database not initialized')
  return db
}

export function queryAll<T extends Record<string, unknown>>(
  sql: string,
  params: SqlValue[] = []
): T[] {
  const database = getDatabase()
  const stmt = database.prepare(sql)
  stmt.bind(params)
  const rows: T[] = []
  while (stmt.step()) {
    rows.push(stmt.getAsObject() as T)
  }
  stmt.free()
  return rows
}

export function queryGet<T extends Record<string, unknown>>(
  sql: string,
  params: SqlValue[] = []
): T | undefined {
  const rows = queryAll<T>(sql, params)
  return rows[0]
}

export function runSql(sql: string, params: SqlValue[] = []): void {
  refuseOutdated()
  getDatabase().run(sql, params)
  if (!inTransaction) persist()
}

export function runTransaction(fn: () => void): void {
  refuseOutdated()
  const database = getDatabase()
  const snapshot = database.export()
  inTransaction = true
  try {
    database.run('BEGIN TRANSACTION')
    fn()
    database.run('COMMIT')
    persist()
  } catch (err) {
    try { database.run('ROLLBACK') } catch { /* COMMIT may already have completed before persistence failed. */ }
    // sql.js commits in memory before the exported file is atomically replaced.
    // Restore the exact pre-call state on every failure and preserve the original error.
    try {
      database.close()
      if (SQL) db = new SQL.Database(snapshot)
      else db = null
    } catch {
      db = null
    }
    throw err
  } finally {
    inTransaction = false
  }
}

export async function reloadDatabase(path: string, hideOldSecrets?: DataMigration): Promise<void> {
  const previous = dbNeedsInitializationRetry ? null : db
  const previousPath = dbPath
  if (!previous) closeDatabase(false)
  const wasOutdated = outdated
  db = null
  outdated = false
  try {
    // Not a new installation: an empty database would forget every order and its exposure.
    if (previous && isDatabaseFileMissing(path)) throw new Error('Arquivo do banco de dados ausente')
    // Without a pause when sql.js is loaded: nobody finds the database closed.
    await initDatabase(path, hideOldSecrets)
  } catch (error) {
    if (previous) {
      try { (db as SqlJsDatabase | null)?.close() } catch { /* never opened */ }
      db = previous
      dbPath = previousPath
      dbNeedsInitializationRetry = false
      outdated = true
    } else {
      outdated = wasOutdated
    }
    throw error
  }
  previous?.close()
}

export function closeDatabase(persistBeforeClose = false): void {
  if (db) {
    if (persistBeforeClose) persist()
    db.close()
    db = null
    dbPath = null
    dbNeedsInitializationRetry = false
    outdated = false
  }
}
