import { describe, expect, it } from 'vitest'
import {
  betdexMatchedStake,
  betdexSettledProfit,
  classifyBetdexOrder,
  describeBetdexCancellation
} from '../../src/betdex/betdexOrderStatus'
import type { BdxOrder, BdxTrade } from '../../src/betdex/types'

function order(status: string, extra: Partial<BdxOrder> = {}): BdxOrder {
  return { id: 'o1', price: 2.5, stake: 10, status, ...extra }
}

const trade = (stake: number, price: number, profitLoss?: number): BdxTrade => ({
  id: `t${stake}`,
  order: { _ids: ['o1'] },
  price,
  stake,
  profitLoss
})

describe('classifyBetdexOrder', () => {
  it('mapeia os status da API', () => {
    expect(classifyBetdexOrder(order('Pending'), [])).toBe('PENDING')
    expect(classifyBetdexOrder(order('Unmatched', { stakeUnmatched: 10 }), [])).toBe('UNMATCHED')
    expect(classifyBetdexOrder(order('PartiallyMatched'), [trade(4, 2.5)])).toBe('ACCEPTED')
    expect(classifyBetdexOrder(order('Won'), [trade(10, 2.5)])).toBe('SETTLED')
    expect(classifyBetdexOrder(order('Voided'), [])).toBe('VOIDED')
    expect(classifyBetdexOrder(order('Failed'), [])).toBe('REJECTED')
  })

  it('cancelada com parte casada continua valendo', () => {
    expect(classifyBetdexOrder(order('Cancelled', { stakeUnmatched: 0 }), [trade(4, 2.5)])).toBe('ACCEPTED')
    expect(classifyBetdexOrder(order('Cancelled', { stakeUnmatched: 0, stakeVoided: 10 }), [])).toBe('LAPSED')
  })
})

describe('betdexMatchedStake', () => {
  it('soma os trades ou deduz pelo restante da ordem', () => {
    expect(betdexMatchedStake(order('Matched'), [trade(6, 2.5), trade(4, 2.4)])).toBe(10)
    expect(betdexMatchedStake(order('PartiallyMatched', { stakeUnmatched: 7 }), [])).toBe(3)
  })
})

describe('betdexSettledProfit', () => {
  it('usa o P/L dos trades e desconta 1% do lucro', () => {
    expect(betdexSettledProfit(order('Won'), [trade(10, 2.5, 15)], 'BACK')).toBe(14.85)
  })

  it('prejuízo não paga comissão', () => {
    expect(betdexSettledProfit(order('Lost'), [trade(10, 2.5, -10)], 'BACK')).toBe(-10)
  })

  it('sem P/L nos trades calcula pelo status (inclusive meio ganho)', () => {
    expect(betdexSettledProfit(order('Won'), [trade(10, 2.5)], 'BACK')).toBe(14.85)
    expect(betdexSettledProfit(order('HalfWon'), [trade(10, 2.5)], 'BACK')).toBe(7.43)
    expect(betdexSettledProfit(order('Lost'), [trade(10, 2.5)], 'LAY')).toBe(-15)
    expect(betdexSettledProfit(order('Won'), [trade(10, 2.5)], 'LAY')).toBe(9.9)
  })

  it('anulada/push dá zero e aberta não tem resultado', () => {
    expect(betdexSettledProfit(order('Voided'), [], 'BACK')).toBe(0)
    expect(betdexSettledProfit(order('Push'), [trade(10, 2.5)], 'BACK')).toBe(0)
    expect(betdexSettledProfit(order('Matched'), [trade(10, 2.5)], 'BACK')).toBeUndefined()
  })
})

describe('describeBetdexCancellation', () => {
  it('traduz os motivos oficiais', () => {
    expect(describeBetdexCancellation('CancelUnmatched applied')).toMatch(/só tomar/)
    expect(describeBetdexCancellation('Market transition (market went in-play)')).toMatch(/jogo começou/)
    expect(describeBetdexCancellation(null)).toBe('ordem encerrada sem correspondência')
  })
})
