import { describe, expect, it, vi } from 'vitest'
import type { BetRecord, Game } from '@bolt-types/index'

vi.mock('@api/activeProvider', () => ({ getActiveBookmaker: () => 'betfair' }))
vi.mock('@logging/index', () => ({ logger: { info: vi.fn(), warning: vi.fn(), debug: vi.fn(), error: vi.fn() } }))
vi.mock('@browser/index', () => ({ betfairBrowser: { isConnected: () => false } }))
vi.mock('@betfair/BetfairApiExecutor', () => ({ betfairApiExecutor: {} }))
vi.mock('@magicmarkets/index', () => ({ magicApi: {}, magicMarketsProvider: {} }))
vi.mock('@betdex/index', () => ({ betdexProvider: {} }))
vi.mock('@fourcasters/index', () => ({ fourcastersProviders: {}, FOURCASTERS_BRANDS: [] }))
vi.mock('../../src/betional/BetionalProvider', () => ({ betionalProvider: {} }))
vi.mock('../../src/betional/BetionalSession', () => ({ betionalSession: {} }))
vi.mock('../../src/betional/betionalOrders', () => ({ betStatusFromBetional: vi.fn() }))
vi.mock('../../src/ex96/Ex96Provider', () => ({ ex96Provider: {} }))
vi.mock('../../src/ex96/Ex96Session', () => ({ ex96Session: {} }))
vi.mock('../../src/ex96/ex96Parser', () => ({ mapOfferState: vi.fn() }))

import { SettlementService } from '../../src/execution/SettlementService'

const bet: BetRecord = {
  id: 'sim-settlement-1', strategyId: 'strategy-1', strategyName: 'SIM test',
  eventId: 'event-1', eventName: 'Home x Away', marketId: 'market-1', marketName: 'Match Odds',
  selectionId: 'home', selectionName: 'Home', side: 'BACK', odds: 2, stake: 10,
  status: 'ACCEPTED', mode: 'SIMULATION', placedAt: '2026-12-15T10:00:00.000Z'
}
const game: Game = {
  id: 'event-1', homeTeam: 'Home', awayTeam: 'Away', homeScore: 1, awayScore: 0,
  status: 'FINISHED', minute: 90
}

describe('SettlementService SIM commission integration', () => {
  it('deducts the configured commission from score-derived gross profit', async () => {
    const storage = { getSettings: vi.fn().mockResolvedValue({ commissionRatesByBookmaker: { betfair: 0.05 } }) }
    const service = new SettlementService()
    const result = await (service as any).resolveProfit(bet, game, storage, 'betfair')
    expect(result).toEqual({ profit: 9.5 })
    expect(storage.getSettings).toHaveBeenCalledOnce()
  })

  it('keeps settlement pending when the SIM commission rate is unknown', async () => {
    const storage = { getSettings: vi.fn().mockResolvedValue({ commissionRatesByBookmaker: {} }) }
    const service = new SettlementService()
    const result = await (service as any).resolveProfit(bet, game, storage, 'betfair')
    expect(result).toBeNull()
    expect(storage.getSettings).toHaveBeenCalledOnce()
  })

  it('never score-settles a PENDING SIM order after a placement crash', async () => {
    const pendingBet = { ...bet, status: 'PENDING' as const }
    const storage = {
      getUnsettedBets: vi.fn().mockResolvedValue([pendingBet]),
      applySettlement: vi.fn(),
      getSettings: vi.fn().mockResolvedValue({ commissionRatesByBookmaker: { betfair: 0 } })
    }
    const service = new SettlementService()
    const settled = await service.settleOpenBets(storage as any, [game])
    expect(settled).toBe(0)
    expect(storage.applySettlement).not.toHaveBeenCalled()
    expect(storage.getSettings).not.toHaveBeenCalled()
  })

  it('does not apply SIM configuration to REAL provider-reported settlement', async () => {
    const realBet = { ...bet, mode: 'REAL' as const }
    const storage = { getSettings: vi.fn() }
    const service = new SettlementService()
    const result = await (service as any).resolveProfit(realBet, game, storage, 'betfair')
    expect(result).toEqual({ profit: 10 })
    expect(storage.getSettings).not.toHaveBeenCalled()
  })
})
