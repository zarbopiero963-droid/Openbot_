import type { OperationMode } from '../types/index'

export type ReconciliationTimer = ReturnType<typeof setTimeout>

export class SimulationReconciliationScheduler {
  private timer: ReconciliationTimer | null = null
  private active = false
  private generation = 0

  constructor(
    private readonly isAllowed: () => boolean,
    private readonly reconcile: () => Promise<void>,
    private readonly onError: (error: unknown) => void = () => undefined,
    private readonly intervalMs = 15000,
    private readonly schedule: (callback: () => void, delay: number) => ReconciliationTimer = setTimeout,
    private readonly cancel: (timer: ReconciliationTimer) => void = clearTimeout
  ) {}

  isRunning(): boolean {
    return this.active
  }

  start(): void {
    if (this.active) return
    this.active = true
    const generation = ++this.generation
    void this.run(generation)
  }

  stop(): void {
    this.active = false
    this.generation++
    if (this.timer !== null) this.cancel(this.timer)
    this.timer = null
  }

  private async run(generation: number): Promise<void> {
    if (!this.isCurrent(generation)) return
    try {
      if (this.isAllowed()) await this.reconcile()
    } catch (error) {
      this.onError(error)
    } finally {
      if (this.isCurrent(generation)) {
        this.timer = this.schedule(() => {
          this.timer = null
          void this.run(generation)
        }, this.intervalMs)
      }
    }
  }

  private isCurrent(generation: number): boolean {
    return this.active && this.generation === generation
  }
}
