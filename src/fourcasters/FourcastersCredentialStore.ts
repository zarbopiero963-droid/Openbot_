import { existsSync, unlinkSync, writeFileSync, readFileSync } from 'fs'
import { join } from 'path'
import { safeStorage } from 'electron'
import { logger } from '@logging/index'
import { FOURCASTERS_BRANDS, FOURCASTERS_BRAND_IDS, type FourcastersBrandId } from './brands'
import type { FourcastersCredentials } from './types'

/**
 * Extrai só o Key ID público (`4ck_XXXXXXXX`, não secreto segundo docs.4casters.io/pages/rest/api-keys).
 * Chave fora desse formato: devolve `****`, nunca um pedaço do segredo.
 */
export function extractFourcastersKeyId(apiKey: string): string | null {
  const trimmed = apiKey.trim()
  if (!trimmed) return null
  const match = trimmed.match(/^(4ck_[A-Za-z0-9_-]{8})_/)
  return match ? match[1] : '****'
}

/** API Key (ou o login legado já gravado) da marca, criptografados pelo sistema operacional. */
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
    const apiKey = credentials.apiKey?.trim()
    const payload = apiKey
      ? JSON.stringify({ apiKey })
      : JSON.stringify({
          username: credentials.username?.trim() ?? '',
          password: credentials.password ?? '',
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
      if (typeof parsed.apiKey === 'string' && parsed.apiKey.trim()) return { apiKey: parsed.apiKey.trim() }
      if (!parsed.username || !parsed.password) return null
      return { username: parsed.username, password: parsed.password, token: parsed.token || undefined }
    } catch {
      logger.error(`Falha ao ler as credenciais ${this.label}`, 'FourcastersCredentialStore')
      return null
    }
  }

  /** Guarda o token novo (login legado ou rotação via `X-Auth-Token`) sem mexer no usuário/senha. */
  saveToken(token: string | undefined): void {
    const current = this.retrieve()
    if (!current || current.apiKey || current.token === token) return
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

  /** Key ID público da chave gravada (nunca o segredo); null se não houver API Key. */
  maskedKeyId(): string | null {
    const apiKey = this.retrieve()?.apiKey
    return apiKey ? extractFourcastersKeyId(apiKey) : null
  }
}

export const fourcastersCredentialStores = Object.fromEntries(
  FOURCASTERS_BRAND_IDS.map((brand) => [brand, new FourcastersCredentialStore(brand)])
) as Record<FourcastersBrandId, FourcastersCredentialStore>

export const fourcastersCredentialStore = fourcastersCredentialStores.fourcasters
