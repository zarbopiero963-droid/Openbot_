import { existsSync, unlinkSync, writeFileSync, readFileSync } from 'fs'
import { join } from 'path'
import { safeStorage } from 'electron'
import { logger } from '@logging/index'

const KEY_FILE_NAME = 'magic_api_key.enc'

export class MagicApiKeyStore {
  private filePath: string | null = null

  initialize(userDataPath: string): void {
    this.filePath = join(userDataPath, KEY_FILE_NAME)
  }

  store(apiKey: string): void {
    if (!this.filePath) {
      throw new Error('MagicApiKeyStore não inicializado')
    }
    if (!safeStorage.isEncryptionAvailable()) {
      logger.warning(
        'Criptografia do SO indisponível — chave Magic Markets não será persistida',
        'MagicApiKeyStore'
      )
      return
    }
    const encrypted = safeStorage.encryptString(apiKey.trim())
    writeFileSync(this.filePath, encrypted)
    logger.info('Chave da API Magic Markets armazenada', 'MagicApiKeyStore')
  }

  retrieve(): string | null {
    if (!this.filePath || !existsSync(this.filePath)) return null
    if (!safeStorage.isEncryptionAvailable()) return null
    try {
      return safeStorage.decryptString(readFileSync(this.filePath))
    } catch {
      logger.error('Falha ao descriptografar a chave Magic Markets', 'MagicApiKeyStore')
      return null
    }
  }

  clear(): void {
    if (!this.filePath || !existsSync(this.filePath)) return
    try {
      unlinkSync(this.filePath)
      logger.info('Chave da API Magic Markets removida', 'MagicApiKeyStore')
    } catch {
      logger.warning('Falha ao remover a chave Magic Markets', 'MagicApiKeyStore')
    }
  }

  hasStoredKey(): boolean {
    return this.filePath !== null && existsSync(this.filePath)
  }
}

export const magicApiKeyStore = new MagicApiKeyStore()
