import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

// RC-B02, review #96 B-1: the REAL browser sessions of Betional and 96EX; only the page is simulated.
// The kill switch is turned on while the session navigates, after the provider's own check. Level 1.
vi.mock('@logging/index', () => ({
  logger: { info: vi.fn(), warning: vi.fn(), debug: vi.fn(), error: vi.fn() },
  formatEventLogPrefix: () => ''
}))
vi.mock('@auth/index', () => ({ authManager: {} }))
vi.mock('@futodds/index', () => ({ futoddsClient: { getKnownGames: () => [] } }))
vi.mock('electron', () => ({ app: { getPath: () => '/tmp' }, session: {}, safeStorage: {} }))

import type { PlaceBetRequest } from '@bolt-types/index'
import { killSwitch } from '../../src/execution/killSwitch'
import { realGate } from '../../src/execution/realGate'
import { BetionalProvider } from '../../src/betional/BetionalProvider'
import { betionalSession } from '../../src/betional/BetionalSession'
import { Ex96Provider } from '../../src/ex96/Ex96Provider'
import { ex96Session } from '../../src/ex96/Ex96Session'
import { schemaGuard } from '../../src/schema/SchemaGuard'

// RC-G04: a format that changed in one test must not stop the orders of the next.
beforeEach(() => schemaGuard.reset())

const sent: string[] = []
let url = ''
let home = ''
let onGoto: () => void = () => {}
let navigateAfterRead = false
let ex96Row: Record<string, unknown> = {}

/** Answers as the site would; `evaluate` is the hand-over of a request to the page. */
async function evaluate(_fn: unknown, ...args: unknown[]): Promise<unknown> {
  const betional = home.includes('betional')
  const [target, method] = (betional ? args : args.slice(1)) as [string, string]
  if (method === 'GET') {
    if (navigateAfterRead) url = 'about:blank' // the page is taken elsewhere between read and write
    return betional
      ? { ok: true, status: 200, data: [] }
      : { status: 200, text: JSON.stringify({ content: [ex96Row], last: true, totalElements: 1 }) }
  }
  sent.push(`${method} ${target}`)
  return betional ? { ok: true, status: 200, data: [] } : { status: 200, text: '{}' }
}
const page = {
  isClosed: () => false,
  url: () => url,
  goto: vi.fn(async () => { onGoto(); url = home }),
  frames: () => (url === home ? [{ url: () => 'https://ex.96ex.one/', evaluate }] : []),
  evaluate
}
const sleep = async () => {}
const order = (over: Partial<PlaceBetRequest>): PlaceBetRequest =>
  ({ marketId: '1.2', selectionId: '3', eventId: 'e', side: 'BACK', odds: 2, stake: 10, orderType: 'LIMIT', ...over }) as PlaceBetRequest
const BETIONAL = 'https://betional.com/', EX96 = 'https://96ex.one/game_play2/Exchange'
const paths: Array<[string, string, () => Promise<unknown>]> = [
  ['Betional place', BETIONAL, () => new BetionalProvider({ sleep }).placeBet(order({ marketId: 'ev1|mk1', selectionId: 'r1' }))],
  ['Betional cancel', BETIONAL, () => new BetionalProvider({ sleep }).cancelBet('o1')],
  ['96EX place', EX96, () => new Ex96Provider({ sleep }).placeBet(order({}))],
  ['96EX cancel', EX96, () => new Ex96Provider({ sleep }).cancelBet('of1')]
]

beforeEach(() => {
  vi.useFakeTimers()
  sent.length = 0
  onGoto = () => {}
  navigateAfterRead = true
  ex96Row = { offerId: 'of1', marketId: '1.2', selectionId: '3', side: 'BACK', price: 2, averagePrice: 0, offerState: 'PLACED', sizePlaced: 10, sizeMatched: 0, sizeRemaining: 10 }
  for (const session of [betionalSession, ex96Session]) {
    vi.spyOn(session as unknown as { ensurePage(): Promise<unknown> }, 'ensurePage').mockResolvedValue(page)
    vi.spyOn(session, 'isConnected').mockReturnValue(true)
  }
})
afterEach(() => {
  vi.restoreAllMocks()
  vi.useRealTimers()
})

async function run(start: string, action: () => Promise<unknown>): Promise<unknown> {
  home = start
  url = start
  if (start === BETIONAL) url = 'about:blank'
  const result = action()
  await vi.advanceTimersByTimeAsync(300_000)
  return result
}

describe('review #96 B-1 — activation while the session navigates', () => {
  it.each(paths)('%s: sent when OFF (counter-proof), nothing handed to the page when ON', async (name, start, action) => {
    await run(start, action)
    expect(sent.length).toBeGreaterThan(0)
    sent.length = 0
    // The page answers the first order with an empty object.
    schemaGuard.reset()
    // Only the navigation that precedes the write: the reads before it already passed the first check.
    let navigations = 0
    const expected = name === 'Betional place' ? 2 : 1
    onGoto = () => { if (++navigations === expected) killSwitch.activate('MANUAL', 'during navigation') }
    const result = await run(start, action)
    expect(killSwitch.isActive()).toBe(true)
    expect(sent).toEqual([])
    if (name.endsWith('place')) {
      expect(result).toMatchObject({ success: false, status: 'REJECTED', rejectionEvidence: { kind: 'NOT_SENT', reason: 'KILL_SWITCH' } })
    } else expect(result).toBe(false)
  })

  // RC-B03, review #97 B-1: inside a placement that started in REAL.
  it.each(paths)('%s: REAL left while the session navigates → a new order is not handed over, a cancel is', async (name, start, action) => {
    let navigations = 0
    const expected = name === 'Betional place' ? 2 : 1
    onGoto = () => { if (++navigations === expected) realGate.setMode('SIMULATION', false) }
    const result = await run(start, () => realGate.runPlacement(action))
    expect(realGate.getState().mode).toBe('SIMULATION')
    if (name.endsWith('place')) {
      expect(sent).toEqual([])
      expect(result).toMatchObject({ status: 'REJECTED', rejectionEvidence: { kind: 'NOT_SENT', reason: 'REAL_DISABLED' } })
    } else expect(sent).toHaveLength(1)
  })

  // RC-G04, review #114 B-5.
  it.each(paths)('%s: a format found changed while the session navigates → a new order is not handed over, a cancel is', async (name, start, action) => {
    let navigations = 0
    const expected = name === 'Betional place' ? 2 : 1
    onGoto = () => { if (++navigations === expected) name.startsWith('96EX') ? schemaGuard.observe('ex96', 'balance', {}) : schemaGuard.observe('betional', 'wallet', {}) }
    const result = await run(start, action)
    if (name.endsWith('place')) {
      expect(sent).toEqual([])
      expect(result).toMatchObject({ status: 'REJECTED', rejectionEvidence: { kind: 'NOT_SENT', reason: 'SCHEMA_CHANGED' } })
    } else expect(sent).toHaveLength(1)
  })

  it('Betional: reads and the logout of the operator still work while ON', async () => {
    home = url = BETIONAL
    navigateAfterRead = false
    killSwitch.activate('MANUAL', 'x')
    expect((await betionalSession.fetchJson('/api/orders')).ok).toBe(true)
    expect((await betionalSession.fetchJson('/api/auth/logout', { method: 'POST', body: {}, sessionOnly: true })).ok).toBe(true)
    expect(sent).toEqual(['POST /api/auth/logout'])
  })
})

describe('review #96 observation 2 — 96EX partial fill whose remainder cannot be cancelled', () => {
  it('records the matched stake as a position', async () => {
    home = url = EX96
    navigateAfterRead = false
    ex96Row = { ...ex96Row, sizeMatched: 2, sizeRemaining: 8, averagePrice: 2 }
    killSwitch.activate('MANUAL', 'x')
    const provider = new Ex96Provider({ sleep }) as unknown as Record<string, (...args: unknown[]) => Promise<unknown>>
    const result = provider.waitMatchOrCancel('of1', 0, order({}))
    await vi.advanceTimersByTimeAsync(300_000)
    expect(await result).toMatchObject({ status: 'ACCEPTED', matched: true, matchedStake: 2 })
    expect(sent).toEqual([])
  })
})
