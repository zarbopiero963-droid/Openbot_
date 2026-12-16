import { describe, expect, it } from 'vitest'
import { mergeSettingsWithDefaults } from '../../src/config'

describe('commission settings', () => {
  it('defaults to unknown commission rates, not zero', () => {
    expect(mergeSettingsWithDefaults().commissionRatesByBookmaker).toEqual({})
  })

  it('keeps only known bookmakers and finite rates in the 0..1 range', () => {
    const settings = mergeSettingsWithDefaults({ commissionRatesByBookmaker: {
      betfair: 0.05,
      magicmarkets: 0,
      unknown: 0.2,
      betdex: 1.2,
      fourcasters: Number.NaN
    } as never })
    expect(settings.commissionRatesByBookmaker).toEqual({ betfair: 0.05, magicmarkets: 0 })
  })
})
