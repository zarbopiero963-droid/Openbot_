import { chmodSync, mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from 'fs'
import { tmpdir } from 'os'
import { join } from 'path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const log = vi.hoisted(() => ({ lines: [] as string[] }))
vi.mock('@logging/index', () => {
  const add = (line: string) => { log.lines.push(line) }
  return { logger: { info: add, warning: add, error: add, debug: add } }
})
import { redact } from '../../src/secrets/redact'
import { RuntimeSecrets } from '../../src/secrets/runtimeSecrets'

const S = 'runtime-synthetic-1'
const posix = process.platform !== 'win32'
let dir: string
let file: string
const load = (env: Record<string, string>) => {
  const secrets = new RuntimeSecrets()
  secrets.load(env)
  return secrets
}
const write = (text: string, mode = 0o600) => {
  writeFileSync(file, text)
  chmodSync(file, mode)
}

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'b06-rt-'))
  file = join(dir, 'secrets.env')
  log.lines.length = 0
})
afterEach(() => {
  vi.unstubAllGlobals()
  rmSync(dir, { recursive: true, force: true })
})

describe('T-B06-06 — credentials supplied at start-up', () => {
  it('environment: read, removed from what other programs inherit, never logged', () => {
    const env: Record<string, string> = { OPENBOT_SECRET_FUTODDS_TOKEN: ` ${S} `, OPENBOT_SECRET_MAGIC_API_KEY: '  ', PATH: '/bin' }
    const secrets = load(env)
    expect(secrets.get('FUTODDS_TOKEN')).toBe(S)
    expect(secrets.get('MAGIC_API_KEY')).toBeNull()
    expect(env).toEqual({ PATH: '/bin' })
    expect(log.lines.join()).toContain('FUTODDS_TOKEN')
    expect(log.lines.join()).not.toContain(S)
    expect(redact(`x ${S}`)).toBe('x ***MASKED***')
  })

  it.runIf(posix)('file 0600: names with or without prefix, comments, quotes; the environment wins', () => {
    write(`\uFEFF# comment\r\n\nFUTODDS_TOKEN=from-file\nOPENBOT_SECRET_MAGIC_API_KEY = "${S}=x"\nTELEGRAM_BOT_TOKEN='tg'\n`)
    const secrets = load({ OPENBOT_SECRETS_FILE: file, OPENBOT_SECRET_FUTODDS_TOKEN: 'from-env' })
    expect(secrets.get('FUTODDS_TOKEN')).toBe('from-env')
    expect(secrets.get('MAGIC_API_KEY')).toBe(`${S}=x`)
    expect(secrets.get('TELEGRAM_BOT_TOKEN')).toBe('tg')
  })

  it.runIf(posix)('a line that is not understood is reported by number, without its text', () => {
    write(`${S}\nUNKNOWN=${S}\nFUTODDS_TOKEN=ok-value\n`)
    expect(load({ OPENBOT_SECRETS_FILE: file }).get('FUTODDS_TOKEN')).toBe('ok-value')
    expect(log.lines.filter((line) => line.includes('ignorada'))).toHaveLength(2)
    expect(log.lines.join()).not.toMatch(/runtime-synthetic|UNKNOWN/)
  })

  it('BetDEX: only one of the two parts is reported', () => {
    load({ OPENBOT_SECRET_BETDEX_API_KEY: S })
    expect(log.lines.join()).toContain('BETDEX_WALLET_ID e BETDEX_API_KEY juntos')
  })
})

describe('T-B06-08 — secrets file refused', () => {
  it.runIf(posix).each([0o640, 0o604, 0o644, 0o620, 0o610, 0o666])('permissions %o', (mode) => {
    write(`FUTODDS_TOKEN=${S}`, mode)
    expect(load({ OPENBOT_SECRETS_FILE: file }).get('FUTODDS_TOKEN')).toBeNull()
    expect(log.lines.join()).toContain('recusado')
    expect(log.lines.join()).not.toContain(S)
  })

  it.runIf(posix)('0400 (service manager) is accepted', () => {
    write(`FUTODDS_TOKEN=${S}`, 0o400)
    expect(load({ OPENBOT_SECRETS_FILE: file }).get('FUTODDS_TOKEN')).toBe(S)
  })

  it.runIf(posix)('link, directory, missing file, another owner, too large', () => {
    write(`FUTODDS_TOKEN=${S}`)
    const link = join(dir, 'link')
    symlinkSync(file, link)
    const folder = join(dir, 'folder')
    mkdirSync(folder, { mode: 0o700 })
    for (const path of [link, folder, join(dir, 'missing')]) {
      expect(load({ OPENBOT_SECRETS_FILE: path }).get('FUTODDS_TOKEN')).toBeNull()
    }
    expect(log.lines[1]).toContain('não é um arquivo comum')
    const uid = vi.spyOn(process, 'getuid').mockReturnValue(4_000_000)
    expect(load({ OPENBOT_SECRETS_FILE: file }).get('FUTODDS_TOKEN')).toBeNull()
    uid.mockRestore()
    expect(load({ OPENBOT_SECRETS_FILE: file }).get('FUTODDS_TOKEN')).toBe(S)
    write(`FUTODDS_TOKEN=${S}\n#${'x'.repeat(70_000)}`)
    expect(load({ OPENBOT_SECRETS_FILE: file }).get('FUTODDS_TOKEN')).toBeNull()
    expect(log.lines.filter((line) => line.includes('recusado'))).toHaveLength(5)
  })

  it('Windows: a file is refused, the environment works', () => {
    write(`MAGIC_API_KEY=${S}`)
    vi.stubGlobal('process', Object.create(process, { platform: { value: 'win32' } }))
    const secrets = load({ OPENBOT_SECRETS_FILE: file, OPENBOT_SECRET_FUTODDS_TOKEN: S })
    expect(secrets.get('MAGIC_API_KEY')).toBeNull()
    expect(secrets.get('FUTODDS_TOKEN')).toBe(S)
  })
})
