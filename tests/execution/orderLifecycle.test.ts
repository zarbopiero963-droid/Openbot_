import { describe, expect, it } from 'vitest'
import { buildLegacyOrderIdempotencyKey, buildOrderIdempotencyKey, persistedOrderStatus } from '../../src/execution/orderLifecycle'

describe('order lifecycle identity and uncertain results', () => {
  it('builds the legacy key in the historical strategy:event:market format', () => {
    expect(buildLegacyOrderIdempotencyKey({ strategyId: 's1', eventId: 'e1', marketId: 'm1' })).toBe('s1:e1:m1')
  })
  it('keeps the legacy key deliberately broader than the new selection/side key', () => {
    const identity = { strategyId: 's1', eventId: 'e1', marketId: 'm1' }
    expect(buildLegacyOrderIdempotencyKey(identity)).toBe('s1:e1:m1')
    expect(buildOrderIdempotencyKey({ ...identity, selectionId: 'home', side: 'BACK' })).not.toBe(buildLegacyOrderIdempotencyKey(identity))
  })
  it('distinguishes selections in the same event and market', () => {
    const base = { strategyId: 's1', eventId: 'e1', marketId: 'm1', side: 'BACK' as const }
    expect(buildOrderIdempotencyKey({ ...base, selectionId: 'home' })).not.toBe(buildOrderIdempotencyKey({ ...base, selectionId: 'away' }))
  })
  it('distinguishes BACK from LAY', () => {
    const base = { strategyId: 's1', eventId: 'e1', marketId: 'm1', selectionId: 'home' }
    expect(buildOrderIdempotencyKey({ ...base, side: 'BACK' })).not.toBe(buildOrderIdempotencyKey({ ...base, side: 'LAY' }))
  })
  it('avoids delimiter collisions', () => {
    expect(buildOrderIdempotencyKey({ strategyId: 'a:b', eventId: 'c', marketId: 'd', selectionId: 'e', side: 'BACK' })).not.toBe(buildOrderIdempotencyKey({ strategyId: 'a', eventId: 'b:c', marketId: 'd', selectionId: 'e', side: 'BACK' }))
  })
  it.each(['PENDING', 'UNKNOWN'] as const)('preserves %s', status => {
    expect(persistedOrderStatus({ success: true, status })).toBe(status)
  })
  it('does not convert an uncertain failure to REJECTED', () => {
    expect(persistedOrderStatus({ success: false, status: 'UNKNOWN' })).toBe('UNKNOWN')
  })
})
