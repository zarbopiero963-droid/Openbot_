import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from 'fs'
import { tmpdir } from 'os'
import { join } from 'path'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'

const busy = vi.hoisted(() => ({ name: '' }))
vi.mock('../../src/storage/renameWithRetry', async (original) => {
  const real = await original<typeof import('../../src/storage/renameWithRetry')>()
  return { renameWithRetry: (from: string, to: string) => {
    if (busy.name && from.endsWith(busy.name)) throw Object.assign(new Error('EBUSY'), { code: 'EBUSY' })
    real.renameWithRetry(from, to)
  } }
})
import { FileLog, MAX_LOG_BYTES, MAX_LOG_FILES } from '../../src/logging/FileLog'
import { Logger } from '../../src/logging'
import { registerSecret } from '../../src/secrets/redact'

let dir: string
let logs: string
const files = (): string[] => readdirSync(logs).sort()
const text = (name = 'openbot.log'): string => readFileSync(join(logs, name), 'utf8')

beforeEach(() => {
  for (const name of ['log', 'warn', 'error'] as const) vi.spyOn(console, name).mockImplementation(() => {})
  dir = mkdtempSync(join(tmpdir(), 'c04-log-'))
  logs = join(dir, 'logs')
})
afterEach(() => {
  rmSync(dir, { recursive: true, force: true })
  vi.restoreAllMocks()
})

it('T-C04-02 — 100 MB written without a pause: at most 5 files, 10 MB each, 50 MB in all, the newest lines kept', () => {
  const file = new FileLog(logs)
  const LINES = 12_500
  let highest = 0
  for (let n = 0; n < LINES; n++) {
    file.write(`${String(n).padStart(6, '0')} ${'x'.repeat(7_992)}`)
    if (n % 500 === 0) highest = Math.max(highest, files().length)
  }
  expect(LINES * 8_000).toBe(100_000_000)
  expect([MAX_LOG_FILES, MAX_LOG_BYTES]).toEqual([5, 10_000_000])
  expect(highest).toBeLessThanOrEqual(5)
  expect(files()).toEqual(['openbot.1.log', 'openbot.2.log', 'openbot.3.log', 'openbot.4.log', 'openbot.log'])
  const sizes = files().map((name) => statSync(join(logs, name)).size)
  expect(Math.max(...sizes)).toBeLessThanOrEqual(10_000_000)
  expect(sizes.reduce((a, b) => a + b)).toBeLessThanOrEqual(50_000_000)
  // In order and without a gap, from the oldest file to the current one.
  const kept = ['openbot.4.log', 'openbot.3.log', 'openbot.2.log', 'openbot.1.log', 'openbot.log'].flatMap((name) => text(name).trimEnd().split('\n').map((line) => Number(line.slice(0, 6))))
  expect(kept.at(-1)).toBe(LINES - 1)
  expect(kept.every((n, index) => index === 0 || n === kept[index - 1] + 1)).toBe(true)
}, 120_000)

it.each(['openbot.log', 'openbot.2.log'])('%s in use by another program for some minutes: only the oldest file is deleted, then the log goes on', async (name) => {
  // The setup file has already loaded the real module.
  vi.resetModules()
  const { FileLog } = await import('../../src/logging/FileLog')
  mkdirSync(logs)
  for (const index of [1, 2, 3, 4]) writeFileSync(join(logs, `openbot.${index}.log`), `old ${index}`)
  writeFileSync(join(logs, 'openbot.log'), 'z'.repeat(MAX_LOG_BYTES))
  let now = 0
  const file = new FileLog(logs, () => now)
  busy.name = name
  for (let minute = 0; minute < 5; minute++) { file.write('waiting'); now += 60_000 }
  busy.name = ''
  file.write('next')
  expect(files()).toEqual(['openbot.1.log', 'openbot.2.log', 'openbot.3.log', 'openbot.4.log', 'openbot.log'])
  expect(['openbot.log', 'openbot.2.log', 'openbot.3.log', 'openbot.4.log'].map((file) => text(file))).toEqual(['next\n', 'old 1', 'old 2', 'old 3'])
  expect(statSync(join(logs, 'openbot.1.log')).size).toBe(MAX_LOG_BYTES)
})

it('after a restart the same file goes on, and its size still counts', () => {
  mkdirSync(logs)
  writeFileSync(join(logs, 'openbot.log'), `${'y'.repeat(MAX_LOG_BYTES - 11)}\n`)
  const file = new FileLog(logs)
  file.write('123456789')
  expect(files()).toEqual(['openbot.log'])
  expect(statSync(join(logs, 'openbot.log')).size).toBe(MAX_LOG_BYTES)
  file.write('next')
  expect(files()).toEqual(['openbot.1.log', 'openbot.log'])
  expect(text()).toBe('next\n')
})

it('T-C04-03 — no secret in the file, neither in the message nor in the context, also from before the file was open', () => {
  const S = 'file-log-synthetic-secret'
  registerSecret(S)
  const log = new Logger()
  log.info(`before ${S}`, 'Start')
  log.writeTo(logs)
  log.error(`Authorization: Bearer abc.def.ghi and ${S}`, `ctx ${S}`)
  log.warning('https://user:pw-synthetic@host/a?token=tok-synthetic', 'Tips')
  log.debug('below the level')
  const written = text()
  for (const secret of [S, 'abc.def.ghi', 'pw-synthetic', 'tok-synthetic', 'below the level']) expect(written).not.toContain(secret)
  expect(written.trimEnd().split('\n')).toHaveLength(3)
  expect(written).toMatch(/^\d{4}-.*Z INFO \[Start\] before \*\*\*MASKED\*\*\*\n/)
  expect(log.getDirectory()).toBe(logs)
  if (process.platform !== 'win32') {
    expect(statSync(join(logs, 'openbot.log')).mode & 0o777).toBe(0o600)
    expect(statSync(logs).mode & 0o777).toBe(0o700)
  }
})

it('one line for each entry: a message cannot imitate another one, and a very long one is cut', () => {
  const log = new Logger()
  log.writeTo(logs)
  log.info('first\r\n2026-01-01T00:00:00.000Z ERROR [Main] imitation \\n')
  log.info('z'.repeat(200_000))
  const lines = text().trimEnd().split('\n')
  expect(lines).toHaveLength(2)
  expect(lines[0]).toContain('first\\r\\n2026-01-01T00:00:00.000Z ERROR [Main] imitation \\\\n')
  expect(lines[1].length).toBeLessThan(33_000)
})

it('a folder that cannot be written stops neither the caller nor the console; tried again after a minute', () => {
  writeFileSync(logs, 'a file in the place of the folder')
  let now = 0
  const file = new FileLog(logs, () => now)
  file.write('lost')
  file.write('lost too')
  expect(vi.mocked(console.error)).toHaveBeenCalledTimes(1)
  rmSync(logs)
  now = 59_999
  file.write('still waiting')
  expect(existsSync(logs)).toBe(false)
  now = 60_000
  file.write('back')
  expect(text()).toBe('back\n')
})
