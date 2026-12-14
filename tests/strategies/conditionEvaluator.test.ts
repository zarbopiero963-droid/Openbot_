import { describe, expect, it } from 'vitest'
import { evaluateCondition } from '../../src/strategies/conditionEvaluator'
import type { Game } from '../../src/types/index'

const baseGame: Game = {
  id: '1',
  homeTeam: 'A',
  awayTeam: 'B',
  minute: 60,
  homeScore: 0,
  awayScore: 0,
  status: 'LIVE',
  stats: {
    pressure: { home: 65, away: 35 },
    shots: { home: 10, away: 5 },
    shotsOnTarget: { home: 4, away: 2 }
  },
  probabilities: { pressureHome: 65 }
}

describe('evaluateCondition', () => {
  it('avalia minuto >=', () => {
    expect(evaluateCondition(baseGame, { field: 'minute', operator: '>=', value: 55 })).toBe(true)
    expect(evaluateCondition(baseGame, { field: 'minute', operator: '>=', value: 70 })).toBe(false)
  })

  it('avalia placar', () => {
    expect(evaluateCondition(baseGame, { field: 'homeScore', operator: '=', value: 0 })).toBe(true)
    expect(evaluateCondition(baseGame, { field: 'awayScore', operator: '=', value: 1 })).toBe(false)
  })

  it('avalia pressão', () => {
    expect(evaluateCondition(baseGame, { field: 'pressureHome', operator: '>', value: 60 })).toBe(true)
  })

  it('avalia finalizações', () => {
    expect(evaluateCondition(baseGame, { field: 'shotsHome', operator: '>', value: 8 })).toBe(true)
    expect(evaluateCondition(baseGame, { field: 'shotsOnTargetHome', operator: '>', value: 3 })).toBe(true)
  })

  it('avalia comparativos e período', () => {
    const game: Game = {
      ...baseGame,
      probabilities: {
        shots_diff: 5,
        last10_corners_total: 4,
        last5_attacks_home: 6
      }
    }
    expect(evaluateCondition(game, { field: 'shotsDiff', operator: '>=', value: 3 })).toBe(true)
    expect(evaluateCondition(game, { field: 'last10_cornersTotal', operator: '>=', value: 3 })).toBe(true)
    expect(evaluateCondition(game, { field: 'last5_attacksHome', operator: '>=', value: 5 })).toBe(true)
  })
})
