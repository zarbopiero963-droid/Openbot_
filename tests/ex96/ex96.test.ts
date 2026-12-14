import { describe, expect, it } from 'vitest'
import {
  buildPlaceBetsBody,
  parsePlaceBetsResponse,
  parseEventDetails,
  parseCurrentBets,
  parseSettledMyBets,
  toCatalogMarketKey,
  mapOfferState,
  type Ex96CurrentBet
} from '../../src/ex96/ex96Parser'
import {
  EX96_BET_DELAY_LEAD_MS,
  EX96_REST_REMAINDER_USD,
  ex96BetDelaySleepMs,
  ex96UnmatchedWaitMs,
  ex96WaitDeadlineMs,
  isPlaceEvaluateTimeout,
  matchPlaceTimeoutOffer,
  shouldRestRemainder
} from '../../src/ex96/ex96OrderConfirm'
import { isApiExchange, isBrowserHouse, usesHouseLinks, bookmakerLabel } from '../../src/types/houses'

function offer(partial: Partial<Ex96CurrentBet> & Pick<Ex96CurrentBet, 'offerId'>): Ex96CurrentBet {
  return {
    marketId: '1.1',
    eventId: '99',
    selectionId: '58805',
    side: 'BACK',
    price: 2.1,
    averagePrice: 2.1,
    offerState: 'PLACED',
    sizePlaced: 5,
    sizeMatched: 0,
    sizeRemaining: 5,
    raw: {},
    ...partial
  }
}

describe('ex96 houses flags', () => {
  it('registra 96EX como casa de browser sem matches-links', () => {
    expect(bookmakerLabel('ex96')).toBe('96EX')
    expect(isBrowserHouse('ex96')).toBe(true)
    expect(isApiExchange('ex96')).toBe(false)
    expect(usesHouseLinks('ex96')).toBe(false)
  })
})

describe('ex96Parser', () => {
  it('mapeia marketType OVER_UNDER_25 para chave de catálogo', () => {
    expect(toCatalogMarketKey('OVER_UNDER_25')).toBe('OVER_UNDER_2.5_GOALS')
    expect(toCatalogMarketKey('MATCH_ODDS')).toBe('MATCH_ODDS')
  })

  it('parseia catálogo de event/details', () => {
    const catalogues = parseEventDetails({
      marketCatalogues: [
        {
          marketId: '1.234',
          marketName: 'Match Odds',
          description: { marketType: 'MATCH_ODDS' },
          event: { id: '34000000' },
          inPlay: true,
          runners: [
            { selectionId: '1', runnerName: 'Home', sortPriority: 1 },
            { selectionId: '2', runnerName: 'The Draw', sortPriority: 2 },
            { selectionId: '3', runnerName: 'Away', sortPriority: 3 }
          ]
        }
      ]
    })
    expect(catalogues).toHaveLength(1)
    expect(catalogues[0].marketId).toBe('1.234')
    expect(catalogues[0].marketType).toBe('MATCH_ODDS')
    expect(catalogues[0].runners).toHaveLength(3)
  })

  it('monta body de placeBets no formato WL', () => {
    const body = buildPlaceBetsBody({
      marketId: '1.234',
      selectionId: '58805',
      price: 2.1,
      size: 5,
      side: 'BACK',
      persistenceType: 'LAPSE'
    })
    const orders = body['1.234'] as Array<Record<string, unknown>>
    expect(Array.isArray(orders)).toBe(true)
    expect(orders[0].selectionId).toBe(58805)
    expect(orders[0].price).toBe(2.1)
    expect(orders[0].size).toBe(5)
    expect(orders[0].side).toBe('BACK')
    expect(orders[0].applicationType).toBe('WEB')
    expect(orders[0].confirmBetsEnabled).toBe(false)
  })

  it('parseia resposta de placeBets OK', () => {
    const parsed = parsePlaceBetsResponse(
      {
        '1.234': {
          status: 'OK',
          offerIds: { a: 'offer-99' },
          betDelay: 3
        }
      },
      '1.234'
    )
    expect(parsed.ok).toBe(true)
    expect(parsed.offerId).toBe('offer-99')
    expect(parsed.betDelay).toBe(3)
  })

  it('parseia myBets abertas e settled', () => {
    const open = parseCurrentBets([
      {
        offerId: 'o1',
        marketId: '1.1',
        eventId: '99',
        selectionId: '1',
        side: 'BACK',
        price: 2,
        averagePrice: 2,
        offerState: 'MATCHED',
        sizePlaced: 5,
        sizeMatched: 5,
        sizeRemaining: 0
      }
    ])
    expect(open).toHaveLength(1)
    expect(mapOfferState(open[0])).toBe('ACCEPTED')

    const settled = parseSettledMyBets({
      content: [
        {
          offerId: 'o1',
          offerState: 'SETTLED',
          profit: 4.5,
          averagePrice: 2,
          sizeMatched: 5
        }
      ]
    })
    expect(settled[0].profit).toBe(4.5)
  })
})

describe('ex96OrderConfirm', () => {
  it('calcula waitMs e sleep do betDelay', () => {
    expect(ex96UnmatchedWaitMs(15)).toBe(15_000)
    expect(ex96UnmatchedWaitMs(2)).toBe(5_000)
    expect(ex96BetDelaySleepMs(3)).toBe(3_000 - EX96_BET_DELAY_LEAD_MS)
    expect(ex96BetDelaySleepMs(0.5)).toBe(0)
    const now = 1_000_000
    expect(ex96WaitDeadlineMs(3, 15, now)).toBe(now + 3_000 + 15_000)
  })

  it('aplica regra de resto parado abaixo de US$7', () => {
    expect(shouldRestRemainder(10, 6.5)).toBe(true)
    expect(shouldRestRemainder(10, EX96_REST_REMAINDER_USD)).toBe(false)
    expect(shouldRestRemainder(0, 5)).toBe(false)
    expect(shouldRestRemainder(5, 0)).toBe(false)
  })

  it('detecta timeout de place/evaluate', () => {
    expect(isPlaceEvaluateTimeout('timeout 20000 ms')).toBe(true)
    expect(isPlaceEvaluateTimeout('Execution context was destroyed')).toBe(true)
    expect(isPlaceEvaluateTimeout('96ex recusou a aposta: INSUFFICIENT_FUNDS')).toBe(false)
  })

  it('casa offer aberta após timeout do placeBets', () => {
    const local = {
      marketId: '1.1',
      selectionId: '58805',
      side: 'BACK' as const,
      odds: 2.1,
      stake: 5
    }
    const hit = matchPlaceTimeoutOffer(local, [
      offer({ offerId: 'other', selectionId: '1' }),
      offer({ offerId: 'good', sizePlaced: 5, sizeRemaining: 5, price: 2.1 })
    ])
    expect(hit?.offerId).toBe('good')

    const missed = matchPlaceTimeoutOffer(local, [
      offer({ offerId: 'x', sizePlaced: 9, sizeMatched: 0, sizeRemaining: 9 })
    ])
    expect(missed).toBeNull()
  })
})
