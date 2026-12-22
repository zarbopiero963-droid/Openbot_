import { closeSync, existsSync, openSync, readFileSync, readSync, renameSync, rmSync, statSync, writeFileSync } from 'fs'
import { safeStorage } from 'electron'
import { logger } from '@logging/index'
import type { CredentialState, CredentialStatus } from '@bolt-types/index'
import { redactError, registerSecret } from './redact'

/** Linux backends that keep the key in the system keyring. Anything else, unknown names included, is refused. */
const PROTECTED_LINUX_BACKENDS = new Set(['gnome_libsecret', 'kwallet', 'kwallet5', 'kwallet6'])
/** Linux: first bytes of data encrypted with the fixed, public password of the `basic_text` backend. */
const WEAK_LINUX_PREFIX = 'v10'

export const SAFE_PROCEDURE =
  'Use um chaveiro do sistema (GNOME Keyring/Secret Service ou KWallet) ou, em servidor sem interface, forneça a credencial ao iniciar (docs/CREDENCIAIS.md).'

export interface StorageBackend {
  name: string
  protected: boolean
}

export function storageBackend(): StorageBackend {
  try {
    if (process.platform === 'linux') {
      const name = safeStorage.getSelectedStorageBackend()
      return { name, protected: PROTECTED_LINUX_BACKENDS.has(name) && safeStorage.isEncryptionAvailable() }
    }
    const name = process.platform === 'win32' ? 'dpapi' : process.platform === 'darwin' ? 'keychain' : 'unknown'
    return { name, protected: name !== 'unknown' && safeStorage.isEncryptionAvailable() }
  } catch {
    return { name: 'unknown', protected: false }
  }
}

export interface SaveResult {
  ok: boolean
  /** False: kept only in memory, until OpenBot is closed. */
  persisted: boolean
  error?: string
  notice?: string
}

const slots = new Set<SecretSlot>()

/** RC-C04: makes every credential that can be read known to the redaction, before old texts are cleaned. */
export function registerStoredSecrets(): void {
  for (const slot of slots) slot.read()
}

/**
 * RC-B06: one credential. Sources, in order: supplied at start-up by the operator, typed in this session
 * and not storable, encrypted file. There is no fallback to an unprotected file.
 */
export class SecretSlot {
  private filePath: string | null = null
  private memory: string | null = null
  private runtimeRemoved = false
  private undo: (() => void) | null = null

  constructor(
    readonly label: string,
    private readonly runtime: () => string | null = () => null
  ) {
    slots.add(this)
  }

  initialize(filePath: string): void {
    if (this.filePath === filePath) return
    this.filePath = filePath
    this.memory = null
    this.undo = null
  }

  private runtimeValue(): string | null {
    return this.runtimeRemoved ? null : this.runtime()
  }

  private hasFile(): boolean {
    return this.filePath !== null && existsSync(this.filePath)
  }

  /** Reads the format marker only, never the content. */
  private hasWeakFile(): boolean {
    if (process.platform !== 'linux' || !this.filePath) return false
    const file = openSync(this.filePath, 'r')
    try {
      const marker = Buffer.alloc(WEAK_LINUX_PREFIX.length)
      readSync(file, marker, 0, marker.length, 0)
      return marker.toString('latin1') === WEAK_LINUX_PREFIX
    } finally {
      closeSync(file)
    }
  }

  state(): CredentialState {
    if (this.runtimeValue() !== null) return 'runtime'
    if (this.memory !== null) return 'memory'
    if (!this.hasFile()) return 'none'
    try {
      return storageBackend().protected && !this.hasWeakFile() ? 'stored' : 'blocked'
    } catch {
      return 'blocked'
    }
  }

  /** A blocked credential is not available. */
  isAvailable(): boolean {
    const state = this.state()
    return state !== 'none' && state !== 'blocked'
  }

  read(): string | null {
    const state = this.state()
    if (state === 'runtime' || state === 'memory') {
      const value = state === 'runtime' ? this.runtimeValue() : this.memory
      registerSecret(value)
      return value
    }
    if (state !== 'stored' || !this.filePath) return null
    try {
      const value = safeStorage.decryptString(readFileSync(this.filePath))
      registerSecret(value)
      return value
    } catch {
      logger.error(`Falha ao ler a credencial: ${this.label}`, 'Secrets')
      return null
    }
  }

  save(value: string): SaveResult {
    if (!this.filePath) throw new Error(`Armazenamento não inicializado: ${this.label}`)
    registerSecret(value)
    if (this.runtimeValue() !== null) {
      return { ok: false, persisted: false, error: `${this.label}: credencial fornecida pelo ambiente. Altere-a na configuração do serviço.` }
    }
    const filePath = this.filePath
    const previousMemory = this.memory
    const backend = storageBackend()
    if (backend.protected) {
      const temporaryPath = `${filePath}.tmp`
      try {
        const encrypted = safeStorage.encryptString(value)
        if (process.platform === 'linux' && encrypted.toString('latin1', 0, WEAK_LINUX_PREFIX.length) === WEAK_LINUX_PREFIX) {
          throw new Error('o sistema devolveu dados sem proteção real')
        }
        const previousFile = this.hasFile() ? readFileSync(filePath) : null
        const write = (data: Buffer): void => {
          rmSync(temporaryPath, { force: true })
          writeFileSync(temporaryPath, data, { mode: 0o600, flag: 'wx', flush: true })
          renameSync(temporaryPath, filePath)
        }
        write(encrypted)
        this.memory = null
        this.undo = () => {
          if (previousFile) write(previousFile)
          else rmSync(filePath, { force: true })
          this.memory = previousMemory
        }
        logger.info(`Credencial armazenada com criptografia do sistema: ${this.label}`, 'Secrets')
        return { ok: true, persisted: true }
      } catch (error) {
        rmSync(temporaryPath, { force: true })
        logger.error(`Credencial não gravada em disco: ${this.label} — ${redactError(error)}`, 'Secrets')
      }
    }
    this.memory = value
    this.undo = () => { this.memory = previousMemory }
    const notice = `Não gravada em disco: sem armazenamento seguro neste computador (${backend.name}). Vale até fechar o OpenBot. ${SAFE_PROCEDURE}`
    logger.warning(`${this.label}: ${notice}`, 'Secrets')
    return { ok: true, persisted: false, notice }
  }

  /** The credential just saved was refused by its service: back to what was there before. */
  undoSave(): void {
    this.undo?.()
    this.undo = null
  }

  /** Only on an explicit request of the user. A credential supplied by the operator comes back at the next start. */
  clear(): void {
    this.memory = null
    this.undo = null
    this.runtimeRemoved = true
    if (!this.filePath || !this.hasFile()) return
    try {
      rmSync(this.filePath)
      logger.info(`Credencial removida: ${this.label}`, 'Secrets')
    } catch {
      logger.warning(`Falha ao remover a credencial: ${this.label}`, 'Secrets')
    }
  }

  /** Existence, backend and permissions. The value is never read. */
  status(): CredentialStatus {
    const state = this.state()
    let fileMode: string | undefined
    const file = this.filePath ? statSync(this.filePath, { throwIfNoEntry: false }) : undefined
    if (file && process.platform !== 'win32') fileMode = (file.mode & 0o777).toString(8).padStart(4, '0')
    return {
      label: this.label,
      state,
      backend: storageBackend().name,
      ...(fileMode ? { fileMode } : {}),
      ...(state === 'blocked'
        ? { help: `Credencial gravada sem proteção adequada ou ilegível neste sistema: bloqueada, o arquivo não foi alterado. ${SAFE_PROCEDURE}` }
        : {})
    }
  }
}
