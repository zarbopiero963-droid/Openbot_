import { describe, expect, it } from 'vitest'
import { ExecutionEngine } from '../../src/execution/ExecutionEngine'
import { shouldRunSimulationReconciliation } from '../../src/execution/simulationReconciliation'

describe('simulation reconciliation runtime mode gate', () => {
  it('starts reconciliation after switching from REAL to SIMULATION even when saved default is REAL', () => {
    const engine = new ExecutionEngine()
    const savedDefaultMode = 'REAL' as const
    engine.setMode(savedDefaultMode)
    expect(shouldRunSimulationReconciliation(engine.getMode(), 'betdex')).toBe(false)

    engine.setMode('SIMULATION')
    expect(shouldRunSimulationReconciliation(engine.getMode(), 'betdex')).toBe(true)
  })

  it('stops reconciliation after switching from SIMULATION to REAL', () => {
    const engine = new ExecutionEngine()
    engine.setMode('SIMULATION')
    expect(shouldRunSimulationReconciliation(engine.getMode(), 'betdex')).toBe(true)

    engine.setMode('REAL')
    expect(shouldRunSimulationReconciliation(engine.getMode(), 'betdex')).toBe(false)
  })

  it('does not reconcile without an active bookmaker, even in SIMULATION', () => {
    const engine = new ExecutionEngine()
    engine.setMode('SIMULATION')
    expect(shouldRunSimulationReconciliation(engine.getMode(), null)).toBe(false)
  })
})
