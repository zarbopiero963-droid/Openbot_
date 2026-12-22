import type { LogEntry, LogLevel } from '@bolt-types/index'
import { redact } from '../secrets/redact'
import { FileLog } from './FileLog'

export interface LogOptions {
  strategyId?: string
}

const LEVEL_PRIORITY: Record<LogLevel, number> = {
  DEBUG: 0,
  INFO: 1,
  WARNING: 2,
  ERROR: 3
}

/** RC-B06: same redaction for logs, diagnostics and reports (src/secrets/redact.ts). */
export const maskSensitiveData = redact

type LogListener = (entry: LogEntry) => void

export class Logger {
  private listeners: LogListener[] = []
  private minLevel: LogLevel = 'INFO'
  private history: LogEntry[] = []
  private maxHistory = 1000
  private file: FileLog | null = null

  setMinLevel(level: LogLevel): void {
    this.minLevel = level
  }

  subscribe(listener: LogListener): () => void {
    this.listeners.push(listener)
    return () => {
      this.listeners = this.listeners.filter((l) => l !== listener)
    }
  }

  /** RC-C04: from now on every line also goes to a file, starting with the ones already written. */
  writeTo(directory: string): void {
    this.file = new FileLog(directory)
    for (const entry of this.history) this.writeLine(entry)
  }

  getDirectory(): string | null {
    return this.file?.directory ?? null
  }

  /** One line for each entry, whatever the message holds: a message cannot imitate another entry. */
  private writeLine(entry: LogEntry): void {
    const text = `${entry.timestamp} ${entry.level} ${entry.context ? `[${entry.context}] ` : ''}${entry.message}`
    this.file?.write(text.replace(/\\/g, '\\\\').replace(/\r/g, '\\r').replace(/\n/g, '\\n'))
  }

  getHistory(): LogEntry[] {
    return [...this.history]
  }

  private emit(
    level: LogLevel,
    message: string,
    context?: string,
    options?: LogOptions
  ): LogEntry {
    const safeMessage = redact(message)
    const entry: LogEntry = {
      id: crypto.randomUUID(),
      timestamp: new Date().toISOString(),
      level,
      message: safeMessage,
      context: context === undefined ? undefined : redact(context),
      strategyId: options?.strategyId
    }
    if (LEVEL_PRIORITY[level] < LEVEL_PRIORITY[this.minLevel]) return entry

    this.history.push(entry)
    if (this.history.length > this.maxHistory) {
      this.history = this.history.slice(-this.maxHistory)
    }

    this.writeLine(entry)
    const prefix = entry.context ? `[${entry.context}]` : ''
    const consoleFn =
      level === 'ERROR' ? console.error : level === 'WARNING' ? console.warn : console.log
    consoleFn(`${entry.timestamp} ${level} ${prefix} ${safeMessage}`)

    for (const listener of this.listeners) {
      listener(entry)
    }

    return entry
  }

  debug(message: string, context?: string, options?: LogOptions): LogEntry {
    return this.emit('DEBUG', message, context, options)
  }

  info(message: string, context?: string, options?: LogOptions): LogEntry {
    return this.emit('INFO', message, context, options)
  }

  warning(message: string, context?: string, options?: LogOptions): LogEntry {
    return this.emit('WARNING', message, context, options)
  }

  error(message: string, context?: string, options?: LogOptions): LogEntry {
    return this.emit('ERROR', message, context, options)
  }
}

export function formatEventLogPrefix(eventName?: string, eventId?: string): string {
  const name = eventName?.trim()
  if (name) return `${name} — `
  if (eventId) return `evento ${eventId} — `
  return ''
}

export const logger = new Logger()
