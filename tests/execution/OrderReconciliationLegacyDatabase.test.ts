import { afterEach, describe, expect, it } from 'vitest'
import initSqlJs from 'sql.js'
import { mkdtempSync, rmSync, writeFileSync } from 'fs'
import { tmpdir } from 'os'
import { join } from 'path'
import { StorageManager } from '@storage/index'
import { queryGet } from '../../src/storage/database'

let activeStorage: StorageManager | undefined
let activeDir: string | undefined

afterEach(async () => {
  if (activeStorage) await activeStorage.close()
  activeStorage = undefined
  if (activeDir) rmSync(activeDir, { recursive: true, force: true })
  activeDir = undefined
})

describe('legacy SQLite database upgrade to migration 018', () => {
  it('applies migration 018 to a real pre-018 database and preserves existing uncertain orders', async () => {
    activeDir = mkdtempSync(join(tmpdir(), 'openbot-legacy-db-'))
    const SQL = await initSqlJs()
    const legacyDb = new SQL.Database()
    legacyDb.run("CREATE TABLE migrations (id TEXT PRIMARY KEY, applied_at TEXT NOT NULL DEFAULT (datetime('now')))")
    for (let version = 1; version <= 17; version++) {
      legacyDb.run('INSERT INTO migrations (id) VALUES (?)', [String(version).padStart(3, '0')])
    }
    legacyDb.run(`CREATE TABLE bets (
      id TEXT PRIMARY KEY, strategy_id TEXT NOT NULL, strategy_name TEXT NOT NULL,
      event_id TEXT NOT NULL, event_name TEXT NOT NULL, market_id TEXT NOT NULL,
      market_name TEXT NOT NULL, selection_id TEXT NOT NULL, selection_name TEXT NOT NULL,
      side TEXT NOT NULL, odds REAL NOT NULL, stake REAL NOT NULL, result REAL,
      status TEXT NOT NULL, mode TEXT NOT NULL, external_bet_id TEXT,
      duplication_key TEXT, placed_at TEXT NOT NULL, settled_at TEXT, tip_id TEXT,
      status_message TEXT, bookmaker TEXT NOT NULL
    )`)
    legacyDb.run(`INSERT INTO bets (
      id, strategy_id, strategy_name, event_id, event_name, market_id, market_name,
      selection_id, selection_name, side, odds, stake, status, mode,
      duplication_key, placed_at, bookmaker
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`, [
      'legacy-pending-1', 'legacy-strategy', 'Legacy strategy', 'legacy-event', 'Home v Away',
      'legacy-market', 'Match Odds', 'home', 'Home', 'BACK', 2.1, 7.5, 'PENDING',
      'SIMULATION', 'legacy-strategy:legacy-event:legacy-market', '2026-12-14T10:00:00.000Z', 'betfair'
    ])
    writeFileSync(join(activeDir, 'openbot.db'), Buffer.from(legacyDb.export()))
    legacyDb.close()

    activeStorage = new StorageManager()
    activeStorage.setBookmaker('betfair')
    expect(await activeStorage.initialize(activeDir)).toMatchObject({ initialized: true })

    expect(queryGet('SELECT id FROM migrations WHERE id = ?', ['018'])).toBeDefined()
    const preserved = await activeStorage.getBets({ mode: 'SIMULATION', status: 'PENDING' })
    expect(preserved).toHaveLength(1)
    expect(preserved[0]).toMatchObject({
      id: 'legacy-pending-1', strategyId: 'legacy-strategy', eventId: 'legacy-event',
      marketId: 'legacy-market', selectionId: 'home', side: 'BACK', odds: 2.1,
      stake: 7.5, status: 'PENDING', mode: 'SIMULATION'
    })
    expect(preserved[0].clientReference).toBeUndefined()
    expect(await activeStorage.getOrdersAwaitingReconciliation('SIMULATION')).toHaveLength(1)
    expect(await activeStorage.findSimulatedProviderOrdersByReference('not-present')).toEqual([])

    await activeStorage.close()
    activeStorage = new StorageManager()
    activeStorage.setBookmaker('betfair')
    expect(await activeStorage.initialize(activeDir)).toMatchObject({ initialized: true })
    const reopened = await activeStorage.getBets({ mode: 'SIMULATION', status: 'PENDING' })
    expect(reopened).toHaveLength(1)
    expect(reopened[0].id).toBe('legacy-pending-1')
    expect(queryGet('SELECT id FROM migrations WHERE id = ?', ['018'])).toBeDefined()
  })
})
