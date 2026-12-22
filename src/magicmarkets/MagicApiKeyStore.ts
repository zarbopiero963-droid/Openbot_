import { join } from 'path'
import { SecretSlot, runtimeSecrets, type SaveResult } from '@secrets/index'
import type { CredentialStatus } from '@bolt-types/index'

const KEY_FILE_NAME = 'magic_api_key.enc'

export class MagicApiKeyStore {
  private readonly slot = new SecretSlot('Chave da API Magic Markets', () => runtimeSecrets.get('MAGIC_API_KEY'))

  initialize(userDataPath: string): void {
    this.slot.initialize(join(userDataPath, KEY_FILE_NAME))
  }

  store(apiKey: string): SaveResult {
    return this.slot.save(apiKey.trim())
  }

  undoStore(): void {
    this.slot.undoSave()
  }

  retrieve(): string | null {
    return this.slot.read()
  }

  clear(): void {
    this.slot.clear()
  }

  hasStoredKey(): boolean {
    return this.slot.isAvailable()
  }

  status(): CredentialStatus {
    return this.slot.status()
  }
}

export const magicApiKeyStore = new MagicApiKeyStore()
