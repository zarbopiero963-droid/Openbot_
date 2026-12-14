import { describe, expect, it } from 'vitest'
import {
  extractFinalScore,
  extractTrustedSettledProfit,
  isMagicEventFinished,
  magicEventIdFromMarketId,
  outcomeFromWinlossGrid,
  profitFromWinlossCell
} from '../../src/magicmarkets/magicSettlement'

describe('extractTrustedSettledProfit', () => {
  it('usa P/L da ordem reconciliada', () => {
    expect(
      extractTrustedSettledProfit({
        status: 'reconciled',
        profit_loss: ['USDT', 12.5]
      })
    ).toBe(12.5)
  })

  it('ignora lucro potencial de ordem done com evento ainda aberto', () => {
    expect(
      extractTrustedSettledProfit(
        {
          status: 'done',
          closed: true,
          profit_loss: ['USDT', 25.38],
          event_info: { start_time: new Date(Date.now() + 60 * 60 * 1000).toISOString() }
        },
        { eventFinished: false }
      )
    ).toBeUndefined()
  })

  it('aceita profit_loss de ordem done após o evento (docs Magic)', () => {
    expect(
      extractTrustedSettledProfit(
        {
          status: 'done',
          closed: true,
          profit_loss: ['USDT', 25.38]
        },
        { eventFinished: true }
      )
    ).toBe(25.38)
  })

  it('aceita prejuízo negativo em ordem done', () => {
    expect(
      extractTrustedSettledProfit({
        status: 'done',
        closed: true,
        profit_loss: ['USDT', -6]
      })
    ).toBe(-6)
  })

  it('soma P/L de bets reconciliadas', () => {
    expect(
      extractTrustedSettledProfit({
        status: 'done',
        bets: [
          { reconciled: true, profit_loss: ['USDT', -3] },
          { status: { code: 'settled' }, profit_loss: ['USDT', 1.5] }
        ]
      })
    ).toBe(-1.5)
  })
})

describe('isMagicEventFinished', () => {
  it('considera finished com result FT', () => {
    expect(
      isMagicEventFinished({
        status: 'done',
        event_info: { result: { ft_home: 1, ft_away: 0 } }
      })
    ).toBe(true)
  })

  it('considera finished com kickoff antigo', () => {
    expect(
      isMagicEventFinished({
        status: 'done',
        event_info: { start_time: new Date(Date.now() - 3 * 60 * 60 * 1000).toISOString() }
      })
    ).toBe(true)
  })
})

describe('extractFinalScore', () => {
  it('lê placar final ft_* do event_info', () => {
    expect(
      extractFinalScore({
        event_info: {
          result: { ft_home: 2, ft_away: 1 }
        }
      })
    ).toEqual({ home: 2, away: 1 })
  })
})

describe('winloss_grid', () => {
  it('lê célula e calcula P/L', () => {
    const grid = [
      ['p', 'l'],
      ['w', 'w']
    ]
    expect(outcomeFromWinlossGrid(grid, 1, 0)).toBe('w')
    expect(profitFromWinlossCell('w', 'BACK', 2.0, 10)).toBe(10)
    expect(profitFromWinlossCell('l', 'BACK', 2.0, 10)).toBe(-10)
    expect(profitFromWinlossCell('p', 'BACK', 2.0, 10)).toBe(0)
  })
})

describe('magicEventIdFromMarketId', () => {
  it('extrai event id do marketId', () => {
    expect(magicEventIdFromMarketId('fb|2026-05-18,53672,10058814|for,ou,1.5')).toBe(
      '2026-05-18,53672,10058814'
    )
  })
})
