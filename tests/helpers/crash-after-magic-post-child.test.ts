import { test, vi } from 'vitest'
import { writeFileSync } from 'fs'
import { join } from 'path'
import type { Signal } from '@bolt-types/index'

// RC-R01 T-R01-03 child process (run only by tests/magicmarkets/magicCrashRestart.test.ts): real
// ExecutionEngine, StorageManager and MagicMarketsProvider in REAL mode; the Magic HTTP client is mocked.
// The process is killed abruptly (SIGKILL) right after the order POST is handed to the transport,
// before any response or local status update. Evidence level 1. LIVE OFF, no network.

const dataDirectory = process.env.OPENBOT_MAGIC_CRASH_DIR

vi.mock('../../src/magicmarkets/MagicApi', async (importActual) => {
  const actual = await importActual<typeof import('../../src/magicmarkets/MagicApi')>()
  return {
    ...actual,
    magicApi: {
      createBetslip: async () => ({ ok: true, betslip: { betslip_id: 'bs1' } }),
      waitForQuote: async () => ({ betslip_id: 'bs1', price_list: [{ effective: { price: 2.1, min: '1', max: '100' } }] }),
      createOrder: async (input: { requestUuid: string }) => {
        // Synchronous marker first: it survives the abrupt kill that follows.
        writeFileSync(join(process.env.OPENBOT_MAGIC_CRASH_DIR as string, 'posted.txt'), input.requestUuid)
        process.kill(process.pid, 'SIGKILL')
        await new Promise(() => undefined)
      },
      getTrackedOrder: async () => ({ kind: 'not-found' }),
      getOrder: async () => undefined,
      request: async () => { throw new Error('unexpected request') }
    }
  }
})
vi.mock('../../src/magicmarkets/MagicApiKeyStore', () => ({ magicApiKeyStore: {} }))
vi.mock('@api/activeProvider', () => ({ getActiveBookmaker: () => 'magicmarkets' }))
vi.mock('@telegram/index', () => ({ telegramNotifier: { notifyBetPlaced: vi.fn() } }))
vi.mock('@auth/index', () => ({ authManager: {} }))
vi.mock('@futodds/index', () => ({ futoddsClient: {} }))
vi.mock('@logging/index', () => ({
  logger: { info: vi.fn(), warning: vi.fn(), debug: vi.fn(), error: vi.fn() },
  formatEventLogPrefix: () => ''
}))

test.skipIf(!dataDirectory)('RC-R01 child: place a REAL Magic order and crash right after the POST', async () => {
  const { StorageManager } = await import('@storage/index')
  const { ExecutionEngine } = await import('../../src/execution/ExecutionEngine')
  const { MagicMarketsProvider } = await import('../../src/magicmarkets/MagicMarketsProvider')
  const storage = new StorageManager()
  storage.setBookmaker('magicmarkets')
  const status = await storage.initialize(dataDirectory as string)
  if (!status.initialized) throw new Error(status.error ?? 'Storage initialization failed')
  await storage.setLiveEnabled(true)
  const signal = JSON.parse(process.env.OPENBOT_MAGIC_CRASH_SIGNAL as string) as Signal
  const provider = new MagicMarketsProvider({ sleep: async () => undefined })
  ;(provider as unknown as { connected: boolean }).connected = true
  const engine = new ExecutionEngine()
  engine.setMode('REAL')
  await engine.execute(signal, provider, storage, 'Home v Away', 'Resultado')
  throw new Error('The child was expected to be killed during the POST')
})
