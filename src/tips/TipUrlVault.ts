import { createHash } from 'crypto'
import { existsSync, mkdirSync, readdirSync, rmSync } from 'fs'
import { join } from 'path'
import { SecretSlot, runtimeSecrets } from '@secrets/index'
import { redactTipUrl, type TipUrlStore } from './tipUrl'

const hash = (text: string): string => createHash('sha256').update(text).digest('hex').slice(0, 24)

/** Addresses given at start-up (computer without a keyring), separated by spaces. Two for the same source: none is chosen. */
function suppliedUrl(shown: string): string | null {
  const urls = (runtimeSecrets.get('TIP_URLS') ?? '').split(/\s+/).filter((url) => url && redactTipUrl(url) === shown)
  return urls.length === 1 ? urls[0] : null
}

/**
 * RC-C04 (FU-B06-A): the address of a source of tips can carry a key, so it follows the rules of the other
 * credentials (RC-B06): one encrypted file for each address of a source, or memory only where the system offers no protection.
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
      slot.initialize(join(this.directory, `${hash(id)}-${hash(shown)}.enc`))
      this.slots.set(key, slot)
    }
    return slot
  }

  read(id: string, shown: string): string | null {
    const url = this.slot(id, shown).read()
    // Never the key of a feed to another one, whatever the file holds.
    return url !== null && redactTipUrl(url) === shown ? url : null
  }

  isDurable(id: string, shown: string): boolean {
    return this.slot(id, shown).state() !== 'memory'
  }

  save(id: string, shown: string, url: string): void {
    if (this.read(id, shown) === url) return
    const slot = this.slot(id, shown)
    mkdirSync(this.directory!, { recursive: true, mode: 0o700 })
    const saved = slot.save(url)
    if (!saved.ok) throw new Error(saved.error ?? 'URL de dicas não gravada')
  }

  keepOnly(id: string, shown: string | null): void {
    for (const key of this.slots.keys()) if (key.startsWith(`${id}\n`) && key !== `${id}\n${shown}`) this.slots.delete(key)
    if (!this.directory || !existsSync(this.directory)) return
    const kept = shown === null ? null : `${hash(id)}-${hash(shown)}.enc`
    for (const name of readdirSync(this.directory)) {
      if (name.startsWith(`${hash(id)}-`) && name !== kept) rmSync(join(this.directory, name), { force: true })
    }
  }
}

export const tipUrlVault = new TipUrlVault()
