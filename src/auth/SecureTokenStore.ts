import { join } from 'path'
import { SecretSlot, runtimeSecrets, type SaveResult } from '@secrets/index'
import type { Bookmaker, CredentialStatus } from '@bolt-types/index'

const TOKEN_FILE_NAME = 'futodds_token.enc'
const BOOKMAKERS: Bookmaker[] = ['betfair', 'magicmarkets', 'betdex', 'fourcasters', 'golazo', 'betional', 'ex96']

/** Betfair continua no arquivo antigo. As outras casas usam um arquivo próprio. */
function fileNameFor(bookmaker: Bookmaker): string {
  return bookmaker === 'betfair' ? TOKEN_FILE_NAME : `futodds_token_${bookmaker}.enc`
}

export class SecureTokenStore {
  private readonly slots = new Map<Bookmaker, SecretSlot>(
    BOOKMAKERS.map((bookmaker) => [
      bookmaker,
      new SecretSlot(`Token Futodds (${bookmaker})`, () => runtimeSecrets.get('FUTODDS_TOKEN'))
    ])
  )
  private bookmaker: Bookmaker = 'betfair'
  private initialized = false

  initialize(userDataPath: string): void {
    for (const [bookmaker, slot] of this.slots) slot.initialize(join(userDataPath, fileNameFor(bookmaker)))
    this.initialized = true
  }

  setBookmaker(bookmaker: Bookmaker): void {
    if (!this.initialized) throw new Error('SecureTokenStore não inicializado')
    if (!this.slots.has(bookmaker)) throw new Error('Casa desconhecida')
    this.bookmaker = bookmaker
  }

  private current(): SecretSlot {
    return this.slots.get(this.bookmaker)!
  }

  store(token: string): SaveResult {
    return this.current().save(token)
  }

  retrieve(): string | null {
    return this.current().read()
  }

  clear(): void {
    this.current().clear()
  }

  hasStoredToken(): boolean {
    return this.current().isAvailable()
  }

  status(): CredentialStatus {
    return this.current().status()
  }

  /** Every house, for the inventory. */
  allStatuses(): CredentialStatus[] {
    return [...this.slots.values()].map((slot) => slot.status())
  }
}

export const secureTokenStore = new SecureTokenStore()
