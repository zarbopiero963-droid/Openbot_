import { existsSync, unlinkSync, writeFileSync, readFileSync } from 'fs'
import { join } from 'path'
import { safeStorage } from 'electron'
import { logger } from '@logging/index'
import { FOURCASTERS_BRANDS, FOURCASTERS_BRAND_IDS, type FourcastersBrandId } from './brands'
import type { FourcastersCredentials } from './types'

/** Usuário, senha e o último token da marca, criptografados pelo sistema operacional. */
export class FourcastersCredentialStore {
  private filePath: string | null = null
  private readonly label: string

  constructor(private readonly brand: FourcastersBrandId = 'fourcasters') {
    this.label = FOURCASTERS_BRANDS[brand].label
  }

  initialize(userDataPath: string): void {
    this.filePath = join(userDataPath, FOURCASTERS_BRANDS[this.brand].credentialFile)
  }

  store(credentials: FourcastersCredentials): void {
    if (!this.filePath) throw new Error('FourcastersCredentialStore não inicializado')
    if (!safeStorage.isEncryptionAvailable()) {
      logger.warning(
        `Criptografia do SO indisponível — credenciais ${this.label} não serão persistidas`,
        'FourcastersCredentialStore'
      )
      return
    }
    const payload = JSON.stringify({
      username: credentials.username.trim(),
      password: credentials.password,
      token: credentials.token
    })
    writeFileSync(this.filePath, safeStorage.encryptString(payload))
  }

  retrieve(): FourcastersCredentials | null {
    if (!this.filePath || !existsSync(this.filePath)) return null
    if (!safeStorage.isEncryptionAvailable()) return null
    try {
      const parsed = JSON.parse(
        safeStorage.decryptString(readFileSync(this.filePath))
      ) as Partial<FourcastersCredentials>
      if (!parsed.username || !parsed.password) return null
      return { username: parsed.username, password: parsed.password, token: parsed.token || undefined }
    } catch {
      logger.error(`Falha ao ler as credenciais ${this.label}`, 'FourcastersCredentialStore')
      return null
    }
  }

  /** Guarda o token novo (login ou rotação via `X-Auth-Token`) sem mexer no usuário/senha. */
  saveToken(token: string | undefined): void {
    const current = this.retrieve()
    if (!current || current.token === token) return
    this.store({ ...current, token })
  }

  clear(): void {
    if (!this.filePath || !existsSync(this.filePath)) return
    try {
      unlinkSync(this.filePath)
      logger.info(`Credenciais ${this.label} removidas`, 'FourcastersCredentialStore')
    } catch {
      logger.warning(`Falha ao remover as credenciais ${this.label}`, 'FourcastersCredentialStore')
    }
  }

  hasStoredCredentials(): boolean {
    return this.filePath !== null && existsSync(this.filePath)
  }

  username(): string | null {
    return this.retrieve()?.username ?? null
  }
}

export const fourcastersCredentialStores = Object.fromEntries(
  FOURCASTERS_BRAND_IDS.map((brand) => [brand, new FourcastersCredentialStore(brand)])
) as Record<FourcastersBrandId, FourcastersCredentialStore>

export const fourcastersCredentialStore = fourcastersCredentialStores.fourcasters
