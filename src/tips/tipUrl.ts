/** A long mix of letters and digits in the path is a key of the feed (as in a published spreadsheet), not a name. */
const KEY_IN_PATH = /^(?=.*\d)(?=.*[a-z])[\w.~%+=-]{20,}$/i

const HIDDEN = '…'

/** The address as it can be shown and stored: user, query, fragment and keys in the path become `…`. */
export function redactTipUrl(url: string): string {
  try {
    const parsed = new URL(url)
    const path = parsed.pathname.split('/').map((part) => (KEY_IN_PATH.test(part) ? HIDDEN : part)).join('/')
    const user = parsed.username || parsed.password ? `${HIDDEN}@` : ''
    return `${parsed.protocol}//${user}${parsed.host}${path}${parsed.search ? `?${HIDDEN}` : ''}${parsed.hash ? `#${HIDDEN}` : ''}`
  } catch {
    return `csv${HIDDEN}`
  }
}

/** RC-C04: something of this address was left out. A real address cannot hold the sign: URL encodes it. */
export function isIncompleteTipUrl(shown: string): boolean {
  return shown.includes(HIDDEN)
}

/** Where the whole addresses are kept: never in the database. `shown` is the address without its key. */
export interface TipUrlStore {
  read(id: string, shown: string): string | null
  /** False: the address is only in memory, until OpenBot is closed. */
  isDurable(id: string, shown: string): boolean
  /** Throws if the address cannot be kept at all. */
  save(id: string, shown: string, url: string): void
  remove(id: string, shown: string): void
}

export class MemoryTipUrls implements TipUrlStore {
  private readonly urls = new Map<string, string>()

  read(id: string): string | null {
    return this.urls.get(id) ?? null
  }

  isDurable(): boolean {
    return false
  }

  save(id: string, _shown: string, url: string): void {
    this.urls.set(id, url)
  }

  remove(id: string): void {
    this.urls.delete(id)
  }
}
