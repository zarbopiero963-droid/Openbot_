import { mkdirSync, readdirSync, rmSync, statSync, writeFileSync } from 'fs'
import { join } from 'path'
import type { DiagnosticSessionReport } from '@bolt-types/index'

/** RC-G03: what is kept on disk. The oldest recordings go first. */
export const MAX_RECORDING_FILES = 10
export const MAX_RECORDINGS_BYTES = 100_000_000
export const MAX_RECORDING_AGE_MS = 14 * 24 * 60 * 60_000

const RECORDING = /^network-(betfair|betional|ex96)-[\w-]*-\d{13}\.json$/
/** Files of the versions before RC-G03: deleted only when the user asks for it. */
const EARLIER_RECORDING = /^betfair-diagnostic-[\w-]*-\d{13}\.json$/

function list(directory: string, name: RegExp): Array<{ path: string; bytes: number; at: number }> {
  let names: string[]
  try {
    names = readdirSync(directory)
  } catch {
    return []
  }
  return names.filter((file) => name.test(file)).flatMap((file) => {
    const path = join(directory, file)
    const info = statSync(path, { throwIfNoEntry: false })
    return info?.isFile() ? [{ path, bytes: info.size, at: Number(/(\d{13})\.json$/.exec(file)![1]) }] : []
  })
}

export function saveRecording(directory: string, report: DiagnosticSessionReport, now = Date.now()): string {
  mkdirSync(directory, { recursive: true, mode: 0o700 })
  const label = (report.label ?? '').normalize('NFKD').replace(/[^\w-]+/g, '_').slice(0, 40)
  const path = join(directory, `network-${report.house}-${label}-${now}.json`)
  writeFileSync(path, JSON.stringify(report, null, 2), { encoding: 'utf8', mode: 0o600, flag: 'wx' })
  removeOldRecordings(directory, now)
  return path
}

/** Returns how many it deleted. A file that cannot be deleted now is tried again the next time. */
export function removeOldRecordings(directory: string, now = Date.now()): number {
  let bytes = 0
  let deleted = 0
  for (const [index, file] of list(directory, RECORDING).sort((a, b) => b.at - a.at).entries()) {
    bytes += file.bytes
    // The one just saved always stays.
    const keep = now - file.at <= MAX_RECORDING_AGE_MS && (index === 0 || (index < MAX_RECORDING_FILES && bytes <= MAX_RECORDINGS_BYTES))
    if (keep) continue
    try {
      rmSync(file.path)
      deleted++
    } catch { /* in use */ }
  }
  return deleted
}

/** Asked by the user: every recording on disk. The first error is thrown, after trying them all. */
export function deleteAllRecordings(directory: string): number {
  const errors: unknown[] = []
  const files = [...list(directory, RECORDING), ...list(directory, EARLIER_RECORDING)]
  for (const file of files) {
    try { rmSync(file.path) } catch (error) { errors.push(error) }
  }
  if (errors.length > 0) throw errors[0]
  return files.length
}
