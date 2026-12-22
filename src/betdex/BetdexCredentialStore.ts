import { join } from 'path'
import { SecretSlot, registerSecret, runtimeSecrets, type SaveResult } from '@secrets/index'
import { logger } from '@logging/index'
import type { CredentialStatus } from '@bolt-types/index'
import type { BetdexCredentials } from './types'

const FILE_NAME = 'betdex_credentials.enc'
const WALLET_ID_PATTERN = /^[A-Za-z0-9]{6,64}-User-\d{1,20}$/

export function validateBetdexWalletId(walletId: string): string | null {
  return WALLET_ID_PATTERN.test(walletId.trim())
    ? null
    : 'Wallet ID inválido. Copie do painel de API da BetDEX (formato 01K...-User-123).'
}

/** O App ID é a parte do Wallet ID antes de "-User-". */
export function betdexAppIdFromWalletId(walletId: string): string {
  return walletId.trim().split('-User-')[0]
}

/** Both parts or nothing. */
function runtimeCredentials(): string | null {
  const walletId = runtimeSecrets.get('BETDEX_WALLET_ID')
  const apiKey = runtimeSecrets.get('BETDEX_API_KEY')
  return walletId && apiKey ? JSON.stringify({ walletId, apiKey }) : null
}

export class BetdexCredentialStore {
  private readonly slot = new SecretSlot('Credenciais da API BetDEX', runtimeCredentials)

  initialize(userDataPath: string): void {
    this.slot.initialize(join(userDataPath, FILE_NAME))
  }

  store(credentials: BetdexCredentials): SaveResult {
    registerSecret(credentials.apiKey)
    return this.slot.save(JSON.stringify({ walletId: credentials.walletId.trim(), apiKey: credentials.apiKey.trim() }))
  }

  undoStore(): void {
    this.slot.undoSave()
  }

  retrieve(): BetdexCredentials | null {
    const payload = this.slot.read()
    if (payload === null) return null
    try {
      const parsed = JSON.parse(payload) as Partial<BetdexCredentials>
      if (!parsed.walletId || !parsed.apiKey) return null
      registerSecret(parsed.apiKey)
      return { walletId: parsed.walletId, apiKey: parsed.apiKey }
    } catch {
      logger.error('Falha ao ler as credenciais BetDEX', 'BetdexCredentialStore')
      return null
    }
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

  /** Wallet ID mascarado para exibir na UI. */
  maskedWalletId(): string | null {
    const walletId = this.retrieve()?.walletId
    if (!walletId) return null
    const [app, user] = walletId.split('-User-')
    return `${app.slice(0, 4)}…${app.slice(-3)}-User-${user ?? ''}`
  }
}

export const betdexCredentialStore = new BetdexCredentialStore()
