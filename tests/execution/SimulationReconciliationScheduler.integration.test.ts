import { afterEach, describe, expect, it, vi } from 'vitest'
import { SimulationReconciliationScheduler } from '../../src/execution/SimulationReconciliationScheduler'

describe('SimulationReconciliationScheduler integration', () => {
  afterEach(() => {
    vi.useRealTimers()
  })

  it('starts an immediate reconciliation and schedules the next 15-second cycle', async () => {
    vi.useFakeTimers()
    const reconcile = vi.fn(async () => undefined)
    const scheduler = new SimulationReconciliationScheduler(() => true, reconcile)

    scheduler.start()
    await vi.waitFor(() => expect(reconcile).toHaveBeenCalledTimes(1))
    expect(scheduler.isRunning()).toBe(true)

    await vi.advanceTimersByTimeAsync(15000)
    expect(reconcile).toHaveBeenCalledTimes(2)
    scheduler.stop()
  })

  it('stops future cycles when the runtime mode changes from SIMULATION to REAL', async () => {
    vi.useFakeTimers()
    let runtimeMode: 'REAL' | 'SIMULATION' = 'SIMULATION'
    const reconcile = vi.fn(async () => undefined)
    const scheduler = new SimulationReconciliationScheduler(
      () => runtimeMode === 'SIMULATION',
      reconcile
    )

    scheduler.start()
    await vi.waitFor(() => expect(reconcile).toHaveBeenCalledTimes(1))
    runtimeMode = 'REAL'
    scheduler.stop() // AppOrchestrator.setOperationMode(REAL)
    await vi.advanceTimersByTimeAsync(15000)

    expect(reconcile).toHaveBeenCalledTimes(1)
    expect(scheduler.isRunning()).toBe(false)
    expect(vi.getTimerCount()).toBe(0)
  })

  it('does not reconcile when no bookmaker is selected', async () => {
    vi.useFakeTimers()
    let hasBookmaker = false
    const reconcile = vi.fn(async () => undefined)
    const scheduler = new SimulationReconciliationScheduler(
      () => hasBookmaker,
      reconcile
    )

    scheduler.start()
    await Promise.resolve()
    expect(reconcile).not.toHaveBeenCalled()

    hasBookmaker = true
    await vi.advanceTimersByTimeAsync(15000)
    expect(reconcile).toHaveBeenCalledTimes(1)
    scheduler.stop()
  })

  it('ignores a callback that was already queued before switching to REAL', async () => {
    const queued: Array<() => void> = []
    const reconcile = vi.fn(async () => undefined)
    const scheduler = new SimulationReconciliationScheduler(
      () => true,
      reconcile,
      () => undefined,
      15000,
      (callback) => {
        queued.push(callback)
        return callback as unknown as ReturnType<typeof setTimeout>
      },
      () => undefined
    )

    scheduler.start()
    await Promise.resolve()
    await Promise.resolve()
    expect(queued).toHaveLength(1)

    scheduler.stop()
    queued[0]()
    await Promise.resolve()
    expect(reconcile).toHaveBeenCalledTimes(1)
    expect(scheduler.isRunning()).toBe(false)
  })

  it('cancels the timer on application shutdown and does not restart', async () => {
    vi.useFakeTimers()
    const reconcile = vi.fn(async () => undefined)
    const scheduler = new SimulationReconciliationScheduler(() => true, reconcile)

    scheduler.start()
    await vi.waitFor(() => expect(reconcile).toHaveBeenCalledTimes(1))
    scheduler.stop() // AppOrchestrator.shutdown()
    await vi.advanceTimersByTimeAsync(30000)

    expect(reconcile).toHaveBeenCalledTimes(1)
    expect(scheduler.isRunning()).toBe(false)
    expect(vi.getTimerCount()).toBe(0)
  })
})
