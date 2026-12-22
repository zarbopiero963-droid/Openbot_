import { mkdtempSync, readFileSync, readdirSync, rmSync } from 'fs'
import { tmpdir } from 'os'
import { join } from 'path'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import type { BetRecord, TipSource } from '@bolt-types/index'
import { registerSecret } from '../../src/secrets/redact'
import { StorageManager } from '../../src/storage'

// RC-B06: a provider that repeats the credential it received must not leave it in the files of OpenBot.
const S = 'database-synthetic-secret'
const REPLY = `HTTP 400: Bad Request - received headers: Authorization: ${S}`
const bet = (id: string, statusMessage?: string): BetRecord => ({
  id, clientReference: `ref-${id}`, strategyId: 's', strategyName: 'S', eventId: 'e', eventName: 'A v B', marketId: 'm', marketName: 'ML',
  selectionId: 'x', selectionName: 'A', side: 'BACK', odds: 2, stake: 5, status: 'PENDING', mode: 'SIMULATION', placedAt: '2026-12-15T10:00:00.000Z', statusMessage
})
let dir: string
let storage: StorageManager

beforeEach(async () => {
  for (const name of ['log', 'warn', 'error'] as const) vi.spyOn(console, name).mockImplementation(() => {})
  dir = mkdtempSync(join(tmpdir(), 'b06-db-'))
  storage = new StorageManager()
  storage.setBookmaker('fourcasters')
  expect((await storage.initialize(dir)).initialized).toBe(true)
})
afterEach(async () => {
  await storage.close()
  rmSync(dir, { recursive: true, force: true })
  vi.restoreAllMocks()
})

it('bets, tip sources and kill switch are written without the credential', async () => {
  registerSecret(S)
  await storage.saveBet(bet('saved', REPLY), 'k1')
  for (const [index, status] of (['UNKNOWN', 'REJECTED', 'CANCELLED'] as const).entries()) {
    await storage.saveBet(bet(`b${index}`), `k-${index}`)
    await storage.updateBetStatus(`b${index}`, status, undefined, undefined, undefined, REPLY)
  }
  await storage.saveTipSource({ id: 't', label: 't', url: 'https://tips.invalid/a.csv', enabled: true, pollIntervalSeconds: 60, lastTipCount: 0, lastError: REPLY, createdAt: '2026-12-15T10:00:00.000Z', updatedAt: '2026-12-15T10:00:00.000Z' } as TipSource)
  await storage.activateKillSwitch('MANUAL', REPLY)
  const messages = (await storage.getBets()).map((item) => item.statusMessage)
  expect(messages).toHaveLength(4)
  for (const message of messages) expect(message).toMatch(/^HTTP 400: Bad Request - received headers: Authorization.*MASKED/)
  await storage.updateBetStatus('b0', 'ACCEPTED')
  expect((await storage.getBets()).find((item) => item.id === 'b0')?.statusMessage).toBeUndefined()
  await storage.close()
  const files = readdirSync(dir, { recursive: true, withFileTypes: true }).filter((entry) => entry.isFile())
  const names = files.map((entry) => entry.name)
  expect(names).toContain('openbot.db')
  expect(names.filter((name) => name.includes('kill-switch')), names.join()).toHaveLength(1)
  for (const entry of files) expect(readFileSync(join(entry.parentPath, entry.name)).includes(S), entry.name).toBe(false)
  expect(readFileSync(join(dir, 'openbot.db')).includes('received headers')).toBe(true)
})
