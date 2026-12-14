import { describe, expect, it } from 'vitest'
import { RiskManager } from '../../src/execution/RiskManager'
import { getDefaultSettings } from '../../src/config/index'
import type { Signal } from '../../src/types/index'

const baseSignal: Signal = {
  strategyId: 's1',
  strategyName: 'Test',
  gameId: 'g1',
  eventId: 'e1',
  marketId: 'm1',
  marketName: 'Resultado da partida',
  selectionId: 'sel1',
  selectionName: 'Over 1.5',
  side: 'BACK',
  odds: 2.0,
  orderOdds: 2.0,
  stake: 50,
  timestamp: new Date().toISOString(),
  reason: 'test'
}

describe('RiskManager', () => {
  const manager = new RiskManager()
  const settings = getDefaultSettings()

  it('aprova stake válida', () => {
    const result = manager.check(baseSignal, settings, {
      balance: 1000,
      openExposure: 0,
      betsToday: 0,
      openBetsCount: 0,
      betsByScope: {}
    })
    expect(result.approved).toBe(true)
  })

  it('rejeita stake acima do limite', () => {
    const result = manager.check({ ...baseSignal, stake: 999 }, settings, {
      balance: 10000,
      openExposure: 0,
      betsToday: 0,
      openBetsCount: 0,
      betsByScope: {}
    })
    expect(result.approved).toBe(false)
    expect(result.reason).toContain('stake')
  })

  it('rejeita quando limite diário atingido', () => {
    const result = manager.check(baseSignal, settings, {
      balance: 1000,
      openExposure: 0,
      betsToday: settings.dailyLimit,
      openBetsCount: 0,
      betsByScope: {}
    })
    expect(result.approved).toBe(false)
    expect(result.reason).toContain('limite diário')
  })

  it('rejeita quando saldo insuficiente', () => {
    const result = manager.check(baseSignal, settings, {
      balance: 10,
      openExposure: 0,
      betsToday: 0,
      openBetsCount: 0,
      betsByScope: {}
    })
    expect(result.approved).toBe(false)
    expect(result.reason).toContain('saldo')
  })

  it('ignora saldo da conta em modo simulação', () => {
    const result = manager.check(baseSignal, settings, {
      balance: 0.78,
      openExposure: 0,
      betsToday: 0,
      openBetsCount: 0,
      betsByScope: {},
      mode: 'SIMULATION'
    })
    expect(result.approved).toBe(true)
  })

  it('permite outra estratégia no mesmo jogo/mercado', () => {
    const otherStrategy = {
      ...baseSignal,
      strategyId: 's2',
      strategyName: 'Outra'
    }
    const result = manager.check(otherStrategy, settings, {
      balance: 1000,
      openExposure: 0,
      betsToday: 1,
      openBetsCount: 1,
      betsByScope: { 's1:e1:m1': 1 }
    })
    expect(result.approved).toBe(true)
  })

  it('aposta contra checa a responsabilidade no saldo', () => {
    const lay = { ...baseSignal, side: 'LAY' as const, stake: 10, odds: 6, orderOdds: 6 }
    const context = { openExposure: 0, betsToday: 0, openBetsCount: 0, betsByScope: {}, currency: 'USDC' }

    const blocked = manager.check(lay, settings, { ...context, balance: 40 })
    expect(blocked.approved).toBe(false)
    expect(blocked.reason).toContain('responsabilidade USDC 50,00')

    expect(manager.check(lay, settings, { ...context, balance: 60 }).approved).toBe(true)
  })

  it('aposta contra soma a responsabilidade na exposição', () => {
    const lay = { ...baseSignal, side: 'LAY' as const, stake: 10, odds: 6, orderOdds: 6 }
    const result = manager.check(lay, { ...settings, maxExposure: 100 }, {
      balance: 1000,
      openExposure: 60,
      betsToday: 0,
      openBetsCount: 0,
      betsByScope: {}
    })
    expect(result.approved).toBe(false)
    expect(result.reason).toContain('exposição')
  })

  it('mensagens usam a moeda da casa', () => {
    const result = manager.check({ ...baseSignal, stake: 999 }, settings, {
      balance: 10000,
      openExposure: 0,
      betsToday: 0,
      openBetsCount: 0,
      betsByScope: {},
      currency: 'USDT'
    })
    expect(result.reason).toContain('USDT')
    expect(result.reason).not.toContain('R$')
  })

  it('rejeita mesma estratégia/jogo/mercado quando limite atingido', () => {
    const result = manager.check(baseSignal, settings, {
      balance: 1000,
      openExposure: 0,
      betsToday: 1,
      openBetsCount: 1,
      betsByScope: { 's1:e1:m1': 1 }
    })
    expect(result.approved).toBe(false)
    expect(result.reason).toContain('estratégia/jogo/mercado')
  })
})
