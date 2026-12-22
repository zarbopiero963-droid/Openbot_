import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from 'fs'
import { tmpdir } from 'os'
import { join } from 'path'
import initSqlJs from 'sql.js'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { BetRecord } from '@bolt-types/index'
import { queryGet } from '../../src/storage/database'
import { killSwitch } from '../../src/execution/killSwitch'
import { realGate } from '../../src/execution/realGate'
import { StorageManager } from '../../src/storage'
import { queryAll } from '../../src/storage/database'

vi.mock('@logging/index', () => ({ logger: { info: vi.fn(), warning: vi.fn(), debug: vi.fn(), error: vi.fn(), getDirectory: () => null } }))

let dir: string
let storage: StorageManager
const path = (...parts: string[]): string => join(dir, ...parts)
const db = (): string => path('openbot.db')
const request = (): string => path('openbot.db.restore-request.json')
const kinds = (): string[] => storage.getBackupStatus().backups.map((item) => item.kind)

const bet = (id: string): BetRecord => ({
  id, clientReference: `ref-${id}`, strategyId: 's', strategyName: 'S', eventId: 'e', eventName: 'A v B', marketId: 'm', marketName: 'ML',
  selectionId: id, selectionName: 'A', side: 'BACK', odds: 2, stake: 5, status: 'ACCEPTED', mode: 'REAL', externalBetId: `x-${id}`, placedAt: '2026-12-15T10:00:00.000Z'
})
const save = (id: string): Promise<void> => storage.saveBet(bet(id), `k-${id}`)
const ids = async (): Promise<string[]> => (await storage.getBets()).map((item) => item.id).sort()

async function start(): Promise<{ initialized: boolean; error?: string }> {
  storage = new StorageManager()
  storage.setBookmaker('betfair')
  return storage.initialize(dir)
}
async function restart(): Promise<void> {
  await storage.close()
  expect((await start()).initialized).toBe(true)
}

beforeEach(async () => {
  dir = mkdtempSync(join(tmpdir(), 'c04-db-'))
  expect((await start()).initialized).toBe(true)
})
afterEach(async () => {
  await storage.close()
  rmSync(dir, { recursive: true, force: true })
})

describe('copies', () => {
  it('a copy is the exact file, readable only by the user, and opens as a database', async () => {
    await save('a')
    const { name, kind, size } = await storage.createBackup('manual')
    const bytes = readFileSync(path('backups', name))
    expect(bytes.equals(readFileSync(db()))).toBe(true)
    expect([kind, size]).toEqual(['manual', bytes.length])
    if (process.platform !== 'win32') expect([statSync(path('backups', name)).mode & 0o777, statSync(path('backups')).mode & 0o777]).toEqual([0o600, 0o700])
    expect(readdirSync(path('backups'))).toEqual([name])
    expect(await ids()).toEqual(['a'])
  })

  it('two copies in the same moment do not replace each other', async () => {
    vi.spyOn(Date, 'now').mockReturnValue(Date.parse('2026-12-22T10:00:00.000Z'))
    const names = [(await storage.createBackup('manual')).name, (await storage.createBackup('manual')).name]
    vi.restoreAllMocks()
    expect(new Set(names).size).toBe(2)
  })

  it('waits for an order in progress', async () => {
    let free = (): void => {}
    const order = storage.withOrderExecutionLock(() => new Promise<void>((done) => { free = done }))
    await vi.waitFor(() => expect(String(free)).toContain('native'))
    let made = false
    const copy = storage.createBackup('manual').then(() => { made = true })
    await new Promise((done) => setTimeout(done, 100))
    expect(made).toBe(false)
    free()
    await Promise.all([order, copy])
    expect(made).toBe(true)
  })

  it('once a day; the last 7 automatic copies stay, the others are never deleted', async () => {
    mkdirSync(path('backups'))
    const old = Array.from({ length: 9 }, (_, day) => `openbot-2026-11-0${day + 1}T10-00-00-000Z-auto.db`)
    const others = ['manual', 'pre-restore', 'rescue'].map((kind) => `openbot-2026-01-01T10-00-00-000Z-${kind}.db`)
    for (const name of [...old, ...others, 'note.txt']) writeFileSync(path('backups', name), 'x')
    const made = await storage.backupIfDue()
    expect(made?.kind).toBe('auto')
    expect(await storage.backupIfDue()).toBeNull()
    expect(readdirSync(path('backups')).sort()).toEqual([...others, 'note.txt', ...old.slice(3), made!.name].sort())
    vi.spyOn(Date, 'now').mockReturnValue(Date.parse(made!.createdAt) + 86_399_999)
    expect(await storage.backupIfDue()).toBeNull()
    vi.spyOn(Date, 'now').mockReturnValue(Date.parse(made!.createdAt) + 86_400_000)
    expect((await storage.backupIfDue())?.kind).toBe('auto')
    vi.restoreAllMocks()
  })

  it.each([1, 7])('%i copies dated in the future (clock corrected later): still one a day, no good copy deleted', async (count) => {
    mkdirSync(path('backups'))
    const now = Date.parse('2026-12-22T12:00:00.000Z')
    const future = Array.from({ length: count }, (_, day) => `openbot-2027-06-0${day + 1}T10-00-00-000Z-auto.db`)
    const daily = Array.from({ length: 6 }, (_, day) => `openbot-2026-12-1${day + 4}T10-00-00-000Z-auto.db`)
    for (const name of [...future, ...daily]) writeFileSync(path('backups', name), 'x')
    const made: string[] = []
    for (let hour = 0; hour < 12; hour++) {
      vi.spyOn(Date, 'now').mockReturnValue(now + hour * 3_600_000)
      const copy = await storage.backupIfDue()
      if (copy) made.push(copy.name)
    }
    expect(made).toHaveLength(1)
    expect(readdirSync(path('backups')).sort()).toEqual([...future, ...daily, ...made].sort())
    vi.spyOn(Date, 'now').mockReturnValue(now + 24 * 3_600_000)
    expect((await storage.backupIfDue())?.kind).toBe('auto')
    expect(readdirSync(path('backups'))).not.toContain(daily[0])
    vi.restoreAllMocks()
  })

  it('with the kill switch on no older copy is deleted: the current data may be the wrong ones', async () => {
    mkdirSync(path('backups'))
    for (let day = 1; day <= 9; day++) writeFileSync(path('backups', `openbot-2026-11-0${day}T10-00-00-000Z-auto.db`), 'x')
    await storage.activateKillSwitch('MANUAL', 'test')
    await storage.backupIfDue()
    expect(kinds().filter((kind) => kind === 'auto')).toHaveLength(10)
  })
})

describe('T-C04-01 — restore', () => {
  it('copy, corruption, restore: the same database; kill switch on and LIVE off; the damaged file is kept', async () => {
    await save('a')
    await storage.setLiveEnabled(true)
    const { name } = await storage.createBackup('manual')
    const good = readFileSync(path('backups', name))
    await save('b')
    await storage.close()
    const damaged = Buffer.from(good)
    damaged.fill(0x5a, 100, 9000)
    writeFileSync(db(), damaged)

    const degraded = await start()
    expect(degraded.initialized).toBe(false)
    // The database cannot be opened, but the operator can still ask for the restore.
    await storage.requestRestore(name)
    expect(readFileSync(db()).equals(damaged)).toBe(true)
    expect(storage.getBackupStatus().pendingRestore).toBe(name)
    const id = killSwitch.getState().record?.id
    await restart()

    expect(await ids()).toEqual(['a'])
    expect(queryAll('PRAGMA integrity_check')).toEqual([{ integrity_check: 'ok' }])
    expect(storage.getBackupStatus()).toMatchObject({ lastRestore: { name }, pendingRestore: undefined })
    expect(storage.getBackupStatus().lastRestore?.error).toBeUndefined()
    expect(existsSync(request())).toBe(false)
    expect(killSwitch.getState().record?.id).toBe(id)
    expect(realGate.getState().live).toBe(false)
    expect(queryAll('SELECT enabled FROM live_gate')).toEqual([{ enabled: 0 }])
    const kept = readdirSync(path('backups')).filter((item) => item.includes('pre-restore'))
    expect(kept).toHaveLength(1)
    expect(readFileSync(path('backups', kept[0])).equals(damaged)).toBe(true)
    // Only at one start.
    await restart()
    expect(storage.getBackupStatus().lastRestore).toBeUndefined()
  })

  it('kill switch already on: same activation, and the operator still reads of the restore, also after another start', async () => {
    const { record } = await storage.activateKillSwitch('MANUAL', 'my reason')
    // The copy holds the same activation, with its first text.
    const { name } = await storage.createBackup('manual')
    await storage.requestRestore(name)
    expect(storage.isRestorePending()).toBe(true)
    await restart()
    await restart()
    expect(storage.isRestorePending()).toBe(false)
    expect(killSwitch.getState().record).toMatchObject({ id: record!.id, reason: 'MANUAL', detail: expect.stringMatching(/^Banco de dados restaurado da cópia .* — my reason$/) })
    const detail = killSwitch.getState().record!.detail
    expect(queryGet<{ detail: string }>('SELECT detail FROM kill_switch')!.detail).toBe(detail)
  })

  it('two restores in a row: the operator reads of both, each once', async () => {
    const [first, second] = [(await storage.createBackup('manual')).name, (await storage.createBackup('manual')).name]
    const text = (name: string): string => `Banco de dados restaurado da cópia ${name}: confira na casa as ordens feitas depois dela`
    await storage.requestRestore(first)
    await restart()
    expect(killSwitch.getState().record).toMatchObject({ reason: 'DB_RESTORED', detail: text(first) })
    await storage.requestRestore(second)
    await restart()
    expect(killSwitch.getState().record).toMatchObject({ reason: 'DB_RESTORED', detail: `${text(second)} — ${text(first)}`.slice(0, 300) })
  })

  it('with LIVE off the restored file is bit for bit the copy', async () => {
    await save('a')
    const { name } = await storage.createBackup('manual')
    // The switch is already on for the same reason: nothing has to be written in the database.
    await save('b')
    await storage.requestRestore(name)
    await storage.close()
    const before = readFileSync(path('backups', name))
    let restored: Buffer | null = null
    const trip = vi.spyOn(killSwitch, 'redactDetail').mockImplementation(() => { restored = readFileSync(db()) })
    expect((await start()).initialized).toBe(true)
    trip.mockRestore()
    expect(restored!.equals(before)).toBe(true)
    expect(killSwitch.getState()).toMatchObject({ active: true, record: { reason: 'DB_RESTORED' } })
    expect(await ids()).toEqual(['a'])
    // The data replaced can come back in the same way.
    const replaced = storage.getBackupStatus().backups.find((item) => item.kind === 'pre-restore')!
    await storage.requestRestore(replaced.name)
    await restart()
    expect(await ids()).toEqual(['a', 'b'])
  })

  it('nothing is replaced while the application is open', async () => {
    const { name } = await storage.createBackup('manual')
    await save('a')
    await storage.requestRestore(name)
    await storage.withOrderExecutionLock(async () => undefined)
    expect(await ids()).toEqual(['a'])
    expect(killSwitch.isActive()).toBe(false)
  })

  it('refused at once: unknown name, another file of the computer, damaged copy, other database, newer version', async () => {
    const SQL = await initSqlJs()
    const { name } = await storage.createBackup('manual')
    const good = readFileSync(path('backups', name))
    const variant = (sql: string): Buffer => { const copy = new SQL.Database(good); copy.run(sql); const bytes = Buffer.from(copy.export()); copy.close(); return bytes }
    const other = new SQL.Database(); other.run('CREATE TABLE a (b)')
    const copies: Record<string, [Buffer, RegExp]> = {
      'openbot-2026-01-01T10-00-00-000Z-manual.db': [good.subarray(0, 5000), /não pode ser restaurada/],
      'openbot-2026-01-02T10-00-00-000Z-manual.db': [Buffer.from('not a database'), /not a database/],
      'openbot-2026-01-03T10-00-00-000Z-manual.db': [Buffer.from(other.export()), /não é um banco de dados do OpenBot/],
      'openbot-2026-01-04T10-00-00-000Z-manual.db': [variant("INSERT INTO migrations (id) VALUES ('027')"), /versão mais nova/],
      'openbot-2026-01-05T10-00-00-000Z-manual.db': [Buffer.alloc(0), /não é um banco de dados do OpenBot/],
      // Opens, and its tables can be read: only integrity_check sees the damage.
      'openbot-2026-01-06T10-00-00-000Z-manual.db': [Buffer.concat([good.subarray(0, 36), Buffer.from([0, 0, 0, 9]), good.subarray(40)]), /integrity_check/]
    }
    for (const [file, [bytes, message]] of Object.entries(copies)) {
      writeFileSync(path('backups', file), bytes)
      await expect(storage.requestRestore(file), file).rejects.toThrow(message)
    }
    writeFileSync(path('outside.db'), good)
    for (const file of ['', 'missing.db', '../outside.db', path('outside.db'), `../backups/${name}`]) {
      await expect(storage.requestRestore(file), file).rejects.toThrow('não encontrada')
    }
    expect(existsSync(request())).toBe(false)
  })

  it('refused at the start: copy changed or deleted after the request, damaged request; the data do not change', async () => {
    const { name } = await storage.createBackup('manual')
    await save('a')
    for (const spoil of [
      () => writeFileSync(path('backups', name), readFileSync(db())),
      () => rmSync(path('backups', name)),
      () => writeFileSync(request(), '{')
    ]) {
      if (existsSync(path('backups', name))) await storage.requestRestore(name)
      spoil()
      await restart()
      expect(storage.getBackupStatus().lastRestore?.error).toBeTruthy()
      expect(existsSync(request())).toBe(false)
      expect(await ids()).toEqual(['a'])
      expect(killSwitch.isActive()).toBe(false)
    }
  })

  it('interrupted after the replacement: done again at the next start, with LIVE off', async () => {
    await storage.setLiveEnabled(true)
    const { name } = await storage.createBackup('manual')
    await save('a')
    await storage.requestRestore(name)
    const asked = readFileSync(request())
    await storage.close()
    writeFileSync(db(), readFileSync(path('backups', name)))
    writeFileSync(request(), asked)
    expect((await start()).initialized).toBe(true)
    expect(await ids()).toEqual([])
    expect(realGate.getState().live).toBe(false)
    expect(killSwitch.isActive()).toBe(true)
  })

  it('a copy that cannot be opened by this version leaves the previous data', async () => {
    const SQL = await initSqlJs()
    const { name } = await storage.createBackup('manual')
    const copy = new SQL.Database(readFileSync(path('backups', name)))
    // Passes the checks, but a migration fails on it.
    copy.run("DELETE FROM migrations WHERE id = '025'")
    writeFileSync(path('backups', name), Buffer.from(copy.export()))
    copy.close()
    await save('a')
    await storage.requestRestore(name)
    await restart()
    expect(storage.getBackupStatus().lastRestore?.error).toMatch(/duplicate column/)
    expect(await ids()).toEqual(['a'])
  })

  it('the copies made before a change of version can be restored too', async () => {
    await save('a')
    writeFileSync(path('openbot.db.pre-026.bak'), readFileSync(db()))
    await save('b')
    expect(kinds()).toEqual(['migration'])
    await storage.requestRestore('openbot.db.pre-026.bak')
    await restart()
    expect(await ids()).toEqual(['a'])
  })
})

describe('T-C04-FU-04 — file of the database lost while the application is open', () => {
  const lose: Array<[string, () => void]> = [
    ['missing', () => rmSync(db())],
    ['empty', () => writeFileSync(db(), '')],
    ['damaged', () => writeFileSync(db(), 'x'.repeat(5000))]
  ]
  it.each(lose)('%s: the operator is warned, the orders are saved from memory and can be restored', async (_name, spoil) => {
    await save('a')
    spoil()
    await expect(storage.withOrderExecutionLock(async () => undefined)).rejects.toThrow()
    expect(killSwitch.getState()).toMatchObject({ active: true, record: { reason: 'DB_INTEGRITY' } })
    await expect(storage.withOrderExecutionLock(async () => undefined)).rejects.toThrow()
    expect(kinds()).toEqual(['rescue'])
    expect(await storage.getOpenExposure('REAL')).toBe(5)
    await storage.close()
    expect(kinds()).toEqual(['rescue'])

    await start()
    expect(killSwitch.isActive()).toBe(true)
    await storage.requestRestore(storage.getBackupStatus().backups.find((item) => item.kind === 'rescue')!.name)
    await restart()
    expect(await ids()).toEqual(['a'])
    expect(await storage.getOpenExposure('REAL')).toBe(5)
    expect(killSwitch.isActive()).toBe(true)
  })

  it.each(lose)('%s, noticed only when closing: saved in the same way', async (_name, spoil) => {
    await save('a')
    spoil()
    await storage.close()
    expect(readdirSync(path('backups'))).toEqual([expect.stringMatching(/-rescue\.db$/)])
  })

  it('an ordinary close saves nothing more', async () => {
    await save('a')
    await storage.close()
    expect(existsSync(path('backups'))).toBe(false)
  })

  it('lost while the application was closed: an empty history never starts without a warning', async () => {
    await save('a')
    await storage.createBackup('auto')
    await storage.close()
    rmSync(db())
    expect((await start()).initialized).toBe(true)
    expect(killSwitch.getState()).toMatchObject({ active: true, record: { reason: 'DB_INTEGRITY', detail: expect.stringContaining('Restaure uma cópia') } })
  })

  it('the first start after the loss is interrupted: the next one still warns', async () => {
    await save('a')
    await storage.createBackup('auto')
    await storage.close()
    rmSync(db())
    storage = new StorageManager()
    storage.setBookmaker('betfair')
    // The new file is already on disk when this migration, the last one, fails.
    storage.useSecrets({} as never, () => { throw new Error('synthetic interruption') })
    expect((await storage.initialize(dir)).initialized).toBe(false)
    expect(existsSync(db())).toBe(true)
    await storage.close()
    expect((await start()).initialized).toBe(true)
    expect(await ids()).toEqual([])
    expect(killSwitch.getState()).toMatchObject({ active: true, record: { reason: 'DB_INTEGRITY', detail: expect.stringContaining('Restaure uma cópia') } })
  })

  it('lost with the kill switch already on: the operator still reads of the empty history', async () => {
    await save('a')
    await storage.createBackup('auto')
    const { record } = await storage.activateKillSwitch('MANUAL', 'my reason')
    await storage.close()
    rmSync(db())
    await start()
    expect(killSwitch.getState().record).toMatchObject({ id: record!.id, reason: 'MANUAL', detail: expect.stringMatching(/^Arquivo do banco de dados ausente ao iniciar: .* — my reason$/) })
  })

  it('a new installation starts without a warning', () => {
    expect(killSwitch.isActive()).toBe(false)
  })
})
