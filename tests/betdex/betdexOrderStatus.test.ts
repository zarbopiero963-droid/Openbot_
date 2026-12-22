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
    expect(classifyBetdexOrder(order('Failed', { stakeUnmatched: 10 }), [])).toBe('REJECTED')
  })

  it.each<[string, string, Partial<BdxOrder>, BdxTrade[], string]>([
    ['a trade is a position', 'Failed', { stakeUnmatched: 6 }, [trade(4, 2.5)], 'ACCEPTED'],
    ['everything voided', 'Failed', { stakeUnmatched: 0, stakeVoided: 10 }, [], 'REJECTED'],
    ['quantities that leave a part', 'Failed', { stakeUnmatched: 6 }, [], 'UNKNOWN'],
    ['no quantities', 'Failed', {}, [], 'UNKNOWN'],
    ['a trade without its stake', 'Failed', { stakeUnmatched: 10 }, [trade(undefined as never, 2.5)], 'UNKNOWN'],
    ['a trade without its stake', 'Cancelled', { stakeUnmatched: 10 }, [trade(undefined as never, 2.5)], 'UNKNOWN'],
    ['no stake at all', 'Cancelled', { stake: undefined as never }, [], 'UNKNOWN'],
    ['nothing matched', 'Cancelled', { stakeUnmatched: 10 }, [], 'LAPSED']
  ])('chiusa solo se nulla è stato abbinato: %s (%s)', (_name, status, extra, trades, expected) => {
    expect(classifyBetdexOrder(order(status, extra), trades)).toBe(expected)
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
  it('not known while a trade lacks its result, or the trades are not the whole order', () => {
    expect(betdexSettledProfit(order('Won'), [trade(4, 2, 4), trade(6, 2)], 'BACK')).toBeUndefined()
    expect(betdexSettledProfit(order('Won', { stake: 10, stakeUnmatched: 0 }), [trade(4, 2, 4)], 'BACK')).toBeUndefined()
    expect(betdexSettledProfit(order('Won', { stake: 10, stakeUnmatched: 0 }), [trade(4, 2, 4), trade(6, 2, 6)], 'BACK')).toBe(9.9)
  })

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
