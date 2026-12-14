import { existsSync, unlinkSync, writeFileSync, readFileSync } from 'fs'
import { join } from 'path'
import { safeStorage } from 'electron'
import { logger } from '@logging/index'

const TOKEN_FILE_NAME = 'telegram_bot_token.enc'

export class TelegramCredentialStore {
  private filePath: string | null = null

  initialize(userDataPath: string): void {
    this.filePath = join(userDataPath, TOKEN_FILE_NAME)
  }

  isAvailable(): boolean {
    return safeStorage.isEncryptionAvailable()
  }

  store(token: string): void {
    if (!this.filePath) {
      throw new Error('TelegramCredentialStore não inicializado')
    }
    if (!safeStorage.isEncryptionAvailable()) {
      logger.warning(
        'Criptografia do SO indisponível — token do Telegram não será persistido',
        'TelegramCredentialStore'
      )
      return
    }
    writeFileSync(this.filePath, safeStorage.encryptString(token.trim()))
    logger.info('Token do bot Telegram armazenado com segurança', 'TelegramCredentialStore')
  }

  retrieve(): string | null {
    if (!this.filePath || !existsSync(this.filePath)) return null
    if (!safeStorage.isEncryptionAvailable()) return null
    try {
      return safeStorage.decryptString(readFileSync(this.filePath)).trim() || null
    } catch {
      logger.error('Falha ao descriptografar token do Telegram', 'TelegramCredentialStore')
      return null
    }
  }

  clear(): void {
    if (!this.filePath || !existsSync(this.filePath)) return
    try {
      unlinkSync(this.filePath)
      logger.info('Token do bot Telegram removido', 'TelegramCredentialStore')
    } catch {
      logger.warning('Falha ao remover arquivo do token Telegram', 'TelegramCredentialStore')
    }
  }

  hasStoredToken(): boolean {
    return this.filePath !== null && existsSync(this.filePath)
  }
}

export const telegramCredentialStore = new TelegramCredentialStore()
