import { describe, expect, it } from 'vitest'
import { matchesStrategyLogFilter } from '../../src/utils/logStrategyFilter'
import type { LogEntry, Strategy } from '../../src/types/index'

const strategies: Strategy[] = [
  {
    id: 's1',
    name: 'teste2',
    enabled: true,
    market: 'MATCH_ODDS',
    selection: 'Empate',
    side: 'BACK',
    stake: { type: 'FIXED', value: 10 },
    conditions: [],
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z'
  }
]

describe('matchesStrategyLogFilter', () => {
  it('filtra por strategyId', () => {
    const entry: LogEntry = {
      id: '1',
      timestamp: '2026-01-01T00:00:00.000Z',
      level: 'INFO',
      message: '  REPROVADO — Minuto <= 80',
      strategyId: 's1'
    }

    expect(matchesStrategyLogFilter(entry, 's1', strategies)).toBe(true)
    expect(matchesStrategyLogFilter(entry, 'other', strategies)).toBe(false)
  })

  it('usa nome da estratégia como fallback', () => {
    const entry: LogEntry = {
      id: '2',
      timestamp: '2026-01-01T00:00:00.000Z',
      level: 'INFO',
      message: '"teste2" — avaliação Cruz Azul x Atlas:'
    }

    expect(matchesStrategyLogFilter(entry, 's1', strategies)).toBe(true)
  })
})
