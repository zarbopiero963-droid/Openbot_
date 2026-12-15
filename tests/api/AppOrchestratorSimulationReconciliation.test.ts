import { afterEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => {
  const state = { mode: 'REAL' as 'REAL' | 'SIMULATION', authorized: true }
  return {
    state,
    authManager: { isAuthorized: vi.fn(() => state.authorized) },
    executionEngine: {
      setMode: vi.fn((mode: 'REAL' | 'SIMULATION') => { state.mode = mode }),
      getMode: vi.fn(() => state.mode),
      reconcileSimulationOrders: vi.fn(async () => ({ scanned: 1, reconciled: 1, unresolved: 0 }))
    },
    logger: { info: vi.fn(), warning: vi.fn(), error: vi.fn(), debug: vi.fn(), setMinLevel: vi.fn() }
  }
})

vi.mock('@auth/index', () => ({ authManager: mocks.authManager }))
vi.mock('@execution/index', () => ({ executionEngine: mocks.executionEngine, settlementService: {}, MAGIC_UNMATCHED_REFRESH_MS: 15000 }))
vi.mock('@logging/index', () => ({ logger: mocks.logger }))
vi.mock('@config/index', () => ({
  deriveLinksEndpoint: vi.fn(() => ''), FUTODDS_UPCOMING_POLL_MS: 15000,
  getDefaultSettings: vi.fn(() => ({ defaultMode: 'REAL', logLevel: 'info' })),
  loadConfig: vi.fn(() => ({ betfairUrl: 'https://example.invalid', futoddsApiEndpoint: '' }))
}))
vi.mock('electron', () => ({
  app: { getPath: vi.fn(() => '/tmp/openbot-orchestrator-test') },
  BrowserWindow: { getAllWindows: vi.fn(() => []) },
  shell: { openExternal: vi.fn() }
}))

import { AppOrchestrator } from '../../src/api/AppOrchestrator'

afterEach(() => {
  vi.useRealTimers()
  mocks.state.mode = 'REAL'
  mocks.state.authorized = true
  mocks.executionEngine.setMode.mockClear()
  mocks.executionEngine.reconcileSimulationOrders.mockClear()
  mocks.logger.info.mockClear()
  mocks.logger.warning.mockClear()
})

describe('AppOrchestrator SIM reconciliation runtime integration', () => {
  it('starts the immediate SIM lookup and stops future cycles on SIMULATION to REAL', async () => {
    vi.useFakeTimers()
    const orchestrator = new AppOrchestrator()
    ;(orchestrator as unknown as { bookmaker: string | null }).bookmaker = 'betfair'

    orchestrator.setOperationMode('SIMULATION')
    await Promise.resolve()
    await Promise.resolve()
    expect(mocks.executionEngine.reconcileSimulationOrders).toHaveBeenCalledTimes(1)
    expect(mocks.executionEngine.getMode()).toBe('SIMULATION')

    orchestrator.setOperationMode('REAL')
    await vi.advanceTimersByTimeAsync(30000)
    expect(mocks.executionEngine.getMode()).toBe('REAL')
    expect(mocks.executionEngine.reconcileSimulationOrders).toHaveBeenCalledTimes(1)
    expect(vi.getTimerCount()).toBe(0)
  })

  it('does not start a reconciliation cycle when no bookmaker is selected', async () => {
    vi.useFakeTimers()
    const orchestrator = new AppOrchestrator()
    orchestrator.setOperationMode('SIMULATION')
    await Promise.resolve()
    await vi.advanceTimersByTimeAsync(30000)
    expect(mocks.executionEngine.reconcileSimulationOrders).not.toHaveBeenCalled()
    expect(vi.getTimerCount()).toBe(0)
  })
})
