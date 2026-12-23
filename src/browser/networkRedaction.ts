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

/** More names of secrets, looked for as whole words of the name: `pin` must not hide `shipping`. English, Portuguese, Spanish. */
const SECRET_WORD = new RegExp(`(^|_)(${[
  'auth|authenticate|authentication|authorize|otp|totp|mfa|2fa|two_?factor|pin|pwd|pswd|pw|pass|passcode|passphrase|cvv|cvc|sid|csrf|xsrf|sig|signature|nonce',
  'captcha|recaptcha|fingerprint|ak|app_?key|access_?key|private_?key|refresh|bearer|segredo|contrasena|clave|chave(?!_(mercado|evento|jogo|partida))',
  '(verification|verify|security|sms|login|confirmation|confirm|activation|access|backup|recovery|reset|one_time)_?code',
  'codigo_(de_)?(verificacao|seguranca|acesso|confirmacao|autenticacao|ativacao|sms|email)'
].join('|')})(_|$)`)
/** Who the data is about. Followed by `Id` or `Number` also without a separator (`userid`), and in the plural (`/users/7`). */
const PERSON = '(user|account|customer|client|member|punter|profile|owner|holder|usuario|cliente|conta|titular)s?'
/** Data of the person or of the account. */
const PERSONAL_WORD = new RegExp(`(^|_)(${[
  `${PERSON}(id|no|number|name|code)?`,
  'player_?(id|no|number|code|login)|uid|login|loginname|nick|nickname|apelido|e_?mail|phone|mobile|telefone|celular|fone|whatsapp',
  '(first|last|full|middle|given|family|display|screen|sur)_?name|surname|nome|sobrenome',
  'cpf|cnpj|rg|document|documento|passport|tax_id|ssn|birth|birthday|birthdate|nascimento|dob|gender|genero|sexo',
  'address|endereco|street|rua|logradouro|bairro|city|cidade|zip|zipcode|postal|postcode|cep',
  'iban|agencia|pix|card|ip|device|latitude|longitude|lat|lng|geolocation'
].join('|')})(_|$)`)
/** The reference OpenBot gives to its own orders. */
const NOT_PERSONAL = /^customer_(strategy_|order_)?refs?$/
/** What stays readable inside the data of an account: it describes the format, not the person. */
const READABLE_IN_ACCOUNT = /(^|_)(currency|currency_code|moeda|status|situacao|state|type|tipo)$/
const AMOUNT = /(^|_)(balance|saldo|amount|valor|exposure|credit|available|disponivel|limit|limite|total|bonus|count|retained|commission|comissao|discount|rate|points)(_|$)/
const ID_NAME = /(^|_)(id|ids|uid|uuid|ref|refs)$/
/** What sends or receives the credentials: whatever comes with it is taken for one. */
const LOGIN_WORD = /(^|_)(login|log_in|logon|sign_?in|sign_?on|sign_?up|register|auth|authenticate|authentication|authorize)(_|$)/
/** `{"op":"login","args":[…]}`, `{"field":"password","val":"…"}`: a field that names what another one holds. */
const LABEL_FIELD = /^(t|e|ev|evt|name|key|header|field|id|op|operation|method|action|event|type|kind|cmd|command|channel|topic|param|nome|campo|tipo)$/
const LABELLED_FIELD = /^(value|val|values|v|data|args|arguments|params|parameters|payload|content|body|message|msg|text|d|valor|dados)$/
/** What stays readable beside the name of a login message: which one it is and how it ended. */
function readableInLogin(field: string, value: unknown): boolean {
  if (/^(jsonrpc|version|code|error_?code|time|timestamp|ts)$/.test(field)) return true
  // A result may be the token itself.
  return field === 'id' ? /^\d{1,5}$/.test(String(value)) : /^(status|state|result|success|ok)$/.test(field) && typeof value !== 'object' && /^(\d{1,5}|[a-z]+([ _-][a-z]+)*)$/i.test(String(value))
}
/** Also a team or a market: `["City","Arsenal"]`, `{"type":"card","value":2.5}`. */
const AMBIGUOUS = /^(city|cidade|card)$/i
/** The number of a card or of a person, not a price. */
const LONG_NUMBER = /\d{5}/
/** A name, not a sentence: "Red Card" is a market. */
const IDENTIFIER = /^[\w.-]{1,40}$/

/** In an address, after a personal name: another object follows (`/users/me/orders/55`), or the person is not named. */
const OBJECT_WORD = new RegExp(`^(${[
  'me|self|current|new|all|orders?|bets?|my_?bets|open_?bets|place_?bets?|cancel_?bets?|positions?|markets?|events?|sports?|odds|prices?|multiple_market_prices|favou?rites',
  'games?|match(es)?|fixtures?|competitions?|leagues?|categor(y|ies)|runners?|selections?|results?|in_?play|live|upcoming|today|popular|exchange|currency|currencies'
].join('|')})$`)
/** The person may still follow: `/users/by-id/7`, `/account/wallet/7`. */
const LINK_WORD = new RegExp(`^(by(_[a-z]+)?|${[
  'id|v\\d+|wallets?|balances?|funds|statements?|transactions?|payments?|deposits?|withdrawals?|bonus(es)?|limits?|exposure|history|activity|list|search|settings|preferences|details?|info|data|summary|status|state|config',
  'notifications?|messages?|verification|verify|check|validate|refresh|logout|logoff|start|end|callback|properties|view|edit|get'
].join('|')})$`)
/** The person may come right after, but so may any word of the interface: only an identifier is hidden, and nothing further on. */
const TRANSPORT_WORD = /^(api|rest|www|ws|sockjs|websocket|graphql|public|private|secure|static|index)$/
/** The status of an answer, not the code of a login. */
const ERROR_CODE = /^([A-Z]+([_-][A-Z]+)*([_-]\d{1,4})?|[A-Za-z]{1,7}|[a-z]{1,20}([_-][a-z]{1,20}){0,3}|-?\d{1,4})$/

const EMAIL = /[\w.+-]{1,64}(@|%40)[\w-]{1,63}(\.[\w-]{1,63}){1,4}/g
const CPF = /\b\d{3}\.\d{3}\.\d{3}-\d{2}\b/g
const IPV4 = /(?<![\d.])(?:\d{1,3}\.){3}\d{1,3}(?![\d.])/g
/** Eleven digits are a CPF only with the right check digits, sixteen a card only with the right one: identifiers are long numbers too. */
const DIGITS = /(?<![\d.])(\d{11}|\d{16}|(?:\d{4}[ -]){3}\d{4})(?![\d.])/g
const PHONE = /(?<![\w+])\+\d[\d ()-]{8,18}\d(?!\d)/g
const IPV6 = /(?<![\w:.])[\da-f:]{7,39}(?![\w:.])/gi
const UUID = /(?<![\w-])[\da-f]{8}-(?:[\da-f]{4}-){3}[\da-f]{12}(?![\w-])/gi
/** A long run of letters and digits that is not made of words. */
const OPAQUE = /(?<![\w+=-])[\w+=-]{20,}(?![\w+=-])/g
/** SockJS (`a[…]`) and socket.io (`42[…]`) write a short prefix before the JSON. */
const FRAME_PREFIX = /^(?:[a-z]|\d{1,5})?(?=[[{])/
/** Frames without data: open, heartbeat, close. */
const EMPTY_FRAME = /^(?:|o|h|\d{1,3}|ping|pong|\r?\n)$/i

const MAX_TEXT = 20_000
const MAX_DEPTH = 40

/** Every secret is at least this long: they are looked for by their beginning. */
const MIN_SECRET = 6
/** A recording with more secrets than these ends: none is ever forgotten to make room. */
const MAX_SEEN = 50_000
const MAX_SEEN_LENGTH = 10_000_000
const FILTER_MASK = 0xfffff

/** `clientIp`, `client-ip` and `CLIENT_IP` are the same name. Without accents. */
function words(name: string): string {
  return name.normalize('NFD').replace(/\p{M}/gu, '').replace(/([a-z\d])([A-Z])/g, '$1_$2').replace(/([A-Z]+)([A-Z][a-z])/g, '$1_$2').toLowerCase().replace(/[^a-z\d]+/g, '_')
}

/** The same names come back in every row of an answer. */
function remembered(test: (name: string) => boolean): (name: string) => boolean {
  const answers = new Map<string, boolean>()
  return (name) => {
    const known = answers.get(name)
    if (known !== undefined) return known
    if (answers.size >= 5000) answers.clear()
    const answer = test(name)
    if (name.length <= 100) answers.set(name, answer)
    return answer
  }
}

const isSecret = remembered((name) => isSensitiveName(name) || SECRET_WORD.test(words(name)))

const isPersonal = remembered((name) => {
  const text = words(name)
  return PERSONAL_WORD.test(text) && !NOT_PERSONAL.test(text)
})

/** The name written beside a value, when it says that the value is reserved. */
function reservedLabel(label: unknown): label is string {
  return typeof label === 'string' && IDENTIFIER.test(label) && (isSecret(label) || isPersonal(label) || LOGIN_WORD.test(words(label)))
}

/** The address of a request that carries or answers credentials. */
export function isLoginPath(path: string): boolean {
  return path.split('/').some((part) => /(^|_)(login|sign_?in|sign_?up|authenticate|register|password|senha|callback|otp|totp|mfa|2fa|two_?factor|oauth\d?|(verify|verification)_(code|email|phone|login)|email_verification)(_|$)/.test(words(part)))
    || /\/auth\/(.*\/)?(verify|confirm|challenge|token)(\/|$)/i.test(path)
}

function isCpf(digits: string): boolean {
  if (/^(\d)\1+$/.test(digits)) return false
  const check = (length: number): number => {
    let sum = 0
    for (let i = 0; i < length; i++) sum += Number(digits[i]) * (length + 1 - i)
    return ((sum * 10) % 11) % 10
  }
  return check(9) === Number(digits[9]) && check(10) === Number(digits[10])
}

function isCard(digits: string): boolean {
  let sum = 0
  for (let i = 0; i < digits.length; i++) {
    const digit = Number(digits[digits.length - 1 - i]) * (i % 2 ? 2 : 1)
    sum += digit > 9 ? digit - 9 : digit
  }
  return sum % 10 === 0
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
  private seenLength = 0
  /** The beginnings of the secrets, and the lengths of those that begin so: reading does not depend on how many they are. */
  private readonly beginnings = new Map<string, number[]>()
  private filter: Uint8Array | null = null

  constructor(private readonly maxBody = 100_000) {}

  /** `sure`: certainly a secret, such as a password. Otherwise an ordinary word is not learnt: it would hide the same word elsewhere. */
  learn(value: unknown, sure = false): void {
    if (typeof value !== 'string' && typeof value !== 'number') return
    const text = String(value).trim()
    if (!text || text.includes(MASK)) return
    const digitsOnly = /^\d+$/.test(text)
    if (text.length < (sure || digitsOnly ? MIN_SECRET : 8)) return
    if (!sure && !digitsOnly && text.length < 16 && !(/\d/.test(text) && /[a-z]/i.test(text))) return
    for (const form of [text, encodeURIComponent(text.toWellFormed()), JSON.stringify(text).slice(1, -1)]) this.remember(form)
  }

  /** True: too many secrets for one recording. */
  get full(): boolean {
    return this.seen.size > MAX_SEEN || this.seenLength > MAX_SEEN_LENGTH
  }

  private remember(secret: string): void {
    if (this.seen.has(secret)) return
    this.seen.add(secret)
    this.seenLength += secret.length
    const beginning = secret.slice(0, MIN_SECRET)
    const lengths = this.beginnings.get(beginning)
    if (!lengths) this.beginnings.set(beginning, [secret.length])
    else if (!lengths.includes(secret.length)) lengths.push(secret.length)
    this.filter ??= new Uint8Array(FILTER_MASK + 1)
    let hash = 0
    for (let i = 0; i < MIN_SECRET; i++) hash = ((hash << 4) ^ secret.charCodeAt(i)) & FILTER_MASK
    this.filter[hash] = 1
  }

  /** One pass over the text, whatever the number of secrets. */
  private withoutSeen(text: string): string {
    const filter = this.filter
    if (!filter || text.length < MIN_SECRET) return text
    let result = ''
    let written = 0
    let from = -1
    let to = -1
    let hash = 0
    for (let i = 0; i < text.length; i++) {
      // Of the last five characters only: the older ones are shifted out.
      hash = ((hash << 4) ^ text.charCodeAt(i)) & FILTER_MASK
      const at = i - MIN_SECRET + 1
      if (at < 0 || !filter[hash]) continue
      const end = this.secretAt(text, at)
      if (end < 0) continue
      if (from >= 0 && at < to) to = Math.max(to, end)
      else {
        if (from >= 0) {
          result += text.slice(written, from) + MASK
          written = to
        }
        from = at
        to = end
      }
    }
    return from < 0 ? text : result + text.slice(written, from) + MASK + text.slice(to)
  }

  /** Where the longest secret that begins here ends. */
  private secretAt(text: string, at: number): number {
    let end = -1
    for (const length of this.beginnings.get(text.slice(at, at + MIN_SECRET)) ?? []) {
      if (at + length <= end || at + length > text.length) continue
      const secret = text.slice(at, at + length)
      if (!this.seen.has(secret)) continue
      // Digits alone may be a part of another number.
      if (/^\d+$/.test(secret) && (/[\d.]/.test(text[at - 1] ?? '') || /[\d.]/.test(text[at + length] ?? ''))) continue
      end = at + length
    }
    return end
  }

  text(text: string, name = ''): string {
    if (text.length > MAX_TEXT) return MASK
    let result = redact(this.withoutSeen(text)).replace(EMAIL, MASK).replace(CPF, MASK).replace(IPV4, MASK)
      .replace(PHONE, (part) => (/^\D*(\d\D*){10,15}$/.test(part) ? MASK : part))
      .replace(IPV6, (part) => (/[\da-f]/i.test(part) && (part.includes('::') || part.split(':').length === 8) ? MASK : part))
    if (!ID_NAME.test(words(name))) {
      result = result.replace(UUID, MASK).replace(OPAQUE, (part) => (isOpaque(part) ? MASK : part)).replace(DIGITS, (part) => {
        const digits = part.replace(/\D/g, '')
        return (digits.length === 11 ? isCpf(digits) : isCard(digits)) ? MASK : part
      })
    }
    return result
  }

  /** The scheme of an Authorization says how the house authenticates, and is not a secret. */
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
      result[this.text(lower)] = READABLE_HEADERS.has(lower) || RATE_LIMIT_HEADER.test(lower) ? this.text(text)
        : /^(proxy-)?authorization$/.test(lower) ? `${/^(basic|bearer|digest) (?=\S)/i.exec(text)?.[0] ?? ''}${MASK}` : MASK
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
    // What the parts before say of the next one: a person, a person if it looks like an identifier, nothing.
    let link: 'person' | 'identifier' | null = null
    const path = parsed.pathname.split('/').map((part) => {
      let plain = part
      try { plain = decodeURIComponent(part) } catch { /* as it is */ }
      const field = words(plain)
      const named = isPersonal(plain) || isSecret(plain)
      const known = named || OBJECT_WORD.test(field) || LINK_WORD.test(field) || TRANSPORT_WORD.test(field)
      const person = !known && (link === 'person' || (link === 'identifier' && /\d{4}|(?=.*\d)(?=.*[a-z]).{8}/i.test(plain)))
      // `/users/7`, `/account/name`, `/user-991234`: the same as a field with that name.
      if (part && (person || (named && /\d{4}/.test(plain)))) {
        link = null
        this.learn(plain)
        for (const digits of plain.match(/\d{6,}/g) ?? []) this.learn(digits)
        return encodeURIComponent(MASK)
      }
      if (named) link = 'person'
      else if (TRANSPORT_WORD.test(field) && link) link = 'identifier'
      else if (link === 'identifier' || OBJECT_WORD.test(field)) link = null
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
      if (/^code(_\d*)?$/.test(words(name)) && at >= 0) {
        this.learn(plain(pair.slice(at + 1)))
        return `${safeName}=${MASK}`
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
      // ["login", "name", "password"], ["email", "value"]
      const first: unknown = value[0]
      if (value.length > 1 && reservedLabel(first) && !(AMBIGUOUS.test(first) && !value.some((item) => LONG_NUMBER.test(String(item))))) return [this.text(first), ...value.slice(1).map((item) => this.labelled(item, first, account, depth))]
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
      const [labelKey, label] = Object.entries(fields).find(([key, item]) => LABEL_FIELD.test(words(key)) && reservedLabel(item)) ?? []
      const login = typeof label === 'string' && LOGIN_WORD.test(words(label))
      const isLabelled = (key: string, item: unknown): boolean =>
        login ? key !== labelKey && !readableInLogin(words(key), item) : LABELLED_FIELD.test(words(key)) && !(typeof item === 'number' && AMBIGUOUS.test(String(label)) && !LONG_NUMBER.test(String(item)))
      return Object.fromEntries(Object.entries(fields).map(([key, item]) => [
        this.text(key),
        typeof label === 'string' && isLabelled(key, item) ? this.labelled(item, label, account, depth) : this.value(item, key, account || personal, depth + 1)
      ]))
    }
    const field = words(name)
    if (field === 'code' && !ERROR_CODE.test(String(value))) {
      this.learn(value)
      return MASK
    }
    if (typeof value === 'number') {
      if (this.seen.has(String(value))) return MASK
      if (!(personal || (account && /(^|_)(id|uid|number|no)$/.test(field))) || AMOUNT.test(field) || READABLE_IN_ACCOUNT.test(field)) return value
      this.learn(value)
      return MASK
    }
    const text = String(value)
    if ((personal || account) && text && !READABLE_IN_ACCOUNT.test(field) && !(AMOUNT.test(field) && /^-?[\d.,]+$/.test(text))) {
      // Not the names of the person: a team may have the same.
      if (ID_NAME.test(field) || /user|usuario|login|mail/.test(field)) this.learn(text)
      return MASK
    }
    const nested = this.nested(text, depth)
    return nested ?? this.text(text, name)
  }

  /** The value of a field named by another one. */
  private labelled(item: unknown, label: string, account: boolean, depth: number): unknown {
    if (!LOGIN_WORD.test(words(label))) return this.value(item, label, account, depth + 1)
    if (item === null || item === undefined || typeof item === 'boolean') return item
    this.learnLogin(item)
    return MASK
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

  /** A name and a password without their names, but also `success`: an ordinary word is only hidden here. */
  private learnLogin(value: unknown): void {
    if (value && typeof value === 'object') for (const item of Object.values(value)) this.learnLogin(item)
    else this.learn(value, /\d/.test(String(value)) && /[a-z]/i.test(String(value)))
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
    // A text or a number alone has no name that says what it is: a login token may be answered this way.
    if (typeof parsed === 'string' || typeof parsed === 'number') return { note: 'omitted' }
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
