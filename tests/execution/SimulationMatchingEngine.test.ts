import { describe, expect, it } from 'vitest'
import { matchSimulationLimitOrder, type SimulationBookSnapshot } from '../../src/execution/SimulationMatchingEngine'

const book = (overrides: Partial<SimulationBookSnapshot> = {}): SimulationBookSnapshot => ({
  marketId: 'market-1', eventId: 'event-1', selectionId: 'selection-1',
  status: 'OPEN', capturedAt: '2026-12-15T20:00:00.000Z',
  backOffers: [{ odds: 2, available: 5 }],
  layOffers: [{ odds: 2, available: 5 }],
  ...overrides
})

describe('matchSimulationLimitOrder', () => {
  it('fully matches BACK against the prices available to back at or above the limit', () => {
    expect(matchSimulationLimitOrder({ side: 'BACK', limitOdds: 1.9, stake: 5 }, book()))
      .toMatchObject({ status: 'ACCEPTED', matchedStake: 5, remainingStake: 0, averageMatchedOdds: 2 })
  })

  it('fully matches LAY against the prices available to lay at or below the limit', () => {
    expect(matchSimulationLimitOrder({ side: 'LAY', limitOdds: 2.1, stake: 5 }, book()))
      .toMatchObject({ status: 'ACCEPTED', matchedStake: 5, remainingStake: 0, averageMatchedOdds: 2 })
  })

  it('does not cross a price that fails the side-specific limit', () => {
    expect(matchSimulationLimitOrder({ side: 'BACK', limitOdds: 2.1, stake: 5 }, book()))
      .toMatchObject({ status: 'UNMATCHED', matchedStake: 0, remainingStake: 5, fills: [] })
    expect(matchSimulationLimitOrder({ side: 'LAY', limitOdds: 1.9, stake: 5 }, book()))
      .toMatchObject({ status: 'UNMATCHED', matchedStake: 0, remainingStake: 5, fills: [] })
  })

  it('applies the canonical BACK and LAY limit boundaries independently', () => {
    expect(matchSimulationLimitOrder({ side: 'BACK', limitOdds: 2, stake: 1 }, book({
      backOffers: [{ odds: 1.99, available: 1 }, { odds: 2, available: 1 }, { odds: 2.01, available: 1 }]
    })).fills).toEqual([{ odds: 2.01, stake: 1, capturedAt: '2026-12-15T20:00:00.000Z' }])
    expect(matchSimulationLimitOrder({ side: 'LAY', limitOdds: 2, stake: 1 }, book({
      layOffers: [{ odds: 2.01, available: 1 }, { odds: 2, available: 1 }, { odds: 1.99, available: 1 }]
    })).fills).toEqual([{ odds: 1.99, stake: 1, capturedAt: '2026-12-15T20:00:00.000Z' }])
  })

  it('records partial fills and the exact unmatched remainder', () => {
    expect(matchSimulationLimitOrder({ side: 'BACK', limitOdds: 1.9, stake: 8 }, book()))
      .toMatchObject({ status: 'UNMATCHED', matchedStake: 5, remainingStake: 3, fills: [{ odds: 2, stake: 5 }] })
  })

  it('consumes multiple levels in price order and calculates weighted average odds', () => {
    const result = matchSimulationLimitOrder({ side: 'BACK', limitOdds: 1.9, stake: 7 }, book({
      backOffers: [{ odds: 2, available: 3 }, { odds: 2.1, available: 4 }]
    }))
    expect(result).toMatchObject({ status: 'ACCEPTED', matchedStake: 7, remainingStake: 0 })
    expect(result.averageMatchedOdds).toBe(2.0571)
    expect(result.fills).toEqual([{ odds: 2.1, stake: 4, capturedAt: '2026-12-15T20:00:00.000Z' }, { odds: 2, stake: 3, capturedAt: '2026-12-15T20:00:00.000Z' }])
  })

  it('uses best executable price first for LAY and ignores malformed levels before sorting', () => {
    const lay = matchSimulationLimitOrder({ side: 'LAY', limitOdds: 2.2, stake: 7 }, book({
      layOffers: [{ odds: Number.NaN, available: 100 }, { odds: 2.1, available: 4 }, { odds: 2, available: 3 }]
    }))
    expect(lay.fills.map((fill) => fill.odds)).toEqual([2, 2.1])
    expect(lay.fills.reduce((sum, fill) => sum + fill.stake, 0)).toBeLessThanOrEqual(7)
  })

  it('does not report a full fill when a tiny order has no executable liquidity', () => {
    expect(matchSimulationLimitOrder({ side: 'BACK', limitOdds: 2, stake: 0.00000001 }, book({ backOffers: [] })))
      .toMatchObject({ status: 'UNMATCHED', matchedStake: 0, remainingStake: 0.00000001 })
  })

  it('rejects invalid stake, odds, and suspended or unknown markets', () => {
    expect(matchSimulationLimitOrder({ side: 'BACK', limitOdds: 1, stake: 5 }, book()).status).toBe('REJECTED')
    expect(matchSimulationLimitOrder({ side: 'BACK', limitOdds: 2, stake: 0 }, book()).status).toBe('REJECTED')
    expect(matchSimulationLimitOrder({ side: 'BACK', limitOdds: 2, stake: 5 }, book({ status: 'SUSPENDED' })).status).toBe('REJECTED')
    expect(matchSimulationLimitOrder({ side: 'BACK', limitOdds: 2, stake: 5 }, book({ capturedAt: '' })).status).toBe('REJECTED')
  })

  it('ignores malformed and zero-liquidity levels without inventing fills', () => {
    const result = matchSimulationLimitOrder({ side: 'BACK', limitOdds: 1.7, stake: 5 }, book({
      backOffers: [{ odds: 0, available: 100 }, { odds: 2, available: 0 }, { odds: 1.8, available: 2 }]
    }))
    expect(result).toMatchObject({ status: 'UNMATCHED', matchedStake: 2, remainingStake: 3 })
  })


  it('preserves fractional stake precision instead of rounding to an assumed currency scale', () => {
    const result = matchSimulationLimitOrder({ side: 'BACK', limitOdds: 1.9, stake: 1.2345 }, book({
      backOffers: [{ odds: 2, available: 0.1234 }]
    }))
    expect(result).toMatchObject({ status: 'UNMATCHED', requestedStake: 1.2345, matchedStake: 0.1234, remainingStake: 1.1111 })
  })

  it('takes only the side of the book available to the order (RC-D01)', () => {
    const sides = book({ backOffers: [{ odds: 2, available: 1 }], layOffers: [{ odds: 2.02, available: 9 }] })
    expect(matchSimulationLimitOrder({ side: 'BACK', limitOdds: 2, stake: 5 }, sides).fills).toMatchObject([{ odds: 2, stake: 1 }])
    expect(matchSimulationLimitOrder({ side: 'LAY', limitOdds: 2.02, stake: 5 }, sides).fills).toMatchObject([{ odds: 2.02, stake: 5 }])
  })

  it('leaves out a level whose minimum is above what remains of the order', () => {
    const backOffers = [{ odds: 2.2, available: 4, minStake: 4 }, { odds: 2.1, available: 50, minStake: 2 }, { odds: 2, available: 50 }]
    const fills = (stake: number) => matchSimulationLimitOrder({ side: 'BACK', limitOdds: 2, stake }, book({ backOffers })).fills.map((f) => [f.odds, f.stake])
    expect(fills(3.99)).toEqual([[2.1, 3.99]])
    expect(fills(4)).toEqual([[2.2, 4]])
    expect(fills(5)).toEqual([[2.2, 4], [2, 1]])
    expect(matchSimulationLimitOrder({ side: 'BACK', limitOdds: 2, stake: 5 }, book({ backOffers: [{ odds: 2, available: 9, minStake: Number.NaN }] })).matchedStake).toBe(0)
  })

  it('is deterministic for identical order and snapshot inputs', () => {
    const order = { side: 'BACK' as const, limitOdds: 2.2, stake: 7 }
    const snapshot = book({ backOffers: [{ odds: 2, available: 3 }, { odds: 2.1, available: 4 }] })
    expect(matchSimulationLimitOrder(order, snapshot)).toEqual(matchSimulationLimitOrder(order, snapshot))
  })
})
