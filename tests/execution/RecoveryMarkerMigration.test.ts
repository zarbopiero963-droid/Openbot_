import { afterEach, describe, expect, it } from 'vitest'
import initSqlJs from 'sql.js'
import { copyFileSync, existsSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'fs'
import { tmpdir } from 'os'
import { join } from 'path'
import { StorageManager } from '@storage/index'
import { queryAll, queryGet } from '../../src/storage/database'

/**
 * E03 R1: migration 020 adds the nullable `bets.recovered_at` marker. It must be additive,
 * non-destructive, backed up (verified) before touching an existing database, roll back
 * atomically on failure and stay readable by the previous schema.
 */

let storage: StorageManager | undefined
let dir: string | undefined

afterEach(async () => {
  if (storage) await storage.close()
  storage = undefined
  if (dir) rmSync(dir, { recursive: true, force: true })
  dir = undefined
})

const BET_COLUMNS = `id, strategy_id, strategy_name, event_id, event_name, market_id, market_name,
  selection_id, selection_name, side, odds, stake, result, status, mode, external_bet_id,
  duplication_key, placed_at, settled_at, tip_id, status_message, bookmaker, client_reference`

/** Builds a real pre-020 database: current schema minus migration 020, with given rows. */
async function legacyPre020Database(rows: Array<Record<string, unknown>>, alreadyHasColumn = false): Promise<string> {
  dir = mkdtempSync(join(tmpdir(), 'openbot-mig020-'))
  const seed = new StorageManager()
  seed.setBookmaker('betdex')
  expect((await seed.initialize(dir)).initialized).toBe(true)
  await seed.close()
  const path = join(dir, 'openbot.db')
  const SQL = await initSqlJs()
  const db = new SQL.Database(readFileSync(path))
  if (!alreadyHasColumn) db.run('ALTER TABLE bets DROP COLUMN recovered_at')
  db.run("DELETE FROM migrations WHERE id = '020'")
  for (const row of rows) {
    db.run(
      `INSERT INTO bets (${BET_COLUMNS}) VALUES (${BET_COLUMNS.split(',').map(() => '?').join(', ')})`,
      BET_COLUMNS.split(',').map((column) => (row[column.trim()] ?? null) as never)
    )
  }
  writeFileSync(path, Buffer.from(db.export()))
  db.close()
  for (const file of readdirSync(dir)) if (file.endsWith('.bak')) rmSync(join(dir, file))
  return path
}

function betRow(id: string, extra: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    id, strategy_id: 's', strategy_name: 'S', event_id: `e-${id}`, event_name: 'A v B', market_id: 'betdex|pe|pm|po',
    market_name: 'ML', selection_id: 'po', selection_name: 'A', side: 'BACK', odds: 2, stake: 10, result: null,
    status: 'UNMATCHED', mode: 'REAL', external_bet_id: `bdx-${id}`, duplication_key: `dup-${id}`,
    placed_at: '2026-12-18 10:00:00', settled_at: null, tip_id: null, status_message: '', bookmaker: 'betdex',
    client_reference: `ref-${id}`, ...extra
  }
}

async function openStorage(): Promise<StorageManager> {
  const manager = new StorageManager()
  manager.setBookmaker('betdex')
  return manager
}

describe('migration 020 — persistent recovery marker', () => {
  it('backs up and verifies the original file, preserves every row and marks only reconciled rows', async () => {
    const path = await legacyPre020Database([
      betRow('normal'),
      betRow('reconciled', { status_message: 'Reconciled by stable client reference', status: 'ACCEPTED' }),
      betRow('uncertain', { status: 'UNKNOWN', external_bet_id: null })
    ])
    const original = readFileSync(path)

    storage = await openStorage()
    expect((await storage.initialize(dir!)).initialized).toBe(true)

    const backup = `${path}.pre-020.bak`
    expect(readFileSync(backup).equals(original)).toBe(true)
    expect(queryGet('SELECT id FROM migrations WHERE id = ?', ['020'])).toBeDefined()
    const rows = queryAll<{ id: string; status: string; stake: number; client_reference: string; recovered_at: string | null }>(
      'SELECT id, status, stake, client_reference, recovered_at FROM bets ORDER BY id'
    )
    expect(rows.map((row) => [row.id, row.status, row.stake, row.client_reference])).toEqual([
      ['normal', 'UNMATCHED', 10, 'ref-normal'],
      ['reconciled', 'ACCEPTED', 10, 'ref-reconciled'],
      ['uncertain', 'UNKNOWN', 10, 'ref-uncertain']
    ])
    expect(rows.find((row) => row.id === 'reconciled')!.recovered_at).toBeTruthy()
    expect(rows.find((row) => row.id === 'normal')!.recovered_at).toBeNull()
    expect(rows.find((row) => row.id === 'uncertain')!.recovered_at).toBeNull()
    // Uncertain rows stay protected by status even without the marker.
    expect(storage.getAutoMutationGuard('uncertain')).toEqual({ exists: true, recovered: false, uncertain: true })
    expect(storage.getAutoMutationGuard('reconciled')).toEqual({ exists: true, recovered: true, uncertain: false })
    expect(storage.getAutoMutationGuard('normal')).toEqual({ exists: true, recovered: false, uncertain: false })
    expect(storage.getAutoMutationGuard('missing')).toEqual({ exists: false, recovered: false, uncertain: false })

    // Restart: the migration is not repeated and the backup is not rewritten.
    await storage.close()
    storage = await openStorage()
    expect((await storage.initialize(dir!)).initialized).toBe(true)
    expect(readdirSync(dir!).filter((file) => file.endsWith('.bak'))).toEqual(['openbot.db.pre-020.bak'])
  })

  it('the backup restores the exact pre-migration database, which then migrates again', async () => {
    const path = await legacyPre020Database([betRow('one')])
    storage = await openStorage()
    expect((await storage.initialize(dir!)).initialized).toBe(true)
    await storage.close()
    storage = undefined

    copyFileSync(`${path}.pre-020.bak`, path)
    const SQL = await initSqlJs()
    const restored = new SQL.Database(readFileSync(path))
    const columns = restored.exec('PRAGMA table_info(bets)')[0].values.map((value) => value[1])
    expect(columns).not.toContain('recovered_at')
    expect(restored.exec("SELECT id FROM migrations WHERE id = '020'")).toEqual([])
    expect(restored.exec('SELECT id, stake FROM bets')[0].values).toEqual([['one', 10]])
    restored.close()

    storage = await openStorage()
    expect((await storage.initialize(dir!)).initialized).toBe(true)
    expect(queryGet<{ recovered_at: string | null }>('SELECT recovered_at FROM bets WHERE id = ?', ['one'])).toEqual({ recovered_at: null })
  })

  it('a failing migration rolls back atomically and leaves the user file byte-identical', async () => {
    // The column already exists but migration 020 is not recorded: ALTER TABLE fails.
    const path = await legacyPre020Database([betRow('kept')], true)
    const original = readFileSync(path)
    storage = await openStorage()
    const status = await storage.initialize(dir!)
    expect(status.initialized).toBe(false)
    expect(status.error).toMatch(/duplicate column name: recovered_at/)
    expect(readFileSync(path).equals(original)).toBe(true)
    expect(readFileSync(`${path}.pre-020.bak`).equals(original)).toBe(true)
    storage = undefined
  })

  it('stays compatible with the previous schema: inserts without the new column keep working', async () => {
    await legacyPre020Database([])
    storage = await openStorage()
    expect((await storage.initialize(dir!)).initialized).toBe(true)
    await storage.saveBet({
      id: 'new', strategyId: 's', strategyName: 'S', eventId: 'e', eventName: 'A v B', marketId: 'm', marketName: 'ML',
      selectionId: 'x', selectionName: 'A', side: 'BACK', odds: 2, stake: 5, status: 'PENDING', mode: 'REAL',
      placedAt: '2026-12-19 10:00:00', clientReference: 'ref-new'
    }, 'dup-new')
    expect((await storage.getBets({ mode: 'REAL' })).map((bet) => bet.id)).toEqual(['new'])
    expect(storage.getAutoMutationGuard('new')).toEqual({ exists: true, recovered: false, uncertain: true })
  })

  it('creates no backup for a brand-new database and never overwrites a different existing backup', async () => {
    dir = mkdtempSync(join(tmpdir(), 'openbot-mig020-new-'))
    storage = await openStorage()
    expect((await storage.initialize(dir)).initialized).toBe(true)
    expect(readdirSync(dir).filter((file) => file.endsWith('.bak'))).toEqual([])
    await storage.close()
    storage = undefined
    rmSync(dir, { recursive: true, force: true })

    const path = await legacyPre020Database([betRow('x')])
    writeFileSync(`${path}.pre-020.bak`, 'an older, unrelated backup')
    storage = await openStorage()
    expect((await storage.initialize(dir!)).initialized).toBe(true)
    expect(readFileSync(`${path}.pre-020.bak`, 'utf8')).toBe('an older, unrelated backup')
    const extra = readdirSync(dir!).filter((file) => /^openbot\.db\.pre-020\.\d+\.bak$/.test(file))
    expect(extra).toHaveLength(1)
    expect(existsSync(join(dir!, extra[0]))).toBe(true)
  })
})
