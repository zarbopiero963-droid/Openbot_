import { describe, expect, it } from 'vitest'
import { bestOfferPrice, bestOfferPriceForStake } from '../../src/magicmarkets/MagicApi'
import type { MagicOffer } from '../../src/magicmarkets/types'

describe('bestOfferPrice', () => {
  it('pega a melhor odd do price_list, não só o primeiro índice', () => {
    const offer: MagicOffer = {
      price_list: [
        { effective: { price: 1.52, min: null, max: ['USDT', 100] } },
        { effective: { price: 1.54, min: null, max: ['USDT', 20] } }
      ]
    }
    expect(bestOfferPrice(offer)).toBe(1.54)
  })

  it('respeita min/max do nível para o stake', () => {
    const offer: MagicOffer = {
      price_list: [
        { effective: { price: 1.54, min: null, max: ['USDT', 5] } },
        { effective: { price: 1.52, min: null, max: ['USDT', 100] } }
      ]
    }
    expect(bestOfferPriceForStake(offer, 6)).toBe(1.52)
    expect(bestOfferPriceForStake(offer, 5)).toBe(1.54)
  })
})
