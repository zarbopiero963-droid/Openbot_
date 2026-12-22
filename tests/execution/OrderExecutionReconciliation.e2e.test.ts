import { afterEach, describe, expect, it, vi } from 'vitest'

vi.mock('@api/activeProvider', () => ({ getActiveBookmaker: () => 'betfair' }))
vi.mock('@telegram/index', () => ({ telegramNotifier: { notifyBetPlaced: vi.fn() } }))
vi.mock('@logging/index', () => ({ logger: { info: vi.fn(), warning: vi.fn(), debug: vi.fn(), error: vi.fn() } }))
import { mkdtempSync, rmSync } from 'fs'
import { tmpdir } from 'os'
import { join } from 'path'
import { spawn, spawnSync } from 'child_process'
import type { BettingProvider, Signal } from '@bolt-types/index'
import { StorageManager } from '@storage/index'
import { ExecutionEngine } from '../../src/execution/ExecutionEngine'
import { OrderReconciliationService } from '../../src/execution/OrderReconciliationService'
import { StorageBackedSimulationProvider } from '../../src/execution/SimulationOrderAdapter'

// RC-N03 (Issue #16, signature S1): these tests start separate vitest processes (spawnSync children
// have a 30 s timeout; spawn children are bounded by this test timeout). The default 5 s test timeout is shorter than the child timeout and was
// exceeded on a loaded Windows runner (run 49818264509: 6876 ms, TestTimeoutError at :181 — the
// test was stopped by the runner's timeout, not by an assertion). The test timeout must exceed the
// child timeout; assertions are unchanged.
const CHILD_PROCESS_TEST_TIMEOUT_MS = 60_000

let activeStorage: StorageManager | undefined
let activeDir: string | undefined

afterEach(async () => {
  if (activeStorage) await activeStorage.close()
  activeStorage = undefined
  if (activeDir) rmSync(activeDir, { recursive: true, force: true })
  activeDir = undefined
})

const marketDataSource = {
  async getMarketData(marketId: string) {
    return { id: marketId, eventId: 'e2e-event', name: 'Match Odds', type: 'MATCH_ODDS', status: 'OPEN', capturedAt: new Date().toISOString(),
      selections: [{ id: 'home', name: 'Home', backOdds: 2, backAvailable: 5, layOdds: 2.02, layAvailable: 5 }] }
  }
}

const signal: Signal = {
  strategyId: 'e2e-strategy', strategyName: 'E2E SIM', gameId: 'e2e-event', eventId: 'e2e-event',
  marketId: 'e2e-market', marketName: 'Match Odds', selectionId: 'home', selectionName: 'Home',
  side: 'BACK', odds: 2, orderOdds: 2, stake: 5, timestamp: '2026-12-15T10:00:00.000Z', reason: 'E2E timeout recovery'
}

class TimeoutAfterPersistSimulationProvider extends StorageBackedSimulationProvider {
  placeCalls = 0

  override async placeSimulatedOrder(...args: Parameters<StorageBackedSimulationProvider['placeSimulatedOrder']>) {
    this.placeCalls++
    const result = await super.placeSimulatedOrder(...args)
    throw new Error(`simulated timeout after provider persisted ${result.betId}`)
  }
}

describe('Order lifecycle E2E — simulation timeout and restart reconciliation', () => {
  it('persists client reference before simulated placement and recovers after storage/process restart without placing twice', async () => {
    activeDir = mkdtempSync(join(tmpdir(), 'openbot-order-e2e-'))
    activeStorage = new StorageManager()
    activeStorage.setBookmaker('betfair')
    expect((await activeStorage.initialize(activeDir)).initialized).toBe(true)

    const engine = new ExecutionEngine()
    engine.setMode('SIMULATION')
    const simulatedProvider = new TimeoutAfterPersistSimulationProvider(activeStorage)
    engine.setSimulationAdapterFactory(() => simulatedProvider)

    const exchangeProvider = { ...marketDataSource, placeBet: vi.fn() } as unknown as BettingProvider
    const result = await engine.execute(signal, exchangeProvider, activeStorage, 'Home v Away', 'Match Odds')
    expect(exchangeProvider.placeBet).not.toHaveBeenCalled()
    expect(result).toMatchObject({ success: false, status: 'UNKNOWN' })
    expect(simulatedProvider.placeCalls).toBe(1)

    const uncertain = await activeStorage.getOrdersAwaitingReconciliation('SIMULATION')
    expect(uncertain).toHaveLength(1)
    expect(uncertain[0]).toMatchObject({ status: 'UNKNOWN', mode: 'SIMULATION' })
    expect(uncertain[0].clientReference).toMatch(/^sim-/)
    expect(uncertain[0].externalBetId).toBeUndefined()
    const stableReference = uncertain[0].clientReference!

    // Close the parent process database connection, then launch a fresh Node process
    // which reopens the same SQLite file and runs the read-only reconciliation service.
    await activeStorage.close()
    const child = spawnSync(process.execPath, [
      join(process.cwd(), 'tests/helpers/run-typescript-child.mjs'),
      '--config', join(process.cwd(), 'vitest.config.ts'),
      join(process.cwd(), 'tests/helpers/reconcile-simulation-child.ts'),
      activeDir
    ], { cwd: process.cwd(), encoding: 'utf8', timeout: 30000 })
    expect(child.status, child.stderr || child.stdout).toBe(0)
    const childOutput = child.stdout.trim().split('\n').at(-1) ?? '{}'
    const report = JSON.parse(childOutput) as { scanned: number; reconciled: number; unresolved: number; outcomes: Array<{ outcome: string }> }
    expect(report).toMatchObject({ scanned: 1, reconciled: 1, unresolved: 0 })
    expect(report.outcomes[0].outcome).toBe('reconciled')

    activeStorage = new StorageManager()
    activeStorage.setBookmaker('betfair')
    expect((await activeStorage.initialize(activeDir)).initialized).toBe(true)
    const recovered = await activeStorage.getBets({ mode: 'SIMULATION' })
    expect(recovered).toHaveLength(1)
    expect(recovered[0]).toMatchObject({
      status: 'ACCEPTED', clientReference: stableReference,
      externalBetId: expect.stringMatching(/^sim-order-/)
    })

    const restartedProvider = new StorageBackedSimulationProvider(activeStorage)
    const secondPass = await new OrderReconciliationService().reconcile(
      activeStorage, restartedProvider, 'SIMULATION', restartedProvider.accountKey
    )
    expect(secondPass.scanned).toBe(0)
    expect(secondPass.reconciled).toBe(0)
    expect(simulatedProvider.placeCalls).toBe(1)
  }, CHILD_PROCESS_TEST_TIMEOUT_MS)


  it('stores only matched exposure for a partial SIM fill and cancels the unmatched remainder safely', async () => {
    activeDir = mkdtempSync(join(tmpdir(), 'openbot-partial-fill-e2e-'))
    activeStorage = new StorageManager()
    activeStorage.setBookmaker('betfair')
    expect((await activeStorage.initialize(activeDir)).initialized).toBe(true)

    const engine = new ExecutionEngine()
    engine.setMode('SIMULATION')
    const provider = {
      async getMarketData(marketId: string) {
        return { id: marketId, eventId: signal.eventId, name: 'Match Odds', type: 'MATCH_ODDS', status: 'OPEN', capturedAt: new Date().toISOString(),
          selections: [{ id: signal.selectionId, name: signal.selectionName, backOdds: 2, backAvailable: 2, layOdds: 2.02, layAvailable: 5 }] }
      },
      placeBet: vi.fn()
    } as unknown as BettingProvider

    const result = await engine.execute(signal, provider, activeStorage, 'Home v Away', 'Match Odds')
    expect(result).toMatchObject({ success: true, status: 'UNMATCHED', matchedStake: 2, matchedOdds: 2 })
    expect(provider.placeBet).not.toHaveBeenCalled()
    const savedBet = (await activeStorage.getBets({ mode: 'SIMULATION' }))[0]
    expect(savedBet).toMatchObject({ status: 'UNMATCHED', stake: 2, odds: 2 })
    const ledger = await activeStorage.findSimulatedProviderOrdersByReference(savedBet.clientReference!)
    expect(ledger[0].execution).toMatchObject({ requestedStake: 5, matchedStake: 2, remainingStake: 3 })

    expect(await engine.cancelSimulationOrder(result.betId!, activeStorage)).toBe(true)
    const afterCancel = (await activeStorage.getBets({ mode: 'SIMULATION' }))[0]
    expect(afterCancel).toMatchObject({ status: 'ACCEPTED', stake: 2, odds: 2 })
    expect((await activeStorage.findSimulatedProviderOrdersByReference(savedBet.clientReference!))[0].status).toBe('ACCEPTED')
  })

  it('serializes two concurrent execute calls for the same order identity before storage lookup', async () => {
    activeDir = mkdtempSync(join(tmpdir(), 'openbot-order-concurrency-'))
    activeStorage = new StorageManager()
    activeStorage.setBookmaker('betfair')
    expect((await activeStorage.initialize(activeDir)).initialized).toBe(true)

    const originalLookup = activeStorage.getBetByDuplicationKey.bind(activeStorage)
    let lookupCalls = 0
    activeStorage.getBetByDuplicationKey = async (...args: Parameters<StorageManager['getBetByDuplicationKey']>) => {
      lookupCalls++
      await new Promise((resolve) => setTimeout(resolve, 20))
      return originalLookup(...args)
    }

    class CountingPaperProvider extends StorageBackedSimulationProvider {
      placeCalls = 0
      override async placeSimulatedOrder(...args: Parameters<StorageBackedSimulationProvider['placeSimulatedOrder']>) {
        this.placeCalls++
        return super.placeSimulatedOrder(...args)
      }
    }

    const engine = new ExecutionEngine()
    engine.setMode('SIMULATION')
    const paper = new CountingPaperProvider(activeStorage)
    engine.setSimulationAdapterFactory(() => paper)
    const exchangeProvider = { ...marketDataSource, placeBet: vi.fn() } as unknown as BettingProvider

    const results = await Promise.all([
      engine.execute(signal, exchangeProvider, activeStorage, 'Home v Away', 'Match Odds'),
      engine.execute(signal, exchangeProvider, activeStorage, 'Home v Away', 'Match Odds')
    ])

    expect(results.filter((result) => result.success)).toHaveLength(1)
    expect(results.filter((result) => result.status === 'REJECTED')).toHaveLength(1)
    expect(lookupCalls).toBe(2)
    expect(paper.placeCalls).toBe(1)
    expect(exchangeProvider.placeBet).not.toHaveBeenCalled()
    expect(await activeStorage.getBets({ mode: 'SIMULATION' })).toHaveLength(1)
  })


  it('recovers after an abrupt process crash before provider submission without retrying the placement', async () => {
    activeDir = mkdtempSync(join(tmpdir(), 'openbot-crash-before-submit-'))
    activeStorage = new StorageManager()
    activeStorage.setBookmaker('betfair')
    expect((await activeStorage.initialize(activeDir)).initialized).toBe(true)
    const pendingBet = {
      id: 'crash-before-submit', strategyId: 'crash-strategy', strategyName: 'Crash SIM',
      eventId: 'crash-event', eventName: 'Home v Away', marketId: 'crash-market', marketName: 'Match Odds',
      selectionId: 'home', selectionName: 'Home', side: 'BACK' as const, odds: 2, stake: 5,
      status: 'PENDING' as const, mode: 'SIMULATION' as const, placedAt: new Date().toISOString(),
      clientReference: 'sim-crash-before-submit'
    }
    await activeStorage.saveBet(pendingBet, JSON.stringify(['crash-strategy', 'crash-event', 'crash-market', 'home', 'BACK']))
    await activeStorage.close()

    const child = spawnSync(process.execPath, [
      join(process.cwd(), 'tests/helpers/run-typescript-child.mjs'), '--config', join(process.cwd(), 'vitest.config.ts'),
      join(process.cwd(), 'tests/helpers/crash-during-simulated-order-child.ts'), activeDir, 'before-submit'
    ], { cwd: process.cwd(), encoding: 'utf8', timeout: 30000 })
    expect(child.status).toBe(72)
    expect(child.stdout).toContain('CRASH_BEFORE_PROVIDER_SUBMIT')

    activeStorage = new StorageManager()
    activeStorage.setBookmaker('betfair')
    expect((await activeStorage.initialize(activeDir)).initialized).toBe(true)
    const provider = new StorageBackedSimulationProvider(activeStorage)
    const report = await new OrderReconciliationService().reconcile(activeStorage, provider, 'SIMULATION', provider.accountKey)
    expect(report).toMatchObject({ scanned: 1, reconciled: 0, unresolved: 1 })
    expect(report.outcomes[0].outcome).toBe('not-found')
    expect((await activeStorage.getBets({ mode: 'SIMULATION' }))[0].status).toBe('PENDING')
    expect(await activeStorage.findSimulatedProviderOrdersByReference('sim-crash-before-submit')).toHaveLength(0)
  }, CHILD_PROCESS_TEST_TIMEOUT_MS)

  it('recovers after an abrupt process crash after provider persistence but before local status update', async () => {
    activeDir = mkdtempSync(join(tmpdir(), 'openbot-crash-after-provider-'))
    activeStorage = new StorageManager()
    activeStorage.setBookmaker('betfair')
    expect((await activeStorage.initialize(activeDir)).initialized).toBe(true)
    const pendingBet = {
      id: 'crash-after-provider', strategyId: 'crash-strategy', strategyName: 'Crash SIM',
      eventId: 'crash-event', eventName: 'Home v Away', marketId: 'crash-market', marketName: 'Match Odds',
      selectionId: 'home', selectionName: 'Home', side: 'BACK' as const, odds: 2, stake: 5,
      status: 'PENDING' as const, mode: 'SIMULATION' as const, placedAt: new Date().toISOString(),
      clientReference: 'sim-crash-after-provider'
    }
    await activeStorage.saveBet(pendingBet, JSON.stringify(['crash-strategy', 'crash-event', 'crash-market', 'home', 'BACK']))
    await activeStorage.close()

    const child = spawnSync(process.execPath, [
      join(process.cwd(), 'tests/helpers/run-typescript-child.mjs'), '--config', join(process.cwd(), 'vitest.config.ts'),
      join(process.cwd(), 'tests/helpers/crash-during-simulated-order-child.ts'), activeDir, 'after-provider-persist'
    ], { cwd: process.cwd(), encoding: 'utf8', timeout: 30000 })
    expect(child.status).toBe(73)
    expect(child.stdout).toContain('CRASH_AFTER_PROVIDER_PERSISTED:sim-order-')

    activeStorage = new StorageManager()
    activeStorage.setBookmaker('betfair')
    expect((await activeStorage.initialize(activeDir)).initialized).toBe(true)
    const provider = new StorageBackedSimulationProvider(activeStorage)
    const report = await new OrderReconciliationService().reconcile(activeStorage, provider, 'SIMULATION', provider.accountKey)
    expect(report).toMatchObject({ scanned: 1, reconciled: 1, unresolved: 0 })
    const recovered = await activeStorage.getBets({ mode: 'SIMULATION' })
    expect(recovered).toHaveLength(1)
    expect(recovered[0]).toMatchObject({ status: 'UNMATCHED', stake: 2, odds: 2, clientReference: 'sim-crash-after-provider' })
    expect(await activeStorage.findSimulatedProviderOrdersByReference('sim-crash-after-provider')).toHaveLength(1)
    const secondPass = await new OrderReconciliationService().reconcile(activeStorage, provider, 'SIMULATION', provider.accountKey)
    expect(secondPass.scanned).toBe(0)
    expect(await activeStorage.findSimulatedProviderOrdersByReference('sim-crash-after-provider')).toHaveLength(1)
  }, CHILD_PROCESS_TEST_TIMEOUT_MS)


  it('serializes the same SIM order across two independent Node processes sharing one database', async () => {
    activeDir = mkdtempSync(join(tmpdir(), 'openbot-cross-process-order-'))
    activeStorage = new StorageManager()
    activeStorage.setBookmaker('betfair')
    expect((await activeStorage.initialize(activeDir)).initialized).toBe(true)
    await activeStorage.close()
    activeStorage = undefined

    const runChild = (action: 'execute' | 'reconcile' = 'execute') => new Promise<{ code: number | null; stdout: string; stderr: string }>((resolve, reject) => {
      const child = spawn(process.execPath, [
        join(process.cwd(), 'node_modules/vitest/vitest.mjs'), 'run',
        join(process.cwd(), 'tests/helpers/execute-simulated-order-child.test.ts'), '--reporter=dot'
      ], { cwd: process.cwd(), env: { ...process.env, OPENBOT_CROSS_PROCESS_TEST_DIR: activeDir!, OPENBOT_CROSS_PROCESS_TEST_ACTION: action }, stdio: ['ignore', 'pipe', 'pipe'] })
      let stdout = ''
      let stderr = ''
      child.stdout.setEncoding('utf8').on('data', (chunk: string) => { stdout += chunk })
      child.stderr.setEncoding('utf8').on('data', (chunk: string) => { stderr += chunk })
      child.on('error', reject)
      child.on('close', (code) => resolve({ code, stdout, stderr }))
    })

    const [first, second] = await Promise.all([runChild(), runChild()])
    expect(first.code, first.stderr || first.stdout).toBe(0)
    expect(second.code, second.stderr || second.stdout).toBe(0)
    const parseChildResult = (stdout: string) => {
      const match = stdout.match(/CROSS_PROCESS_RESULT:(\{.*\})/)
      if (!match) throw new Error(`Child did not emit a result. Output: ${stdout}`)
      return JSON.parse(match[1]) as { result: { success: boolean; status: string } }
    }
    const firstOutput = parseChildResult(first.stdout)
    const secondOutput = parseChildResult(second.stdout)
    expect([firstOutput.result, secondOutput.result].filter((result) => result.success)).toHaveLength(1)
    expect([firstOutput.result, secondOutput.result].filter((result) => result.status === 'REJECTED')).toHaveLength(1)

    activeStorage = new StorageManager()
    activeStorage.setBookmaker('betfair')
    expect((await activeStorage.initialize(activeDir)).initialized).toBe(true)
    const persisted = await activeStorage.getBets({ mode: 'SIMULATION' })
    expect(persisted).toHaveLength(1)
    expect(persisted[0]).toMatchObject({ status: 'ACCEPTED', mode: 'SIMULATION' })
    const paperOrders = await activeStorage.findSimulatedProviderOrdersByReference(persisted[0].clientReference!)
    expect(paperOrders).toHaveLength(1)
  }, CHILD_PROCESS_TEST_TIMEOUT_MS)


  it('serializes SIM reconciliation across two independent Node processes sharing one database', async () => {
    activeDir = mkdtempSync(join(tmpdir(), 'openbot-cross-process-reconcile-'))
    activeStorage = new StorageManager()
    activeStorage.setBookmaker('betfair')
    expect((await activeStorage.initialize(activeDir)).initialized).toBe(true)
    const pending = {
      id: 'cross-process-pending', strategyId: 'cross-process-strategy', strategyName: 'Cross-process SIM',
      eventId: 'cross-process-event', eventName: 'Home v Away', marketId: 'cross-process-market',
      marketName: 'Match Odds', selectionId: 'home', selectionName: 'Home', side: 'BACK' as const,
      odds: 2, stake: 5, status: 'PENDING' as const, mode: 'SIMULATION' as const,
      placedAt: new Date().toISOString(), clientReference: 'sim-cross-process-reconcile'
    }
    await activeStorage.saveBet(pending, JSON.stringify([
      pending.strategyId, pending.eventId, pending.marketId, pending.selectionId, pending.side
    ]))
    const paper = new StorageBackedSimulationProvider(activeStorage)
    await paper.placeSimulatedOrder({
      marketId: pending.marketId, selectionId: pending.selectionId, eventId: pending.eventId,
      side: pending.side, odds: pending.odds, stake: pending.stake, orderType: 'LIMIT',
      strategyId: pending.strategyId, clientReference: pending.clientReference
    }, pending, {
      async getMarketData(marketId: string) {
        return { id: marketId, eventId: pending.eventId, name: pending.marketName, type: 'MATCH_ODDS', status: 'OPEN', capturedAt: new Date().toISOString(),
          selections: [{ id: pending.selectionId, name: pending.selectionName, backOdds: 2, backAvailable: 5, layOdds: 2.02, layAvailable: 5 }] }
      }
    })
    await activeStorage.close()
    activeStorage = undefined

    const runChild = (action: 'execute' | 'reconcile' = 'execute') => new Promise<{ code: number | null; stdout: string; stderr: string }>((resolve, reject) => {
      const child = spawn(process.execPath, [
        join(process.cwd(), 'node_modules/vitest/vitest.mjs'), 'run',
        join(process.cwd(), 'tests/helpers/execute-simulated-order-child.test.ts'), '--reporter=dot'
      ], { cwd: process.cwd(), env: { ...process.env, OPENBOT_CROSS_PROCESS_TEST_DIR: activeDir!, OPENBOT_CROSS_PROCESS_TEST_ACTION: action }, stdio: ['ignore', 'pipe', 'pipe'] })
      let stdout = ''
      let stderr = ''
      child.stdout.setEncoding('utf8').on('data', (chunk: string) => { stdout += chunk })
      child.stderr.setEncoding('utf8').on('data', (chunk: string) => { stderr += chunk })
      child.on('error', reject)
      child.on('close', (code) => resolve({ code, stdout, stderr }))
    })

    const [first, second] = await Promise.all([runChild('reconcile'), runChild('reconcile')])
    expect(first.code, first.stderr || first.stdout).toBe(0)
    expect(second.code, second.stderr || second.stdout).toBe(0)
    const parseReport = (stdout: string) => {
      const match = stdout.match(/CROSS_PROCESS_RECONCILE_RESULT:(\{.*\})/)
      if (!match) throw new Error(`Child did not emit reconciliation result. Output: ${stdout}`)
      return JSON.parse(match[1]) as { report: { scanned: number; reconciled: number; unresolved: number } }
    }
    const reports = [parseReport(first.stdout), parseReport(second.stdout)]
    // Full child reports (both processes) in every message, so a CI failure is diagnosable.
    const diagnostics = JSON.stringify(reports)
    expect(reports.reduce((sum, item) => sum + item.report.reconciled, 0), diagnostics).toBe(1)
    expect(reports.reduce((sum, item) => sum + item.report.scanned, 0), diagnostics).toBe(1)
    expect(reports.every((item) => item.report.unresolved === 0), diagnostics).toBe(true)

    activeStorage = new StorageManager()
    activeStorage.setBookmaker('betfair')
    expect((await activeStorage.initialize(activeDir)).initialized).toBe(true)
    const recovered = await activeStorage.getBets({ mode: 'SIMULATION' })
    expect(recovered).toHaveLength(1)
    expect(recovered[0]).toMatchObject({ id: 'cross-process-pending', status: 'ACCEPTED' })
    expect(await activeStorage.findSimulatedProviderOrdersByReference('sim-cross-process-reconcile')).toHaveLength(1)
  }, CHILD_PROCESS_TEST_TIMEOUT_MS)

})
