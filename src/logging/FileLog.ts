import { appendFileSync, existsSync, mkdirSync, rmSync, statSync } from 'fs'
import { join } from 'path'
import { renameWithRetry } from '../storage/renameWithRetry'

/** Thresholds approved by the owner on 20/12/2026: at most 5 files, 10 MB each, 50 MB in all. */
export const MAX_LOG_FILES = 5
export const MAX_LOG_BYTES = 10_000_000
const MAX_LINE_LENGTH = 32 * 1024
const RETRY_AFTER_MS = 60_000

/**
 * RC-C04: the log on disk. `openbot.log` is the current file, `openbot.1.log` the most recent of the older ones.
 * One process writes (single instance). Never throws: a full disk must not stop the bot, nor an order in progress.
 */
export class FileLog {
  private size: number | null = null
  private failedAt: number | null = null

  constructor(
    readonly directory: string,
    private readonly now: () => number = Date.now
  ) {}

  private path(index: number): string {
    return join(this.directory, index === 0 ? 'openbot.log' : `openbot.${index}.log`)
  }

  write(line: string): void {
    if (this.failedAt !== null && this.now() - this.failedAt < RETRY_AFTER_MS) return
    try {
      const data = Buffer.from(`${line.length > MAX_LINE_LENGTH ? `${line.slice(0, MAX_LINE_LENGTH)}…` : line}\n`, 'utf8')
      if (this.size === null) {
        mkdirSync(this.directory, { recursive: true, mode: 0o700 })
        this.size = statSync(this.path(0), { throwIfNoEntry: false })?.size ?? 0
      }
      if (this.size + data.length > MAX_LOG_BYTES) this.rotate()
      appendFileSync(this.path(0), data, { mode: 0o600 })
      this.size += data.length
      this.failedAt = null
    } catch (error) {
      // Not through the logger: it would come back here.
      if (this.failedAt === null) console.error(`Log em arquivo indisponível: ${error instanceof Error ? error.message : String(error)}`)
      this.failedAt = this.now()
      this.size = null
    }
  }

  private rotate(): void {
    // Up to the first free number: a rotation stopped by a file in use (Windows) goes on from there, and deletes nothing more.
    let free = 1
    while (free < MAX_LOG_FILES - 1 && existsSync(this.path(free))) free++
    rmSync(this.path(free), { force: true })
    for (let index = free - 1; index >= 0; index--) renameWithRetry(this.path(index), this.path(index + 1))
    this.size = 0
  }
}
