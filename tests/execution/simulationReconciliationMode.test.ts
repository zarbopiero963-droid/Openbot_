import { describe, expect, it } from 'vitest'
import { shouldRunSimulationReconciliation } from '../../src/execution/simulationReconciliation'

describe('simulation reconciliation runtime mode gate', () => {
  it('enables reconciliation when the active runtime mode changes from REAL to SIMULATION', () => {
    const activeBookmaker = 'betdex' as const
    const savedDefaultMode = 'REAL' as const

    expect(shouldRunSimulationReconciliation(savedDefaultMode, activeBookmaker)).toBe(false)
    const activeRuntimeMode = 'SIMULATION' as const
    expect(shouldRunSimulationReconciliation(activeRuntimeMode, activeBookmaker)).toBe(true)
  })

  it('disables reconciliation when the active runtime mode changes from SIMULATION to REAL', () => {
    const activeBookmaker = 'betdex' as const

    expect(shouldRunSimulationReconciliation('SIMULATION', activeBookmaker)).toBe(true)
    expect(shouldRunSimulationReconciliation('REAL', activeBookmaker)).toBe(false)
  })

  it('does not reconcile without an active bookmaker, even in SIMULATION', () => {
    expect(shouldRunSimulationReconciliation('SIMULATION', null)).toBe(false)
  })
})
