/**
 * RC-B06: the only redaction of OpenBot. Every log line, diagnostic report and error shown to the user
 * passes here. Two layers: the exact values known to the app, then the shapes of a secret.
 */
export const MASK = '***MASKED***'

/** Shorter values are not replaced everywhere: they would also hide ordinary text. */
const MIN_KNOWN_LENGTH = 8
/** Rotated session tokens must not make every log line slower. The values in use are registered again at each read. */
const MAX_KNOWN = 300
const known = new Set<string>()
let ordered: string[] | null = null

export function registerSecret(value: string | null | undefined): void {
  const text = value?.trim()
  if (!text || text.length < MIN_KNOWN_LENGTH) return
  // toWellFormed: a broken character pasted by mistake must not make the encoding throw.
  for (const form of [text, encodeURIComponent(text.toWellFormed()), JSON.stringify(text).slice(1, -1)]) {
    if (!known.delete(form)) ordered = null
    known.add(form)
  }
  for (const oldest of known) {
    if (known.size <= MAX_KNOWN) break
    known.delete(oldest)
    ordered = null
  }
}

const NAMES =
  'token|authorization|cookie|passw(?:or)?d|senha|secret|credential|session|sessao|ssoid|jwt|api[ _-]?key|chave(?:[ _-]da)?[ _-]?api|x-authentication|x-application'

const SENSITIVE_NAME = new RegExp(NAMES, 'i')

/** Name of a header, JSON field or parameter whose value must never be shown. */
export function isSensitiveName(name: string): boolean {
  return SENSITIVE_NAME.test(name)
}

const QUOTE = String.raw`\\{0,8}["']`
// Bounded repetitions only: network bodies can be long.
const SEPARATOR = String.raw`(?:${QUOTE})?\s{0,5}(?:[:=]|%3A|%3D)\s{0,5}`
const NAME_AND_SEPARATOR = String.raw`((?:${NAMES})[\w-]{0,40})${SEPARATOR}`
const QUOTED = String.raw`(?:"(?:[^"\\]|\\.){0,2000}"|'(?:[^'\\]|\\.){0,2000}')`

const RULES: Array<[RegExp, string]> = [
  // Credentials in the address: https://user:password@host
  [/(\w:\/\/)[^\s/@"']{1,300}@/g, `$1${MASK}@`],
  // ["authorization","value"] and {"name":"api_token","value":"value"}
  [new RegExp(String.raw`(["'](?:[\w-]{0,40})(?:${NAMES})[\w-]{0,40}["']\s{0,5},\s{0,5}(?:["']value["']\s{0,5}:\s{0,5})?)${QUOTED}(?!\s{0,5}:)`, 'gi'), `$1"${MASK}"`],
  // {"value":"value","name":"api_token"}
  [new RegExp(String.raw`(["']value["']\s{0,5}:\s{0,5})${QUOTED}(?=\s{0,5},\s{0,5}["']name["']\s{0,5}:\s{0,5}["'][\w-]{0,40}(?:${NAMES}))`, 'gi'), `$1"${MASK}"`],
  // token={value}
  [new RegExp(String.raw`${NAME_AND_SEPARATOR}\{[^\s{}"':]{1,2000}\}`, 'gi'), `$1=${MASK}`],
  // "tokens":["value", …]
  [new RegExp(String.raw`${NAME_AND_SEPARATOR}\[[^\]]{0,2000}\]?`, 'gi'), `$1=${MASK}`],
  // The whole cookie list, not only the first one: a quoted value, else up to the end of the line.
  [new RegExp(String.raw`\b((?:set-)?cookie)${SEPARATOR}(?:${QUOTED}(?:\s{0,5};[^\r\n]*)?|(?!\*{3}MASKED)[^\r\n]+)`, 'gi'), `$1=${MASK}`],
  // Digest: every parameter up to the end of the line.
  [new RegExp(String.raw`\b(authorization)${SEPARATOR}digest\s[^\r\n]+`, 'gi'), `$1=${MASK}`],
  // An unquoted password can hold spaces.
  [new RegExp(String.raw`(passw(?:or)?d|senha)${SEPARATOR}(?!\*{3}MASKED)[^\s"'\\&,;(){}\[\]][^"'\\&,;\r\n]*`, 'gi'), `$1=${MASK}`],
  // Authorization: with or without a scheme (4casters sends the raw key).
  [
    new RegExp(String.raw`\b(authorization)${SEPARATOR}(?:${QUOTE})?(?:(?:bearer|basic|token|apikey)\s+|[a-z][\w-]{0,30}\s{1,5}(?=[^\s"'\\,;]{8}))?[^\s"'\\,;]+`, 'gi'),
    `$1=${MASK}`
  ],
  // name="value with spaces"
  [new RegExp(String.raw`${NAME_AND_SEPARATOR}${QUOTED}`, 'gi'), `$1=${MASK}`],
  // name=value, with or without a scheme before the value
  [new RegExp(String.raw`${NAME_AND_SEPARATOR}(?:${QUOTE})?(?:(?:bearer|basic|token|apikey)\s{1,5})?[^\s"'\\&,;(){}\[\]]+`, 'gi'), `$1=${MASK}`],
  [/\b(bearer)\s+[\w.~+/=-]+/gi, `$1=${MASK}`],
  // Shapes: JWT, 4casters key (its Key ID is public), Telegram bot token.
  [/(?<![\w-])eyJ[\w-]{5,}\.[\w-]+(?:\.[\w-]*)?/g, MASK],
  [/\b(4ck_[\w-]{8})_[\w-]+/g, `$1_${MASK}`],
  [/\d{6,12}(?::|%3A)[\w-]{30,}/gi, MASK]
]

export function redact(text: string): string {
  let result = text
  ordered ??= [...known].sort((a, b) => b.length - a.length)
  for (const value of ordered) result = result.replaceAll(value, MASK)
  for (const [pattern, replacement] of RULES) result = result.replace(pattern, replacement)
  return result
}

export function redactError(error: unknown): string {
  return redact(error instanceof Error ? error.message : String(error))
}

/** Fields that hold a text written by a program or by a provider. The others are data the user may edit and save again. */
const TEXT_FIELDS = new Set(['error', 'lastError', 'message', 'statusMessage', 'detail', 'reason', 'notice'])

/** Copy of a value for the interface, with every text field redacted at any depth. */
export function withRedactedTexts<T>(value: T): T {
  if (Array.isArray(value)) return value.map((item) => withRedactedTexts<unknown>(item)) as T
  if (value === null || typeof value !== 'object') return value
  const prototype: unknown = Object.getPrototypeOf(value)
  if (prototype !== Object.prototype && prototype !== null) return value
  return Object.fromEntries(
    Object.entries(value).map(([name, item]) => [
      name,
      typeof item === 'string' ? (TEXT_FIELDS.has(name) ? redact(item) : item) : withRedactedTexts<unknown>(item)
    ])
  ) as T
}
