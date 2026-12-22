import { mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'fs'
import { tmpdir } from 'os'
import { join } from 'path'
import initSqlJs, { type Database } from 'sql.js'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

// FU-B06-A and FU-B06-D: the real storage, vault and sources on a simulated Electron encryption (v11 = system keyring).
const e = vi.hoisted(() => ({ backend: 'gnome_libsecret' }))
vi.mock('electron', () => ({
  BrowserWindow: { getAllWindows: () => [] },
  safeStorage: {
    isEncryptionAvailable: () => true,
    getSelectedStorageBackend: () => e.backend,
    encryptString: (text: string) => Buffer.from((e.backend === 'basic_text' ? 'v10' : 'v11') + Buffer.from(text).toString('hex')),
    decryptString: (data: Buffer) => Buffer.from(data.toString().slice(3), 'hex').toString()
  }
}))
vi.mock('@futodds/index', () => ({ futoddsClient: { getKnownGames: () => [] } }))
const lines = vi.hoisted(() => [] as string[])
vi.mock('@logging/index', () => {
  const add = (line: string) => { lines.push(line) }
  return { logger: { info: add, warning: add, error: add, debug: add, getDirectory: () => null } }
})

const TOKEN = 'tip-synthetic-token-1'
const RAW = 'raw-synthetic-key-without-a-shape'
const URL_1 = `https://csv.invalid/feed.csv?token=${TOKEN}`
const SHOWN_1 = 'https://csv.invalid/feed.csv?…'
const realPlatform = process.platform
let dir: string

/** Fresh modules = the application restarted. */
async function start(env: Record<string, string> = {}, before?: (secrets: typeof import('../../src/secrets')) => void) {
  vi.resetModules()
  const secrets = await import('../../src/secrets')
  secrets.runtimeSecrets.load(env)
  before?.(secrets)
  const { TipUrlVault } = await import('../../src/tips/TipUrlVault')
  const { storageManager: storage } = await import('../../src/storage')
  const { TipsService } = await import('../../src/tips/TipsService')
  const vault = new TipUrlVault()
  vault.initialize(dir)
  storage.useSecrets(vault, secrets.registerStoredSecrets)
  storage.setBookmaker('betfair')
  expect(await storage.initialize(dir)).toMatchObject({ initialized: true })
  return { storage, tips: new TipsService() }
}
type App = Awaited<ReturnType<typeof start>>

const db = (): string => join(dir, 'openbot.db')
async function edit(run: (database: Database) => void): Promise<void> {
  const SQL = await initSqlJs()
  const database = new SQL.Database(readFileSync(db()))
  run(database)
  writeFileSync(db(), Buffer.from(database.export()))
  database.close()
}
async function rows(sql: string, file = db()): Promise<unknown[][]> {
  const SQL = await initSqlJs()
  const database = new SQL.Database(readFileSync(file))
  const values = database.exec(sql)[0]?.values ?? []
  database.close()
  return values
}
/** Every file of the profile that holds the text as it is. */
const holding = (text: string): string[] => readdirSync(dir, { recursive: true, withFileTypes: true })
  .filter((entry) => entry.isFile() && readFileSync(join(entry.parentPath, entry.name)).includes(text)).map((entry) => entry.name)

/** A database as an older version left it: before migration 026, with texts written as they came. */
async function oldDatabase(): Promise<void> {
  const { storage } = await start()
  for (const id of ['a', 'b', 'c']) {
    await storage.saveBet({
      id, clientReference: `ref-${id}`, strategyId: 's', strategyName: 'S', eventId: 'e', eventName: 'A v B', marketId: 'm', marketName: 'ML',
      selectionId: id, selectionName: 'A', side: 'BACK', odds: 2, stake: 5, status: 'ACCEPTED', mode: 'REAL', placedAt: '2026-12-15T10:00:00.000Z', statusMessage: 'ordinary'
    }, `k-${id}`)
  }
  for (const id of ['1', '2']) {
    await storage.saveTipSource({ id, label: `Source ${id}`, url: `https://csv.invalid/plain${id}.csv`, enabled: true, pollIntervalSeconds: 60, lastTipCount: 3, createdAt: '2026-12-15T10:00:00.000Z', updatedAt: '2026-12-15T10:00:00.000Z' })
  }
  await storage.activateKillSwitch('MANUAL', 'ordinary')
  await storage.close()
  await edit((database) => {
    database.run('UPDATE bets SET status_message = ? WHERE id = ?', [`HTTP 400 Authorization: Bearer ${TOKEN} refused`, 'a'])
    database.run('UPDATE bets SET status_message = ? WHERE id = ?', [`refused key ${RAW}`, 'b'])
    // Long enough to leave its pages free when replaced: only a rebuilt file no longer holds them.
    database.run('UPDATE bets SET status_message = ? WHERE id = ?', [`${'x'.repeat(20_000)} token=${TOKEN} ${'y'.repeat(20_000)}`, 'c'])
    database.run('UPDATE tip_sources SET url = ?, last_error = ? WHERE id = ?', [URL_1, `token=${TOKEN}`, '1'])
    database.run('UPDATE kill_switch SET detail = ?', [`token=${TOKEN}`])
    database.run("INSERT INTO logs (id, timestamp, level, message, context) VALUES ('l', 't', 'INFO', ?, ?)", [`token=${TOKEN}`, `token=${TOKEN}`])
    database.run("DELETE FROM migrations WHERE id = '026'")
  })
  const flag = join(dir, 'openbot.db.kill-switch.json')
  writeFileSync(flag, JSON.stringify({ ...JSON.parse(readFileSync(flag, 'utf8')), detail: `token=${TOKEN}` }))
}

let app: App | null = null
const fetched: string[] = []
const sent: string[] = []
beforeEach(() => {
  Object.defineProperty(process, 'platform', { value: 'linux', configurable: true })
  e.backend = 'gnome_libsecret'
  lines.length = 0
  fetched.length = 0
  sent.length = 0
  dir = mkdtempSync(join(tmpdir(), 'c04-old-'))
  vi.stubGlobal('fetch', async (url: string, init: RequestInit) => { fetched.push(url); sent.push((init.headers as Record<string, string>).Authorization ?? ''); return new Response('') })
})
afterEach(async () => {
  await app?.storage.close()
  app = null
  Object.defineProperty(process, 'platform', { value: realPlatform, configurable: true })
  vi.unstubAllGlobals()
  rmSync(dir, { recursive: true, force: true })
})

describe('T-C04-FU-02 — texts written by older versions', () => {
  it('the credentials disappear from the bytes of the database and of the new copies, everything else stays', async () => {
    await oldDatabase()
    const original = readFileSync(db())
    const others = 'SELECT id, status, stake, odds, client_reference, placed_at, status_message IS NULL FROM bets ORDER BY id'
    const events = 'SELECT * FROM order_events ORDER BY id'
    const [betsBefore, eventsBefore] = [await rows(others), await rows(events)]
    const activation = JSON.parse(readFileSync(join(dir, 'openbot.db.kill-switch.json'), 'utf8')).id as string

    // A raw key has no shape: it is recognised because it is one of the stored credentials.
    app = await start({}, ({ SecretSlot }) => {
      const slot = new SecretSlot('stored key')
      slot.initialize(join(dir, 'key.enc'))
      slot.save(RAW)
    })
    await app.storage.createBackup('manual')
    expect(holding(TOKEN)).toEqual(['openbot.db.pre-026.bak'])
    expect(holding(RAW)).toEqual(['openbot.db.pre-026.bak'])
    expect(readFileSync(join(dir, 'openbot.db.pre-026.bak')).equals(original)).toBe(true)

    expect(await rows(others)).toEqual(betsBefore)
    expect(await rows(events)).toEqual(eventsBefore)
    expect((await rows('SELECT status_message FROM bets ORDER BY id')).flat()).toEqual(['HTTP 400 Authorization=***MASKED*** refused', 'refused key ***MASKED***', `${'x'.repeat(20_000)} token=***MASKED*** ${'y'.repeat(20_000)}`])
    expect((await rows('SELECT url, last_error, last_tip_count FROM tip_sources ORDER BY id'))).toEqual([[SHOWN_1, 'token=***MASKED***', 3], ['https://csv.invalid/plain2.csv', null, 3]])
    expect(await rows('PRAGMA integrity_check')).toEqual([['ok']])
    expect(lines.join('\n')).not.toContain(TOKEN)
    const { killSwitch } = await import('../../src/execution/killSwitch')
    expect(killSwitch.getState()).toMatchObject({ active: true, record: { id: activation, reason: 'MANUAL', detail: 'token=***MASKED***' } })
  })

  it('a key known only at this start is recognised too, because it is read before the cleaning', async () => {
    await oldDatabase()
    app = await start({}, ({ SecretSlot }) => {
      const writer = new SecretSlot('writer')
      writer.initialize(join(dir, 'key.enc'))
      writer.save('another-value-that-is-not-the-key')
      writeFileSync(join(dir, 'key.enc'), `v11${Buffer.from(RAW).toString('hex')}`)
    })
    expect(holding(RAW)).toEqual(['openbot.db.pre-026.bak'])
  })

  it('tables that accept no change: cleaned once, then protected as before', async () => {
    await oldDatabase()
    const payload = JSON.stringify({ reason: 'MANUAL', detail: `token=${TOKEN}`, n: 5.5 })
    await edit((database) => {
      database.run(`INSERT INTO order_resolutions (bet_id, bookmaker, mode, decision, outcome, refusal, author, reason, evidence, from_status, to_status, from_message)
        SELECT id, bookmaker, mode, 'LAPSED', 'REFUSED', 'x', 'op', 'my reason', '{}', status, status, ? FROM bets`, [`Authorization: Bearer ${TOKEN}`])
      database.run("INSERT INTO order_events (event_type, bookmaker, source) VALUES ('KILL_SWITCH', 'betfair', 'APPLICATION')")
      database.run('INSERT INTO order_event_payloads (event_id, payload_sanitized) VALUES (last_insert_rowid(), ?)', [payload])
    })
    const guards = "SELECT name, sql FROM sqlite_master WHERE type = 'trigger' ORDER BY name"
    const before = await rows(guards)
    app = await start()
    await app.storage.createBackup('manual')
    expect(holding(TOKEN)).toEqual(['openbot.db.pre-026.bak'])
    expect(await rows(guards)).toEqual(before)
    expect((await rows('SELECT DISTINCT from_message, reason FROM order_resolutions'))).toEqual([['Authorization=***MASKED***', 'my reason']])
    const [[text]] = await rows('SELECT payload_sanitized FROM order_event_payloads ORDER BY event_id DESC LIMIT 1')
    expect(JSON.parse(String(text))).toEqual({ reason: 'MANUAL', detail: 'token=***MASKED***', n: 5.5 })
    await expect(edit((database) => { database.run("UPDATE order_resolutions SET reason = 'changed'") })).rejects.toThrow('append-only')
  })

  it('a failure leaves the database as it was and is tried again at the next start', async () => {
    await oldDatabase()
    const original = readFileSync(db())
    vi.resetModules()
    const { StorageManager } = await import('../../src/storage')
    const storage = new StorageManager()
    storage.setBookmaker('betfair')
    storage.useSecrets({} as never, () => { throw new Error('synthetic failure') })
    expect(await storage.initialize(dir)).toMatchObject({ initialized: false, error: 'synthetic failure' })
    await storage.close()
    expect(readFileSync(db()).equals(original)).toBe(true)
    app = await start()
    expect(holding(TOKEN)).toEqual(['openbot.db.pre-026.bak'])
  })

  it('done once: later starts do not change the database', async () => {
    await oldDatabase()
    app = await start()
    await app.storage.close()
    const after = readFileSync(db())
    app = await start()
    await app.storage.close()
    expect(readFileSync(db()).equals(after)).toBe(true)
  })
})

describe('T-C04-FU-01 — keys in the addresses of the tips', () => {
  const input = (url: string, id?: string) => ({ id, label: 'Feed', url, enabled: true, pollIntervalSeconds: 60 })

  it('existing source: still read after the upgrade and after a restart, its token in no file as it is', async () => {
    await oldDatabase()
    app = await start()
    await app.tips.refreshSource('1')
    await app.storage.close()
    app = await start()
    await app.tips.refreshSource('1')
    await app.storage.createBackup('manual')
    expect(fetched).toEqual([URL_1, URL_1])
    expect(holding(TOKEN)).toEqual(['openbot.db.pre-026.bak'])
    expect(await app.storage.getTipSource('1')).toMatchObject({ url: URL_1, label: 'Source 1', lastError: undefined })
    expect(await app.storage.getTipSource('1')).not.toHaveProperty('urlState')
  })

  it.each([
    ['query', `https://csv.invalid/a.csv?token=${TOKEN}`, 'https://csv.invalid/a.csv?…'],
    ['user and password', `https://user:${TOKEN}@csv.invalid/a.csv`, 'https://…@csv.invalid/a.csv'],
    ['fragment', `https://csv.invalid/a.csv#${TOKEN}`, 'https://csv.invalid/a.csv#…'],
    ['path', 'https://docs.invalid/d/e/2PACX-1vTsyntheticsynthetic/pub', 'https://docs.invalid/d/e/…/pub']
  ])('new source, key in the %s: not in the database, read after a restart', async (_name, url, shown) => {
    app = await start()
    const { id } = await app.tips.saveSource(input(url))
    expect(await rows('SELECT url FROM tip_sources')).toEqual([[shown]])
    await app.storage.close()
    app = await start()
    await app.tips.refreshSource(id)
    // `fetch` refuses an address with user and password.
    const [address, header] = _name === 'user and password' ? ['https://csv.invalid/a.csv', `Basic ${Buffer.from(`user:${TOKEN}`).toString('base64')}`] : [url, '']
    expect(fetched).toEqual([address, address])
    expect(sent).toEqual([header, header])
    expect(holding(url)).toEqual([])
    expect(lines.join('\n')).not.toContain(url)
  })

  it('an address without a key is stored as it is and needs no protection', async () => {
    e.backend = 'basic_text'
    app = await start()
    const { id } = await app.tips.saveSource(input('https://csv.invalid/feeds/valuebet-automation-csv.csv'))
    await app.storage.close()
    app = await start()
    expect(await app.storage.getTipSource(id)).toMatchObject({ url: 'https://csv.invalid/feeds/valuebet-automation-csv.csv' })
    expect(await app.storage.getTipSource(id)).not.toHaveProperty('urlState')
  })

  it('changed, then without a key, then deleted: no old address is left', async () => {
    app = await start()
    const { id } = await app.tips.saveSource(input(URL_1))
    const vault = (): number => readdirSync(join(dir, 'tip-urls')).length
    await app.tips.saveSource(input('https://csv.invalid/feed.csv?token=second-synthetic', id))
    expect((await app.storage.getTipSource(id))?.url).toContain('second-synthetic')
    expect(vault()).toBe(1)
    await app.tips.saveSource(input('https://csv.invalid/feed.csv', id))
    expect(vault()).toBe(0)
    await app.tips.saveSource(input(URL_1, id))
    expect(vault()).toBe(1)
    await app.tips.deleteSource(id)
    expect(vault()).toBe(0)
  })

  it('without a system protection: in memory with a notice, then missing after a restart; nothing is requested without the key', async () => {
    e.backend = 'basic_text'
    app = await start()
    const saved = await app.tips.saveSource(input(URL_1))
    expect(saved).toMatchObject({ url: URL_1, urlState: 'memory' })
    expect(holding(TOKEN)).toEqual([])
    await app.storage.close()
    app = await start()
    expect(await app.storage.getTipSource(saved.id)).toMatchObject({ url: SHOWN_1, urlState: 'missing' })
    await app.tips.refreshSource(saved.id)
    expect(fetched).toEqual([URL_1])
    expect((await app.storage.getTipSource(saved.id))?.lastError).toContain('informe de novo a URL')
    // The other fields can be changed; an incomplete address cannot be saved as if it were a real one.
    expect(await app.tips.saveSource({ ...input(SHOWN_1, saved.id), enabled: false })).toMatchObject({ enabled: false, url: SHOWN_1, urlState: 'missing' })
    await expect(app.tips.saveSource(input('https://csv.invalid/other.csv?…'))).rejects.toThrow('URL completa')
    expect(await app.tips.saveSource(input(URL_1, saved.id))).toMatchObject({ url: URL_1, urlState: 'memory' })
  })

  it('without a system protection, given at start-up: read at every start, never written', async () => {
    e.backend = 'basic_text'
    await oldDatabase()
    const urls = `https://csv.invalid/other.csv?token=x-synthetic ${URL_1}`
    app = await start({ OPENBOT_SECRET_TIP_URLS: urls })
    await app.storage.close()
    app = await start({ OPENBOT_SECRET_TIP_URLS: urls })
    await app.tips.refreshSource('1')
    expect(fetched).toEqual([URL_1])
    expect(holding(TOKEN)).toEqual(['openbot.db.pre-026.bak'])
    await expect(app.tips.saveSource(input('https://csv.invalid/feed.csv?token=different', '1'))).rejects.toThrow('fornecida pelo ambiente')
    await app.storage.close()
    // Two for the same source: none is chosen.
    app = await start({ OPENBOT_SECRET_TIP_URLS: `${URL_1} https://csv.invalid/feed.csv?token=y-synthetic` })
    expect(await app.storage.getTipSource('1')).toMatchObject({ urlState: 'missing' })
  })

  it('older data restored and then the current ones again: the address in use is not lost', async () => {
    await oldDatabase()
    app = await start()
    const copy = (kind: string): string => app!.storage.getBackupStatus().backups.find((item) => item.kind === kind)!.name
    const again = async (name: string): Promise<void> => {
      await app!.storage.requestRestore(name)
      await app!.storage.close()
      app = await start()
    }
    const other = 'https://other.invalid/b.csv?token=other-synthetic'
    await app.tips.saveSource(input('https://csv.invalid/feed.csv?token=second-synthetic', '1'))
    await app.tips.saveSource(input(other, '2'))
    await again(copy('migration'))
    // Same address without the key: the newer key stays. Another address: both are kept.
    expect((await app.storage.getTipSource('1'))?.url).toBe('https://csv.invalid/feed.csv?token=second-synthetic')
    expect((await app.storage.getTipSource('2'))?.url).toBe('https://csv.invalid/plain2.csv')
    // An automatic reading writes the source again, without changing its address.
    for (const id of ['1', '2']) await app.tips.refreshSource(id)
    await again(copy('pre-restore'))
    expect((await app.storage.getTipSource('1'))?.url).toBe('https://csv.invalid/feed.csv?token=second-synthetic')
    expect((await app.storage.getTipSource('2'))?.url).toBe(other)
  })

  it('database restored from a copy with another address: the key of one feed is never sent to another', async () => {
    app = await start()
    const { id } = await app.tips.saveSource(input(URL_1))
    const { name } = await app.storage.createBackup('manual')
    await app.tips.saveSource(input('https://other.invalid/feed.csv?token=second-synthetic', id))
    await app.storage.requestRestore(name)
    await app.storage.close()
    app = await start()
    expect(await app.storage.getTipSource(id)).toMatchObject({ url: SHOWN_1, urlState: 'missing' })
    // Changing something else does not forget the other address: the data from before the restore still need it.
    await app.tips.saveSource({ ...input(SHOWN_1, id), enabled: false })
    await app.storage.requestRestore(app.storage.getBackupStatus().backups.find((item) => item.kind === 'pre-restore')!.name)
    await app.storage.close()
    app = await start()
    expect((await app.storage.getTipSource(id))?.url).toBe('https://other.invalid/feed.csv?token=second-synthetic')
  })

  it('without a system protection, an address no longer used is forgotten in memory too', async () => {
    e.backend = 'basic_text'
    app = await start()
    const { TipUrlVault } = await import('../../src/tips/TipUrlVault')
    const vault = new TipUrlVault()
    vault.initialize(dir)
    vault.save('1', SHOWN_1, URL_1)
    vault.save('2', SHOWN_1, URL_1)
    vault.keepOnly('1', SHOWN_1)
    expect(vault.read('1', SHOWN_1)).toBe(URL_1)
    vault.keepOnly('1', null)
    expect([vault.read('1', SHOWN_1), vault.read('2', SHOWN_1)]).toEqual([null, URL_1])
  })
})
