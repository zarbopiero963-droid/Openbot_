import { describe, expect, it } from 'vitest'
import { calculateStake, normalizeFixedStake } from '../../src/strategies/stakeCalculator'
import { getDefaultSettings } from '../../src/config/index'

describe('calculateStake', () => {
  const settings = getDefaultSettings()

  it('usa valor fixo em R$', () => {
    expect(calculateStake({ type: 'FIXED', value: 5 }, 0, settings)).toBe(5)
    expect(calculateStake({ type: 'FIXED', value: 5 }, 122.77, settings)).toBe(5)
  })

  it('arredonda stake quebrado para inteiro', () => {
    expect(normalizeFixedStake(5.4)).toBe(5)
    expect(normalizeFixedStake(5.5)).toBe(6)
    expect(normalizeFixedStake(0)).toBe(1)
    expect(calculateStake({ type: 'FIXED', value: 10.25 }, 0, settings)).toBe(10)
  })

  it('legado PERCENT_BANKROLL ainda calcula % quando não normalizado', () => {
    expect(calculateStake({ type: 'PERCENT_BANKROLL', value: 1 }, 100, settings)).toBe(1)
    expect(calculateStake({ type: 'PERCENT_BANKROLL', value: 1 }, 0, settings)).toBe(0)
  })
})
