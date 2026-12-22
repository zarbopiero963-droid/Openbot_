/**
 * RC-B06: the only redaction of OpenBot. Every log line, diagnostic report and error shown to the user
 * passes here. Two layers: the exact values known to the app, then the shapes of a secret.
 */
export const MASK = '***MASKED***'

/** Shorter values are not replaced everywhere: they would also hide ordinary text. */
const MIN_KNOWN_LENGTH = 8
const known = new Set<string>()

export function registerSecret(value: string | null | undefined): void {
  const text = value?.trim()
  if (!text || text.length < MIN_KNOWN_LENGTH) return
  // toWellFormed: a broken character pasted by mistake must not make the encoding throw.
  for (const form of [text, encodeURIComponent(text.toWellFormed()), JSON.stringify(text).slice(1, -1)]) known.add(form)
}

const NAMES =
  'token|authorization|cookie|passw(?:or)?d|senha|secret|credential|session|sessao|ssoid|jwt|api[_-]?key|chave[_-]?api|x-authentication|x-application'

const SENSITIVE_NAME = new RegExp(NAMES, 'i')

/** Name of a header, JSON field or parameter whose value must never be shown. */
export function isSensitiveName(name: string): boolean {
  return SENSITIVE_NAME.test(name)
}

const QUOTE = String.raw`\\{0,8}["']`
// Bounded repetitions only: network bodies can be long.
const NAME_AND_SEPARATOR = String.raw`((?:${NAMES})[\w-]{0,40})(?:${QUOTE})?\s{0,5}[:=]\s{0,5}`

const RULES: Array<[RegExp, string]> = [
  // Credentials in the address: https://user:password@host
  [/(\w:\/\/)[^\s/@"']{1,300}@/g, `$1${MASK}@`],
  // The whole cookie list, not only the first one.
  [new RegExp(String.raw`\b((?:set-)?cookie)(?:${QUOTE})?\s{0,5}[:=]\s{0,5}(?:${QUOTE})?[^"'\r\n]+`, 'gi'), `$1=${MASK}`],
  // Authorization: with or without a scheme (4casters sends the raw key).
  [
    new RegExp(String.raw`\b(authorization)(?:${QUOTE})?\s{0,5}[:=]\s{0,5}(?:${QUOTE})?(?:(?:bearer|basic|token|apikey)\s+)?[^\s"'\\,;]+`, 'gi'),
    `$1=${MASK}`
  ],
  // name="value with spaces"
  [new RegExp(String.raw`${NAME_AND_SEPARATOR}(?:"(?:[^"\\]|\\.){0,2000}"|'(?:[^'\\]|\\.){0,2000}')`, 'gi'), `$1=${MASK}`],
  // name=value
  [new RegExp(String.raw`${NAME_AND_SEPARATOR}(?:${QUOTE})?[^\s"'\\&,;(){}\[\]]+`, 'gi'), `$1=${MASK}`],
  [/\b(bearer)\s+[\w.~+/=-]+/gi, `$1=${MASK}`],
  // Shapes: JWT, 4casters key (its Key ID is public), Telegram bot token.
  [/(?<![\w-])eyJ[\w-]{5,}\.[\w-]+(?:\.[\w-]*)?/g, MASK],
  [/\b(4ck_[\w-]{8})_[\w-]+/g, `$1_${MASK}`],
  [/\d{6,12}(?::|%3A)[\w-]{30,}/gi, MASK]
]

export function redact(text: string): string {
  let result = text
  for (const value of [...known].sort((a, b) => b.length - a.length)) result = result.replaceAll(value, MASK)
  for (const [pattern, replacement] of RULES) result = result.replace(pattern, replacement)
  return result
}

export function redactError(error: unknown): string {
  return redact(error instanceof Error ? error.message : String(error))
}
