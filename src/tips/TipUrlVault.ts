import { createHash } from 'crypto'
import { mkdirSync } from 'fs'
import { join } from 'path'
import { SecretSlot, runtimeSecrets } from '@secrets/index'
import { redactTipUrl, type TipUrlStore } from './tipUrl'

/** Addresses given at start-up (computer without a keyring), separated by spaces. Two for the same source: none is chosen. */
function suppliedUrl(shown: string): string | null {
  const urls = (runtimeSecrets.get('TIP_URLS') ?? '').split(/\s+/).filter((url) => url && redactTipUrl(url) === shown)
  return urls.length === 1 ? urls[0] : null
}

/**
 * RC-C04 (FU-B06-A): the address of a source of tips can carry a key, so it follows the rules of the other
 * credentials (RC-B06): one encrypted file for each source, or memory only where the system offers no protection.
 */
export class TipUrlVault implements TipUrlStore {
  private directory: string | null = null
  private readonly slots = new Map<string, SecretSlot>()

  initialize(userDataPath: string): void {
    const directory = join(userDataPath, 'tip-urls')
    if (this.directory === directory) return
    this.directory = directory
    this.slots.clear()
  }

  private slot(id: string, shown: string): SecretSlot {
    if (!this.directory) throw new Error('Armazenamento das URLs de dicas não inicializado')
    const key = `${id}\n${shown}`
    let slot = this.slots.get(key)
    if (!slot) {
      slot = new SecretSlot(`URL de dicas (${shown})`, () => suppliedUrl(shown))
      slot.initialize(join(this.directory, `${createHash('sha256').update(id).digest('hex').slice(0, 32)}.enc`))
      this.slots.set(key, slot)
    }
    return slot
  }

  read(id: string, shown: string): string | null {
    const url = this.slot(id, shown).read()
    // The file of a source whose address was changed later (database restored from a copy) is not its address.
    return url !== null && redactTipUrl(url) === shown ? url : null
  }

  isDurable(id: string, shown: string): boolean {
    return this.slot(id, shown).state() !== 'memory'
  }

  save(id: string, shown: string, url: string): void {
    if (this.read(id, shown) === url) return
    for (const key of this.slots.keys()) if (key.startsWith(`${id}\n`) && key !== `${id}\n${shown}`) this.slots.delete(key)
    const slot = this.slot(id, shown)
    mkdirSync(this.directory!, { recursive: true, mode: 0o700 })
    const saved = slot.save(url)
    if (!saved.ok) throw new Error(saved.error ?? 'URL de dicas não gravada')
  }

  remove(id: string, shown: string): void {
    this.slot(id, shown).clear()
    this.slots.delete(`${id}\n${shown}`)
  }
}

export const tipUrlVault = new TipUrlVault()
