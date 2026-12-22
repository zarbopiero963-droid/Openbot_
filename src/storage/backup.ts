import { createHash } from 'crypto'
import { existsSync, mkdirSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from 'fs'
import { basename, dirname, join } from 'path'
import type { BackupInfo, BackupKind } from '@bolt-types/index'
import { renameWithRetry } from './renameWithRetry'

/** RC-C04: copies of the database, in `backups` next to it. Only the older automatic ones are ever deleted. */
export const AUTO_BACKUP_EVERY_MS = 24 * 60 * 60 * 1000
export const AUTO_BACKUPS_KEPT = 7

const NAME = /^openbot-(\d{4}-\d{2}-\d{2})T(\d{2})-(\d{2})-(\d{2})-(\d{3})Z-(manual|auto|pre-restore|rescue)\.db$/

export function backupDirectory(dbPath: string): string {
  return join(dirname(dbPath), 'backups')
}

export function sha256(bytes: Uint8Array): string {
  return createHash('sha256').update(bytes).digest('hex')
}

/** Newest first. The copies made before a change of version (`openbot.db.pre-025.bak`) are listed too. */
export function listBackups(dbPath: string): BackupInfo[] {
  const found: BackupInfo[] = []
  const add = (directory: string, read: (name: string) => { kind: BackupKind; createdAt?: string } | null): void => {
    if (!existsSync(directory)) return
    for (const name of readdirSync(directory)) {
      const known = read(name)
      const file = known ? statSync(join(directory, name), { throwIfNoEntry: false }) : undefined
      if (known && file?.isFile()) found.push({ name, kind: known.kind, size: file.size, createdAt: known.createdAt ?? file.mtime.toISOString() })
    }
  }
  add(backupDirectory(dbPath), (name) => {
    const part = NAME.exec(name)
    return part && { kind: part[6] as BackupKind, createdAt: `${part[1]}T${part[2]}:${part[3]}:${part[4]}.${part[5]}Z` }
  })
  const prefix = `${basename(dbPath)}.pre-`
  add(dirname(dbPath), (name) => (name.startsWith(prefix) && name.endsWith('.bak') ? { kind: 'migration' } : null))
  return found.sort((a, b) => b.createdAt.localeCompare(a.createdAt) || b.name.localeCompare(a.name))
}

/** Only a name of the list is accepted, so never another file of the computer. */
export function readBackup(dbPath: string, name: string): Buffer {
  const info = listBackups(dbPath).find((item) => item.name === name)
  if (!info) throw new Error('Cópia de segurança não encontrada')
  return readFileSync(join(info.kind === 'migration' ? dirname(dbPath) : backupDirectory(dbPath), info.name))
}

/** Writes the whole file under a temporary name, then gives it its own: never half a file under `path`. */
export function replaceFile(path: string, bytes: Uint8Array): void {
  const temporaryPath = `${path}.${process.pid}.${Date.now()}.tmp`
  try {
    writeFileSync(temporaryPath, bytes, { mode: 0o600, flush: true })
    renameWithRetry(temporaryPath, path)
  } catch (error) {
    rmSync(temporaryPath, { force: true })
    throw error
  }
  if (!readFileSync(path).equals(bytes)) throw new Error(`O arquivo gravado não corresponde ao original: ${basename(path)}`)
}

export function writeBackup(dbPath: string, kind: Exclude<BackupKind, 'migration'>, bytes: Uint8Array): BackupInfo {
  const directory = backupDirectory(dbPath)
  mkdirSync(directory, { recursive: true, mode: 0o700 })
  for (let time = Date.now(); ; time++) {
    const createdAt = new Date(time).toISOString()
    const name = `openbot-${createdAt.replace(/[:.]/g, '-')}-${kind}.db`
    if (existsSync(join(directory, name))) continue
    replaceFile(join(directory, name), bytes)
    return { name, kind, size: bytes.length, createdAt }
  }
}

/** Without those dated in the future (the clock was wrong): they neither replace a copy of today nor push out a good one. */
export function pastAutoBackups(dbPath: string): BackupInfo[] {
  return listBackups(dbPath).filter((item) => item.kind === 'auto' && Date.parse(item.createdAt) <= Date.now())
}

export function pruneAutoBackups(dbPath: string): void {
  for (const old of pastAutoBackups(dbPath).slice(AUTO_BACKUPS_KEPT)) {
    rmSync(join(backupDirectory(dbPath), old.name), { force: true })
  }
}

/** Asked by the operator with the application open, done at the next start before the database is opened. */
export interface RestoreRequest {
  name: string
  sha256: string
}

function requestPath(dbPath: string): string {
  return `${dbPath}.restore-request.json`
}

export function writeRestoreRequest(dbPath: string, request: RestoreRequest): void {
  replaceFile(requestPath(dbPath), Buffer.from(JSON.stringify(request)))
}

export function readRestoreRequest(dbPath: string): RestoreRequest | null {
  if (!existsSync(requestPath(dbPath))) return null
  try {
    const value = JSON.parse(readFileSync(requestPath(dbPath), 'utf8')) as Partial<RestoreRequest> | null
    return { name: String(value?.name ?? ''), sha256: String(value?.sha256 ?? '') }
  } catch {
    return { name: '', sha256: '' }
  }
}

export function removeRestoreRequest(dbPath: string): void {
  rmSync(requestPath(dbPath), { force: true })
}
