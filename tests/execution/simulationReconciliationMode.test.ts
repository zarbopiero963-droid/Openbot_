import { describe, expect, it } from 'vitest'
import { shouldRunSimulationReconciliation } from '../../src/execution/simulationReconciliation'

describe('SIM order maintenance gate', () => {
  it('continues SIM order maintenance regardless of the mode used for new placements', () => {
    expect(shouldRunSimulationReconciliation('betdex')).toBe(true)
    expect(shouldRunSimulationReconciliation('betfair')).toBe(true)
  })

  it('does not run without an active bookmaker', () => {
    expect(shouldRunSimulationReconciliation(null)).toBe(false)
  })
})
