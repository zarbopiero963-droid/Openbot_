import { describe, expect, it } from 'vitest'
import { americanToDecimal, decimalToAmerican, oppositeDecimal } from '../../src/fourcasters/fourcastersOdds'
import {
  availableBalance,
  classifyFourcastersBets,
  describeFourcastersPlaceError,
  openBotOdds,
  openBotStake,
  summarizePlaceFills
} from '../../src/fourcasters/fourcastersOrderStatus'
import { parseFourcastersLink } from '../../src/futodds/matchesLinks'

describe('odds americanas', () => {
  it('converte para decimal', () => {
    expect(americanToDecimal(150)).toBeCloseTo(2.5)
    expect(americanToDecimal(-200)).toBeCloseTo(1.5)
    expect(americanToDecimal(100)).toBeCloseTo(2)
  })

  it('converte de decimal arredondando a favor do apostador', () => {
    expect(decimalToAmerican(2.5)).toBe(150)
    expect(decimalToAmerican(1.5)).toBe(-200)
    expect(decimalToAmerican(1.57)).toBe(-175)
    expect(decimalToAmerican(2.005)).toBe(101)
  })

  it('odd do lado oposto', () => {
    expect(oppositeDecimal(2)).toBeCloseTo(2)
    expect(oppositeDecimal(3)).toBeCloseTo(1.5)
  })
})

describe('padrão do OpenBot', () => {
  it('LAY guarda a odd contra e a stake a favor', () => {
    // Contra a 3,00: o bot envia a favor do oposto a 1,50 arriscando a responsabilidade.
    expect(openBotOdds(1.5, 'LAY')).toBeCloseTo(3)
    expect(openBotStake(20, 1.5, 'LAY')).toBeCloseTo(10)
    expect(openBotStake(20, 1.5, 'BACK')).toBe(20)
  })

  it('resume preenchimentos do place', () => {
    expect(summarizePlaceFills([{ amount: 10, odds: 150 }, { amount: 10, odds: 100 }], 'BACK')).toEqual({
      matchedStake: 20,
      matchedOdds: 2.25
    })
    expect(summarizePlaceFills([], 'BACK')).toEqual({ matchedStake: 0 })
  })
})

describe('availableBalance', () => {
  it('desconta a responsabilidade das apostas casadas', () => {
    expect(availableBalance({ displayBalance: 10.15116140991188, liability: -1.514762, creditLimit: 0 })).toBe(8.64)
    expect(availableBalance({ displayBalance: 10, liability: 0 })).toBe(10)
  })
})

describe('classifyFourcastersBets', () => {
  const empty = { unmatched: [], matched: [], graded: [] }

  it('ordem aberta sem casamento', () => {
    const snap = classifyFourcastersBets({ ...empty, unmatched: [{ bet: 10, remaining: 10, odds: 150 }] }, 'BACK')
    expect(snap).toMatchObject({ status: 'UNMATCHED', open: true, matchedStake: 0 })
  })

  it('casada', () => {
    const snap = classifyFourcastersBets({ ...empty, matched: [{ bet: 10, odds: 150 }] }, 'BACK')
    expect(snap).toMatchObject({ status: 'ACCEPTED', open: false, matchedStake: 10, matchedOdds: 2.5 })
  })

  it('liquidada usa o resultado líquido da 4casters', () => {
    const snap = classifyFourcastersBets(
      { ...empty, graded: [{ bet: 10, odds: 150, result: 14.85, outcome: 'win' }] },
      'BACK'
    )
    expect(snap).toMatchObject({ status: 'SETTLED', profit: 14.85 })
  })

  it('reembolsada vira anulada', () => {
    const snap = classifyFourcastersBets(
      { ...empty, graded: [{ bet: 10, odds: 150, result: 0, adminRefund: true }] },
      'BACK'
    )
    expect(snap).toMatchObject({ status: 'VOIDED', profit: 0 })
  })

  it('cancelada sem casamento vira expirada', () => {
    const snap = classifyFourcastersBets({ ...empty, unmatched: [{ bet: 10, remaining: 10, cancelled: true }] }, 'BACK')
    expect(snap.status).toBe('LAPSED')
  })

  it('traduz erros do place', () => {
    expect(describeFourcastersPlaceError('x', 'rejected_liability')).toBe('saldo insuficiente na 4casters')
    expect(describeFourcastersPlaceError('fill and kill has no matches')).toContain('sem liquidez')
    expect(
      describeFourcastersPlaceError('Cannot post orders with other side less than $10', 'rejected_order_too_small')
    ).toContain('US$ 10')
  })
})

describe('parseFourcastersLink', () => {
  it('lê o id do jogo do link', () => {
    expect(parseFourcastersLink('https://4casters.io/exchange-single/6AD1E3124386F3D0727C950A')).toEqual({
      eventId: '6ad1e3124386f3d0727c950a',
      url: 'https://4casters.io/exchange-single/6AD1E3124386F3D0727C950A'
    })
    expect(parseFourcastersLink('https://app.4casters.io/exchange-single/6ad1e3124386f3d0727c950a')?.eventId).toBe(
      '6ad1e3124386f3d0727c950a'
    )
  })

  it('ignora outros sites e ids inválidos', () => {
    expect(parseFourcastersLink('https://betdex.com/events/6ad1e3124386f3d0727c950a')).toBeUndefined()
    expect(parseFourcastersLink('https://4casters.io/exchange-single/123')).toBeUndefined()
  })
})
