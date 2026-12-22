import { join } from 'path'
import { SecretSlot, runtimeSecrets, type SaveResult } from '@secrets/index'
import type { CredentialStatus } from '@bolt-types/index'

const TOKEN_FILE_NAME = 'telegram_bot_token.enc'

export class TelegramCredentialStore {
  private readonly slot = new SecretSlot('Token do bot Telegram', () => runtimeSecrets.get('TELEGRAM_BOT_TOKEN'))

  initialize(userDataPath: string): void {
    this.slot.initialize(join(userDataPath, TOKEN_FILE_NAME))
  }

  store(token: string): SaveResult {
    return this.slot.save(token.trim())
  }

  retrieve(): string | null {
    return this.slot.read()?.trim() || null
  }

  clear(): void {
    this.slot.clear()
  }

  hasStoredToken(): boolean {
    return this.slot.isAvailable()
  }

  status(): CredentialStatus {
    return this.slot.status()
  }
}

export const telegramCredentialStore = new TelegramCredentialStore()
