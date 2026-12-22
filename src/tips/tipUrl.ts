/**
 * A key in the path, as in a published spreadsheet: one long piece that mixes digits and letters, or a long part made
 * of several of them. Words, years and `under35` are names: `valuebets-football-2026.csv` is not a key.
 */
function isKeyInPath(part: string): boolean {
  const pieces = decode(part).split(/[^a-z\d]+/i)
  const mixed = (piece: string): boolean => /\d[a-z]/i.test(piece)
  return pieces.some((piece) => (piece.length >= 12 && mixed(piece)) || (piece.length >= 20 && (/\d/.test(piece) || (/[a-z]/.test(piece) && /[A-Z]/.test(piece))))) ||
    (part.length >= 20 && pieces.some((piece) => piece.length > 3 && mixed(piece)))
}

/** As it is written, when it is not a valid escape. */
function decode(text: string): string {
  try { return decodeURIComponent(text) } catch { return text }
}

const HIDDEN = '…'

/** The address as it can be shown and stored: user, query, fragment and keys in the path become `…`. */
export function redactTipUrl(url: string): string {
  try {
    const parsed = new URL(url)
    const path = parsed.pathname.split('/').map((part) => (isKeyInPath(part) ? HIDDEN : part)).join('/')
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

/** `fetch` refuses an address with user and password: they go in the header, as a browser does. */
export function splitUserInfo(address: string): { url: string; authorization?: string } {
  const url = new URL(address)
  if (!url.username && !url.password) return { url: address }
  const authorization = `Basic ${Buffer.from(`${decode(url.username)}:${decode(url.password)}`).toString('base64')}`
  url.username = ''
  url.password = ''
  return { url: url.href, authorization }
}

/** Where the whole addresses are kept: never in the database. `shown` is the address without its key. */
export interface TipUrlStore {
  read(id: string, shown: string): string | null
  /** False: the address is only in memory, until OpenBot is closed. */
  isDurable(id: string, shown: string): boolean
  /** Throws if the address cannot be kept at all. */
  save(id: string, shown: string, url: string): void
  /** Forgets every other address of this source; `null`: all of them. */
  keepOnly(id: string, shown: string | null): void
}

export class MemoryTipUrls implements TipUrlStore {
  private readonly urls = new Map<string, string>()

  read(id: string, shown: string): string | null {
    return this.urls.get(`${id}\n${shown}`) ?? null
  }

  isDurable(): boolean {
    return false
  }

  save(id: string, shown: string, url: string): void {
    this.urls.set(`${id}\n${shown}`, url)
  }

  keepOnly(id: string, shown: string | null): void {
    for (const key of this.urls.keys()) if (key.startsWith(`${id}\n`) && key !== `${id}\n${shown}`) this.urls.delete(key)
  }
}
