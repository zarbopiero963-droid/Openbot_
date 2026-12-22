import { createHash } from 'crypto'
import { chmodSync, mkdtempSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from 'fs'
import { tmpdir } from 'os'
import { join } from 'path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

// The five real stores on a simulated Electron storage; the marker is the one of the real one on Linux:
// v11 = key in the system keyring, v10 = fixed public password (basic_text).
const e = vi.hoisted(() => ({ backend: 'gnome_libsecret', available: true, marker: 'v11', decrypts: 0, encrypts: 0 }))
vi.mock('electron', () => ({
  safeStorage: {
    isEncryptionAvailable: () => e.available,
    getSelectedStorageBackend: () => e.backend,
    encryptString: (text: string) => { e.encrypts++; return Buffer.from(e.marker + Buffer.from(text).toString('hex')) },
    decryptString: (data: Buffer) => { e.decrypts++; return Buffer.from(data.toString().slice(3), 'hex').toString() }
  }
}))
const log = vi.hoisted(() => ({ lines: [] as string[] }))
vi.mock('@logging/index', () => {
  const add = (line: string) => { log.lines.push(line) }
  return { logger: { info: add, warning: add, error: add, debug: add } }
})

const S = 'store-synthetic-secret-1'
const NEW = 'store-synthetic-secret-2'
const realPlatform = process.platform
const setPlatform = (value: string) => Object.defineProperty(process, 'platform', { value, configurable: true })
let dir: string

/** Fresh modules = the application restarted. */
async function start(env: Record<string, string> = {}) {
  vi.resetModules()
  const { redact, registerSecret, runtimeSecrets } = await import('../../src/secrets')
  runtimeSecrets.load(env)
  const { SecureTokenStore } = await import('../../src/auth/SecureTokenStore')
  const { MagicApiKeyStore } = await import('../../src/magicmarkets/MagicApiKeyStore')
  const { BetdexCredentialStore } = await import('../../src/betdex/BetdexCredentialStore')
  const { FourcastersCredentialStore } = await import('../../src/fourcasters/FourcastersCredentialStore')
  const { TelegramCredentialStore } = await import('../../src/telegram/TelegramCredentialStore')
  const futodds = new SecureTokenStore(), magic = new MagicApiKeyStore(), betdex = new BetdexCredentialStore()
  const fourcasters = new FourcastersCredentialStore('fourcasters'), golazo = new FourcastersCredentialStore('golazo'), telegram = new TelegramCredentialStore()
  for (const store of [futodds, magic, betdex, fourcasters, golazo, telegram]) store.initialize(dir)
  const wallet = 'APPID12345-User-1'
  const all = {
    futodds: { file: 'futodds_token.enc', save: (v: string) => futodds.store(v), read: () => futodds.retrieve(), has: () => futodds.hasStoredToken(), status: () => futodds.status(), clear: () => futodds.clear(), undo: null },
    magic: { file: 'magic_api_key.enc', save: (v: string) => magic.store(v), read: () => magic.retrieve(), has: () => magic.hasStoredKey(), status: () => magic.status(), clear: () => magic.clear(), undo: () => magic.undoStore() },
    betdex: { file: 'betdex_credentials.enc', save: (v: string) => betdex.store({ walletId: wallet, apiKey: v }), read: () => betdex.retrieve()?.apiKey ?? null, has: () => betdex.hasStoredCredentials(), status: () => betdex.status(), clear: () => betdex.clear(), undo: () => betdex.undoStore() },
    fourcasters: { file: 'fourcasters_credentials.enc', save: (v: string) => fourcasters.store({ apiKey: v }), read: () => fourcasters.retrieve()?.apiKey ?? null, has: () => fourcasters.hasStoredCredentials(), status: () => fourcasters.status(), clear: () => fourcasters.clear(), undo: () => fourcasters.undoStore() },
    golazo: { file: 'golazo_credentials.enc', save: (v: string) => golazo.store({ apiKey: v }), read: () => golazo.retrieve()?.apiKey ?? null, has: () => golazo.hasStoredCredentials(), status: () => golazo.status(), clear: () => golazo.clear(), undo: () => golazo.undoStore() },
    telegram: { file: 'telegram_bot_token.enc', save: (v: string) => telegram.store(v), read: () => telegram.retrieve(), has: () => telegram.hasStoredToken(), status: () => telegram.status(), clear: () => telegram.clear(), undo: null }
  }
  return { ...all, futoddsStore: futodds, redact, registerSecret }
}
const NAMES = ['futodds', 'magic', 'betdex', 'fourcasters', 'golazo', 'telegram'] as const
const RUNTIME: Record<(typeof NAMES)[number], Record<string, string>> = {
  futodds: { OPENBOT_SECRET_FUTODDS_TOKEN: S },
  magic: { OPENBOT_SECRET_MAGIC_API_KEY: S },
  betdex: { OPENBOT_SECRET_BETDEX_WALLET_ID: 'APPID12345-User-1', OPENBOT_SECRET_BETDEX_API_KEY: S },
  fourcasters: { OPENBOT_SECRET_FOURCASTERS_API_KEY: S },
  golazo: { OPENBOT_SECRET_GOLAZO_API_KEY: S },
  telegram: { OPENBOT_SECRET_TELEGRAM_BOT_TOKEN: S }
}
const hash = (name: string) => createHash('sha256').update(readFileSync(join(dir, name))).digest('hex')

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'b06-store-'))
  setPlatform('linux')
  Object.assign(e, { backend: 'gnome_libsecret', available: true, marker: 'v11', decrypts: 0, encrypts: 0 })
  log.lines.length = 0
})
afterEach(() => {
  setPlatform(realPlatform)
  rmSync(dir, { recursive: true, force: true })
})

describe.each(NAMES)('%s', (name) => {
  it('protected storage: encrypted file 0600, still there after a restart', async () => {
    const app = await start()
    const store = app[name]
    expect(store.save(S)).toEqual({ ok: true, persisted: true })
    expect(app.redact(`x ${S} y`)).toBe('x ***MASKED*** y')
    expect(readdirSync(dir)).toEqual([store.file])
    expect(readFileSync(join(dir, store.file), 'utf8')).not.toContain(S)
    if (realPlatform !== 'win32') expect(statSync(join(dir, store.file)).mode & 0o777).toBe(0o600)
    const restarted = await start()
    const again = restarted[name]
    expect(again.has()).toBe(true)
    expect(again.read()).toBe(S)
    expect(restarted.redact(`x ${S} y`)).toBe('x ***MASKED*** y')
    expect(again.status()).toMatchObject({ state: 'stored', backend: 'gnome_libsecret' })
    again.clear()
    expect(again.has()).toBe(false)
    expect(readdirSync(dir)).toEqual([])
  })

  it.each([
    ['basic_text', true], ['basic_text', false], ['unknown', true], ['a_future_backend', true], ['gnome_libsecret', false]
  ])('T-B06-05: %s (encryption available: %s) → refused, no file, only in memory until the app closes', async (backend, available) => {
    Object.assign(e, { backend, available, marker: 'v10' })
    const store = (await start())[name]
    expect(store.save(S)).toMatchObject({ ok: true, persisted: false, notice: expect.stringContaining('CREDENCIAIS.md') })
    expect(e.encrypts).toBe(0)
    expect(readdirSync(dir)).toEqual([])
    expect(store.read()).toBe(S)
    expect(store.status().state).toBe('memory')
    store.clear()
    expect(store.has()).toBe(false)
    expect((await start())[name].has()).toBe(false)
    expect(log.lines.join()).not.toContain(S)
  })

  it('T-B06-05: the system says protected but returns weak data → refused', async () => {
    e.marker = 'v10'
    const store = (await start())[name]
    expect(store.save(S)).toMatchObject({ ok: true, persisted: false })
    expect(readdirSync(dir)).toEqual([])
    expect(store.status().state).toBe('memory')
  })

  it.each([
    ['unprotected backend', { backend: 'basic_text' }, 'v11'],
    ['keyring not available', { available: false }, 'v11'],
    ['written without protection by a previous run', {}, 'v10']
  ])('T-B06-07: existing file, %s → blocked, untouched, never decrypted', async (_case, state, marker) => {
    e.marker = marker
    const file = join(dir, (await start())[name].file)
    writeFileSync(file, `${marker}${Buffer.from(S).toString('hex')}`)
    chmodSync(file, 0o644)
    const before = hash((await start())[name].file)
    Object.assign(e, state)
    const store = (await start())[name]
    expect(store.has()).toBe(false)
    expect(store.read()).toBeNull()
    expect(store.status()).toMatchObject({ state: 'blocked', help: expect.stringContaining('CREDENCIAIS.md') })
    if (realPlatform !== 'win32') expect(store.status().fileMode).toBe('0644')
    expect(e.decrypts).toBe(0)
    expect(hash(store.file)).toBe(before)
    // A new one typed by the user in this session works and still leaves the file alone.
    e.backend = 'basic_text'
    store.save(NEW)
    expect(store.read()).toBe(NEW)
    expect(hash(store.file)).toBe(before)
  })

  it('T-B06-06: supplied at start-up on a headless machine: usable, also after a restart, never on disk', async () => {
    Object.assign(e, { backend: 'basic_text', available: false })
    for (let run = 0; run < 2; run++) {
      const store = (await start({ ...RUNTIME[name] }))[name]
      expect(store.has()).toBe(true)
      expect(store.read()).toBe(S)
      expect(store.status().state).toBe('runtime')
      expect(store.save(NEW)).toMatchObject({ ok: false, error: expect.stringContaining('ambiente') })
      expect(store.read()).toBe(S)
    }
    expect(readdirSync(dir)).toEqual([])
    const store = (await start({ ...RUNTIME[name] }))[name]
    store.clear()
    expect(store.has()).toBe(false)
    expect((await start())[name].has()).toBe(false)
  })

  it('the keyring comes back while the app is open: the stored value replaces the one in memory', async () => {
    e.backend = 'basic_text'
    const store = (await start())[name]
    store.save(S)
    e.backend = 'gnome_libsecret'
    expect(store.save(NEW)).toMatchObject({ persisted: true })
    expect(store.read()).toBe(NEW)
    expect(store.status().state).toBe('stored')
  })

  it('a credential refused by its service gives way to the previous one', async () => {
    const store = (await start())[name]
    if (!store.undo) return
    store.save(S)
    store.save(NEW)
    expect(store.read()).toBe(NEW)
    store.undo()
    expect(store.read()).toBe(S)
    store.save(NEW)
    store.clear()
    store.undo()
    expect(store.has()).toBe(false)
    store.save(NEW)
    store.undo()
    expect(store.has()).toBe(false)
    expect(readdirSync(dir)).toEqual([])
    Object.assign(e, { backend: 'basic_text' })
    store.save(NEW)
    store.undo()
    expect(store.has()).toBe(false)
  })
})

describe('other systems and cases', () => {
  it.each(['win32', 'darwin'])('%s: system protection, where the v10 marker is normal', async (platform) => {
    setPlatform(platform)
    Object.assign(e, { backend: 'must-not-be-asked', marker: 'v10' })
    const { magic } = await start()
    expect(magic.save(S)).toMatchObject({ persisted: true })
    expect((await start()).magic.read()).toBe(S)
    e.available = false
    expect((await start()).magic.status().state).toBe('blocked')
  })

  it('an unsupported system is not protected', async () => {
    setPlatform('freebsd')
    expect((await start()).magic.save(S)).toMatchObject({ persisted: false })
    expect(readdirSync(dir)).toEqual([])
  })

  it('a credential in memory or supplied at start-up is masked again at each use', async () => {
    e.backend = 'basic_text'
    const app = await start({ ...RUNTIME.telegram })
    app.magic.save(S)
    for (const store of [app.magic, app.telegram]) {
      for (let i = 0; i < 400; i++) app.registerSecret(`other-value-${i}`)
      expect(app.redact(S)).toBe(S)
      store.read()
      expect(app.redact(S)).toBe('***MASKED***')
    }
  })

  it('Futodds: one file and one memory for each house, inventory of all', async () => {
    const { futoddsStore: store } = await start()
    store.store(S)
    store.setBookmaker('ex96')
    expect(store.hasStoredToken()).toBe(false)
    e.backend = 'basic_text'
    store.store(NEW)
    store.setBookmaker('golazo')
    expect(store.retrieve()).toBeNull()
    expect(readdirSync(dir)).toEqual(['futodds_token.enc'])
    expect(store.allStatuses().map((item) => item.state)).toEqual(['blocked', 'none', 'none', 'none', 'none', 'none', 'memory'])
    expect(() => store.setBookmaker('../x' as 'betfair')).toThrow('Casa desconhecida')
  })

  it('BetDEX at start-up: one part only is not a credential', async () => {
    const { betdex } = await start({ OPENBOT_SECRET_BETDEX_API_KEY: S })
    expect(betdex.has()).toBe(false)
    expect(betdex.read()).toBeNull()
  })

  it('a file that cannot be decrypted is reported without its content', async () => {
    writeFileSync(join(dir, 'betdex_credentials.enc'), `v11${Buffer.from(`{"apiKey":"${S}`).toString('hex')}`)
    expect((await start()).betdex.read()).toBeNull()
    expect(log.lines.join()).toContain('BetDEX')
    expect(log.lines.join()).not.toContain(S)
  })
})
