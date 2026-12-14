import { describe, expect, it } from 'vitest'
import {
  applyDisadvantageTicks,
  moveOddsByTicks,
  nextTickDown,
  nextTickUp,
  snapToOddsLadder
} from '../../src/betfair/betfairOddsLadder'

describe('betfairOddsLadder', () => {
  it('move 5 ticks abaixo em BACK partindo de 1.80', () => {
    expect(applyDisadvantageTicks(1.8, 5, 'BACK')).toBe(1.75)
  })

  it('move 5 ticks acima em LAY partindo de 1.80', () => {
    expect(applyDisadvantageTicks(1.8, 5, 'LAY')).toBe(1.85)
  })

  it('respeita degraus da escada Betfair ao subir de 1.99', () => {
    expect(nextTickUp(1.99)).toBe(2)
    expect(nextTickUp(2)).toBe(2.02)
  })

  it('respeita degraus da escada Betfair ao descer de 2.00', () => {
    expect(nextTickDown(2)).toBe(1.99)
    expect(nextTickDown(2.02)).toBe(2)
  })

  it('não altera odd quando ticks é zero', () => {
    expect(applyDisadvantageTicks(3.5, 0, 'BACK')).toBe(3.5)
  })

  it('encaixa Price fora da escada no tick mais próximo', () => {
    expect(snapToOddsLadder(2.51)).toBe(2.52)
    expect(applyDisadvantageTicks(2.51, 0, 'BACK')).toBe(2.52)
  })

  it('aplica ticks em desvantagem depois de encaixar na escada', () => {
    expect(applyDisadvantageTicks(2.51, 3, 'BACK')).toBe(2.46)
  })

  it('moveOddsByTicks sobe corretamente em faixa maior', () => {
    expect(moveOddsByTicks(3, 1, 'up')).toBe(3.05)
  })
})
