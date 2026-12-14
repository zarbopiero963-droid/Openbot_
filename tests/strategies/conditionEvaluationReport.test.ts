import { describe, expect, it } from 'vitest'
import {
  evaluateConditionResults,
  evaluateOddRangeCheck,
  formatConditionCheckLine
} from '../../src/strategies/conditionEvaluator'
import type { Game } from '../../src/types/index'

const baseGame: Game = {
  id: '1',
  homeTeam: 'Cruz Azul',
  awayTeam: 'Atlas',
  minute: 84,
  homeScore: 0,
  awayScore: 0,
  status: 'LIVE'
}

describe('evaluateConditionResults', () => {
  it('marca cada regra como aprovada ou reprovada', () => {
    const results = evaluateConditionResults(baseGame, [
      { field: 'minute', operator: '<=', value: 80 },
      { field: 'homeScore', operator: '=', value: 0 }
    ])

    expect(results).toHaveLength(2)
    expect(results[0].passed).toBe(false)
    expect(results[0].actual).toBe('84')
    expect(results[1].passed).toBe(true)
  })

  it('formata linha de log legível', () => {
    const result = evaluateConditionResults(baseGame, [
      { field: 'minute', operator: '<=', value: 80 }
    ])[0]

    expect(formatConditionCheckLine(result)).toBe(
      '  REPROVADO — Minuto do jogo <= 80 (atual: 84)'
    )
  })

  it('avalia faixa de odd', () => {
    const oddRange = evaluateOddRangeCheck(1.03, 1.05, 2)
    expect(oddRange?.passed).toBe(false)
    expect(formatConditionCheckLine(oddRange!)).toContain('REPROVADO')
    expect(formatConditionCheckLine(oddRange!)).toContain('1.03')
  })
})
