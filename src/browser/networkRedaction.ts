import { MASK, isSensitiveName, redact } from '@secrets/redact'

/**
 * RC-G03: redaction of the network recordings. Built on the redaction of OpenBot (src/secrets/redact.ts) and stricter:
 * a recording may be attached to an issue or become a fixture. What is not recognised is not written.
 */

/** The only headers whose value is kept. Of every other one only the name is. */
const READABLE_HEADERS = new Set([
  'accept', 'accept-encoding', 'accept-language', 'cache-control', 'connection', 'content-encoding', 'content-length', 'content-type',
  'date', 'expires', 'pragma', 'retry-after', 'transfer-encoding', 'upgrade', 'vary', 'x-requested-with'
])
const RATE_LIMIT_HEADER = /^(x-)?rate-?limit-[a-z-]{1,30}$/

/** More names of secrets, looked for as whole words of the name: `pin` must not hide `shipping`. */
const SECRET_WORD = /(^|_)(auth|otp|pin|pwd|cvv|cvc|sid|csrf|xsrf|sig|signature|nonce|captcha|recaptcha|fingerprint|ak|app_?key|access_?key|private_?key|refresh|bearer)(_|$)/
/** Data of the person or of the account. */
const PERSONAL_WORD = /(^|_)(user|username|login|nick|nickname|e_?mail|phone|mobile|telefone|celular|fone|(first|last|full|middle|given|family|display|sur)_?name|surname|nome|sobrenome|cpf|cnpj|rg|document|documento|passport|tax_id|ssn|birth|birthday|birthdate|nascimento|dob|address|endereco|street|zip|zipcode|postal|postcode|cep|account|customer|client|member|punter|profile|iban|pix|card|ip|device|latitude|longitude|lat|lng|geolocation)(_|$)/
/** The reference OpenBot gives to its own orders. */
const NOT_PERSONAL = /^customer_(strategy_)?refs?$/
/** What stays readable inside the data of an account: it describes the format, not the person. */
const READABLE_IN_ACCOUNT = /(^|_)(currency|currency_code|status|state|type)$/
const AMOUNT = /(^|_)(balance|amount|exposure|credit|available|limit|total|bonus|count|retained|commission|discount|rate|points)(_|$)/
const ID_NAME = /(^|_)(id|ids|uuid|ref|refs|key)$/

const EMAIL = /[\w.+-]{1,64}(@|%40)[\w-]{1,63}(\.[\w-]{1,63}){1,4}/g
const CPF = /\b\d{3}\.\d{3}\.\d{3}-\d{2}\b/g
const IPV4 = /(?<![\d.])(?:\d{1,3}\.){3}\d{1,3}(?![\d.])/g
const UUID = /(?<![\w-])[\da-f]{8}-(?:[\da-f]{4}-){3}[\da-f]{12}(?![\w-])/gi
/** A long run of letters and digits that is not made of words. */
const OPAQUE = /(?<![\w+=-])[\w+=-]{20,}(?![\w+=-])/g
/** SockJS (`a[…]`) and socket.io (`42[…]`) write a short prefix before the JSON. */
const FRAME_PREFIX = /^(?:[a-z]|\d{1,5})?(?=[[{])/
/** Frames without data: open, heartbeat, close. */
const EMPTY_FRAME = /^(?:|o|h|\d{1,3}|ping|pong|\r?\n)$/i

const MAX_TEXT = 20_000
const MAX_DEPTH = 40

/** `clientIp`, `client-ip` and `CLIENT_IP` are the same name. */
function words(name: string): string {
  return name.replace(/([a-z\d])([A-Z])/g, '$1_$2').replace(/([A-Z]+)([A-Z][a-z])/g, '$1_$2').toLowerCase().replace(/[^a-z\d]+/g, '_')
}

function isSecret(name: string): boolean {
  return isSensitiveName(name) || SECRET_WORD.test(words(name))
}

function isPersonal(name: string): boolean {
  const text = words(name)
  return PERSONAL_WORD.test(text) && !NOT_PERSONAL.test(text)
}

function isOpaque(text: string): boolean {
  if (!/\d/.test(text) || !/[a-z]/i.test(text)) return false
  // `flamengo-palmeiras-2026-12-22-…` is made of words: lower case only and separated.
  return !/[-_]/.test(text) || (/[a-z]/.test(text) && /[A-Z]/.test(text))
}

export interface RedactedBody {
  /** The JSON value, or the text of a form. */
  value?: unknown
  /** Why there is no value, or what is missing from it. */
  note?: 'empty' | 'omitted' | 'shortened'
}

export class NetworkRedactor {
  /** Secrets met during this recording: whatever the name of the field that repeats them, they are never written. */
  private readonly seen = new Set<string>()
  private ordered: string[] | null = null

  constructor(private readonly maxBody = 100_000) {}

  /** `sure`: certainly a secret, such as a password. Otherwise an ordinary word is not learnt: it would hide the same word elsewhere. */
  learn(value: unknown, sure = false): void {
    if (typeof value !== 'string' && typeof value !== 'number') return
    const text = String(value).trim()
    if (!text || text.includes(MASK)) return
    const digitsOnly = /^\d+$/.test(text)
    if (text.length < (sure || digitsOnly ? 6 : 8)) return
    if (!sure && !digitsOnly && text.length < 16 && !(/\d/.test(text) && /[a-z]/i.test(text))) return
    for (const form of [text, encodeURIComponent(text.toWellFormed()), JSON.stringify(text).slice(1, -1)]) this.seen.add(form)
    this.ordered = null
  }

  private withoutSeen(text: string): string {
    let result = text
    this.ordered ??= [...this.seen].sort((a, b) => b.length - a.length)
    for (const secret of this.ordered) {
      if (!result.includes(secret)) continue
      // Digits alone may be a part of another number.
      result = /^\d+$/.test(secret) ? result.replace(new RegExp(`(?<![\\d.])${secret}(?![\\d.])`, 'g'), MASK) : result.replaceAll(secret, MASK)
    }
    return result
  }

  text(text: string, name = ''): string {
    if (text.length > MAX_TEXT) return MASK
    let result = redact(this.withoutSeen(text)).replace(EMAIL, MASK).replace(CPF, MASK).replace(IPV4, MASK)
    if (!ID_NAME.test(words(name))) result = result.replace(UUID, MASK).replace(OPAQUE, (part) => (isOpaque(part) ? MASK : part))
    return result
  }

  headers(headers: Record<string, unknown> | undefined): Record<string, string> {
    const result: Record<string, string> = {}
    for (const [name, value] of Object.entries(headers ?? {})) {
      const lower = name.toLowerCase()
      const text = String(value)
      if (lower === 'cookie' || lower === 'set-cookie') {
        // One Set-Cookie for each line, whose first part is the cookie; the others are attributes.
        const pairs = lower === 'cookie' ? text.split(';') : text.split('\n').map((line) => line.split(';')[0])
        for (const pair of pairs) this.learn(pair.slice(pair.indexOf('=') + 1))
      } else if (isSecret(name)) this.learn(text.replace(/^(bearer|basic|token|apikey)\s+/i, ''))
      result[this.text(lower)] = READABLE_HEADERS.has(lower) || RATE_LIMIT_HEADER.test(lower) ? this.text(text) : MASK
    }
    return result
  }

  /** No user and password, no fragment (some logins put the token there), every value by its name. */
  url(address: string): string {
    let parsed: URL
    try {
      parsed = new URL(address)
    } catch {
      return '[endereço inválido]'
    }
    const path = parsed.pathname.split('/').map((part) => {
      let plain = part
      try { plain = decodeURIComponent(part) } catch { /* as it is */ }
      const safe = this.text(plain)
      return safe === plain ? part : encodeURIComponent(safe)
    })
    const query = parsed.search.slice(1)
    return `${parsed.protocol}//${parsed.host}${path.join('/')}${query ? `?${this.form(query)}` : ''}`
  }

  /** `a=1&token=x`, in an address or in a body. */
  private form(text: string): string {
    return text.split('&').map((pair) => {
      const at = pair.indexOf('=')
      const plain = (part: string): string => {
        try { return decodeURIComponent(part.replace(/\+/g, ' ')) } catch { return part }
      }
      const name = plain(at < 0 ? pair : pair.slice(0, at))
      const safeName = encodeURIComponent(this.text(name))
      // The code of a login that comes back from another page.
      if (name === 'code' && at >= 0) {
        this.learn(plain(pair.slice(at + 1)))
        return `code=${MASK}`
      }
      return at < 0 ? safeName : `${safeName}=${encodeURIComponent(String(this.value(plain(pair.slice(at + 1)), name)))}`
    }).join('&')
  }

  /** A copy of the value, redacted at any depth. `name`: the field that holds it; `account`: inside the data of an account. */
  value(value: unknown, name = '', account = false, depth = 0): unknown {
    if (value === null || value === undefined || typeof value === 'boolean') return value
    if (depth > MAX_DEPTH) return MASK
    if (isSecret(name)) {
      this.learnAll(value, /passw|senha|pwd/i.test(name))
      return MASK
    }
    const personal = isPersonal(name)
    if (Array.isArray(value)) {
      return value.map((item, index) => {
        const before: unknown = value[index - 1]
        // ["authorization", "value"]
        return typeof before === 'string' && before.length <= 40 && isSecret(before) && typeof item === 'string'
          ? this.value(item, before, account, depth + 1)
          : this.value(item, name, account || personal, depth + 1)
      })
    }
    if (typeof value === 'object') {
      const fields = value as Record<string, unknown>
      // {"name": "authorization", "value": "…"}
      const label = [fields.name, fields.key, fields.header].find((item) => typeof item === 'string' && item.length <= 40 && (isSecret(item) || isPersonal(item)))
      return Object.fromEntries(Object.entries(fields).map(([key, item]) => [
        this.text(key),
        this.value(item, key === 'value' && typeof label === 'string' ? label : key, account || personal, depth + 1)
      ]))
    }
    const field = words(name)
    if (typeof value === 'number') {
      if (this.seen.has(String(value))) return MASK
      if (!(personal || (account && /(^|_)(id|number|no)$/.test(field))) || AMOUNT.test(field) || READABLE_IN_ACCOUNT.test(field)) return value
      this.learn(value)
      return MASK
    }
    const text = String(value)
    if ((personal || account) && text && !READABLE_IN_ACCOUNT.test(field) && !(AMOUNT.test(field) && /^-?[\d.,]+$/.test(text))) {
      // Not the names of the person: a team may have the same.
      if (ID_NAME.test(field) || /user|login|mail/.test(field)) this.learn(text)
      return MASK
    }
    const nested = this.nested(text, depth)
    return nested ?? this.text(text, name)
  }

  /** JSON written inside a text: SockJS and some requests do it more than once. */
  private nested(text: string, depth: number): string | null {
    const prefix = FRAME_PREFIX.exec(text)?.[0]
    if (prefix === undefined) return null
    try {
      return prefix + JSON.stringify(this.value(JSON.parse(text.slice(prefix.length)), '', false, depth + 1))
    } catch {
      return null
    }
  }

  private learnAll(value: unknown, sure: boolean): void {
    if (value && typeof value === 'object') for (const item of Object.values(value)) this.learnAll(item, sure)
    else this.learn(value, sure)
  }

  /** Only JSON and forms are written. A page, a script or another text can hold anything, without a name. */
  body(raw: string | undefined, contentType = ''): RedactedBody {
    if (!raw?.trim()) return { note: 'empty' }
    let parsed: unknown
    try {
      parsed = JSON.parse(raw)
    } catch {
      const form = /x-www-form-urlencoded/i.test(contentType) || /^[\w.[\]%-]{1,100}=[^\s&]*(&[\w.[\]%-]{1,100}=[^\s&]*)*$/.test(raw)
      return form && raw.length <= this.maxBody ? { value: this.form(raw) } : { note: 'omitted' }
    }
    // A text alone has no name that says what it is: a login token may be answered this way.
    if (typeof parsed === 'string') return { note: 'omitted' }
    // Shortened before the redaction, which would hold the application for long on a large answer.
    const short = raw.length <= this.maxBody ? parsed : this.shortened(parsed)
    if (short === undefined) return { note: 'omitted' }
    return { value: this.value(short), ...(short === parsed ? {} : { note: 'shortened' as const }) }
  }

  /** A frame of a WebSocket. */
  frame(raw: string): RedactedBody {
    if (EMPTY_FRAME.test(raw)) return { value: raw }
    if (/^[[{]/.test(raw)) return this.body(raw)
    const nested = raw.length <= this.maxBody ? this.nested(raw, 0) : null
    return nested === null ? { note: 'omitted' } : { value: nested }
  }

  /** The beginning of every list is enough to know the format. */
  private shortened(value: unknown): unknown {
    for (const items of [50, 10, 3, 1]) {
      const cut = (item: unknown): unknown => {
        if (Array.isArray(item)) return item.slice(0, items).map(cut)
        return item && typeof item === 'object' ? Object.fromEntries(Object.entries(item).map(([key, field]) => [key, cut(field)])) : item
      }
      const short = cut(value)
      if (JSON.stringify(short).length <= this.maxBody) return short
    }
    return undefined
  }

  /** Again, at the time of reading: a secret may have been met after the entry that repeats it. */
  again<T>(value: T): T {
    if (typeof value === 'string') return this.withoutSeen(value) as T
    if (typeof value === 'number') return (this.seen.has(String(value)) ? MASK : value) as T
    if (Array.isArray(value)) return value.map((item) => this.again<unknown>(item)) as T
    if (value === null || typeof value !== 'object') return value
    return Object.fromEntries(Object.entries(value).map(([key, item]) => [this.withoutSeen(key), this.again<unknown>(item)])) as T
  }
}
