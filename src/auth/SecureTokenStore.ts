import { existsSync, unlinkSync, writeFileSync, readFileSync } from 'fs'
import { join } from 'path'
import { safeStorage } from 'electron'
import { logger } from '@logging/index'
import type { Bookmaker } from '@bolt-types/index'

const TOKEN_FILE_NAME = 'futodds_token.enc'

export class SecureTokenStore {
  private userDataPath: string | null = null
  private filePath: string | null = null

  initialize(userDataPath: string): void {
    this.userDataPath = userDataPath
    this.filePath = join(userDataPath, TOKEN_FILE_NAME)
  }

  /** Betfair continua no arquivo antigo. As outras casas usam um arquivo próprio. */
  setBookmaker(bookmaker: Bookmaker): void {
    if (!this.userDataPath) {
      throw new Error('SecureTokenStore não inicializado')
    }
    const fileName = bookmaker === 'betfair' ? TOKEN_FILE_NAME : `futodds_token_${bookmaker}.enc`
    this.filePath = join(this.userDataPath, fileName)
  }

  isAvailable(): boolean {
    return safeStorage.isEncryptionAvailable()
  }

  store(token: string): void {
    if (!this.filePath) {
      throw new Error('SecureTokenStore não inicializado')
    }

    if (!safeStorage.isEncryptionAvailable()) {
      logger.warning(
        'Criptografia do SO indisponível — token não será persistido',
        'SecureTokenStore'
      )
      return
    }

    const encrypted = safeStorage.encryptString(token)
    writeFileSync(this.filePath, encrypted)
    logger.info('Token Futodds armazenado com segurança', 'SecureTokenStore')
  }

  retrieve(): string | null {
    if (!this.filePath || !existsSync(this.filePath)) {
      return null
    }

    if (!safeStorage.isEncryptionAvailable()) {
      return null
    }

    try {
      const encrypted = readFileSync(this.filePath)
      return safeStorage.decryptString(encrypted)
    } catch {
      logger.error('Falha ao descriptografar token Futodds', 'SecureTokenStore')
      return null
    }
  }

  clear(): void {
    if (!this.filePath || !existsSync(this.filePath)) {
      return
    }

    try {
      unlinkSync(this.filePath)
      logger.info('Token Futodds removido', 'SecureTokenStore')
    } catch {
      logger.warning('Falha ao remover arquivo de token', 'SecureTokenStore')
    }
  }

  hasStoredToken(): boolean {
    return this.filePath !== null && existsSync(this.filePath)
  }
}

export const secureTokenStore = new SecureTokenStore()
