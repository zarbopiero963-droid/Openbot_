import { existsSync, unlinkSync, writeFileSync, readFileSync } from 'fs'
import { join } from 'path'
import { safeStorage } from 'electron'
import { logger } from '@logging/index'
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

export class BetdexCredentialStore {
  private filePath: string | null = null

  initialize(userDataPath: string): void {
    this.filePath = join(userDataPath, FILE_NAME)
  }

  store(credentials: BetdexCredentials): void {
    if (!this.filePath) throw new Error('BetdexCredentialStore não inicializado')
    if (!safeStorage.isEncryptionAvailable()) {
      logger.warning(
        'Criptografia do SO indisponível — credenciais BetDEX não serão persistidas',
        'BetdexCredentialStore'
      )
      return
    }
    const payload = JSON.stringify({
      walletId: credentials.walletId.trim(),
      apiKey: credentials.apiKey.trim()
    })
    writeFileSync(this.filePath, safeStorage.encryptString(payload))
    logger.info('Credenciais da API BetDEX armazenadas', 'BetdexCredentialStore')
  }

  retrieve(): BetdexCredentials | null {
    if (!this.filePath || !existsSync(this.filePath)) return null
    if (!safeStorage.isEncryptionAvailable()) return null
    try {
      const parsed = JSON.parse(safeStorage.decryptString(readFileSync(this.filePath))) as Partial<BetdexCredentials>
      if (!parsed.walletId || !parsed.apiKey) return null
      return { walletId: parsed.walletId, apiKey: parsed.apiKey }
    } catch {
      logger.error('Falha ao ler as credenciais BetDEX', 'BetdexCredentialStore')
      return null
    }
  }

  clear(): void {
    if (!this.filePath || !existsSync(this.filePath)) return
    try {
      unlinkSync(this.filePath)
      logger.info('Credenciais da API BetDEX removidas', 'BetdexCredentialStore')
    } catch {
      logger.warning('Falha ao remover as credenciais BetDEX', 'BetdexCredentialStore')
    }
  }

  hasStoredCredentials(): boolean {
    return this.filePath !== null && existsSync(this.filePath)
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
