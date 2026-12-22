import { join } from 'path'
import { SecretSlot, registerSecret, runtimeSecrets, type SaveResult } from '@secrets/index'
import { logger } from '@logging/index'
import type { CredentialStatus } from '@bolt-types/index'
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

const RUNTIME_NAMES = { fourcasters: 'FOURCASTERS_API_KEY', golazo: 'GOLAZO_API_KEY' } as const

/** API Key (ou o login legado já gravado) da marca, no armazenamento seguro comum (RC-B06). */
export class FourcastersCredentialStore {
  private readonly slot: SecretSlot
  private readonly label: string

  constructor(private readonly brand: FourcastersBrandId = 'fourcasters') {
    this.label = FOURCASTERS_BRANDS[brand].label
    this.slot = new SecretSlot(`Credenciais ${this.label}`, () => {
      const apiKey = runtimeSecrets.get(RUNTIME_NAMES[brand])
      return apiKey ? JSON.stringify({ apiKey }) : null
    })
  }

  initialize(userDataPath: string): void {
    this.slot.initialize(join(userDataPath, FOURCASTERS_BRANDS[this.brand].credentialFile))
  }

  store(credentials: FourcastersCredentials): SaveResult {
    const apiKey = credentials.apiKey?.trim()
    this.protect(credentials)
    return this.slot.save(
      apiKey
        ? JSON.stringify({ apiKey })
        : JSON.stringify({
            username: credentials.username?.trim() ?? '',
            password: credentials.password ?? '',
            token: credentials.token
          })
    )
  }

  private protect(credentials: Partial<FourcastersCredentials>): void {
    registerSecret(credentials.apiKey)
    registerSecret(credentials.password)
    registerSecret(credentials.token)
  }

  retrieve(): FourcastersCredentials | null {
    const payload = this.slot.read()
    if (payload === null) return null
    try {
      const parsed = JSON.parse(payload) as Partial<FourcastersCredentials>
      this.protect(parsed)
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

  undoStore(): void {
    this.slot.undoSave()
  }

  clear(): void {
    this.slot.clear()
  }

  hasStoredCredentials(): boolean {
    return this.slot.isAvailable()
  }

  status(): CredentialStatus {
    return this.slot.status()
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
