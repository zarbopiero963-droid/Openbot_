/**
 * RC-G04: what an answer must hold for the code that reads it. A field may have several names ("betId|orderId"): one is
 * enough. Only what is missing or unusable is reported: a field nobody declared is never an error.
 */
export type Kind =
  /** Text or number, not empty. */
  | 'id'
  | 'text'
  /** Number, or text that is one. */
  | 'amount'
  /** The same, also with a decimal comma. */
  | 'decimal'
  | 'number'
  /** The name is there, whatever its value. */
  | 'present'

export type Shape =
  | Kind
  | { fields: Record<string, Shape>; optional?: Record<string, Shape> }
  /** `every`: one wrong item is enough. Otherwise a field is wrong only when it is wrong in all the items: catalogues mix many kinds. */
  | { list: Shape; every?: boolean }
  /** Like a list, or an object whose names are identifiers. */
  | { items: Shape; min?: number }
  /** The rows of an answer that has more than one way to hold them: null when none is recognised. One wrong row is enough. */
  | { rows: Shape; named: string; from: (value: unknown) => unknown[] | null }
  /** The form that the parser would read: the first one recognised, otherwise the first one. */
  | { forms: Array<{ when: (value: unknown) => boolean; shape: Shape }> }
  /** `holds`: null when the answer says nothing about it. */
  | { check: string; holds: (value: unknown) => boolean | null }
  | { all: Shape[] }

export type Json = Record<string, unknown>
export function isRecord(value: unknown): value is Json {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

interface Seen { path: string; checked: number; wrong: number; strict: boolean }
type Tally = Map<string, Seen>

export const KINDS: Record<Exclude<Kind, 'present'>, (value: unknown) => boolean> = {
  id: (value) => (typeof value === 'string' && value.trim() !== '') || (typeof value === 'number' && Number.isFinite(value)),
  text: (value) => typeof value === 'string' && value.trim() !== '',
  amount: (value) => (typeof value === 'number' || (typeof value === 'string' && value.trim() !== '')) && Number.isFinite(Number(value)),
  decimal: (value) => KINDS.amount(typeof value === 'string' ? value.replace(',', '.') : value),
  number: (value) => typeof value === 'number' && Number.isFinite(value)
}

/** The first of the names that holds something, as the parsers do with `??`. */
export function field(record: Json, names: string): unknown {
  const list = names.split('|')
  return record[list.find((name) => record[name] !== undefined && record[name] !== null) ?? list[0]]
}

/** Counted apart for each kind of check: one that passes must not cover another on the same field. */
function note(tally: Tally, path: string, what: string, ok: boolean, strict: boolean): boolean {
  const key = `${what} ${path}`
  const seen = tally.get(key) ?? { path, checked: 0, wrong: 0, strict: false }
  seen.checked++
  if (!ok) seen.wrong++
  seen.strict ||= strict
  tally.set(key, seen)
  return ok
}

function walk(shape: Shape, value: unknown, path: string, strict: boolean, tally: Tally): void {
  const at = path || '(resposta)'
  if (typeof shape === 'string') {
    note(tally, at, shape, shape === 'present' || KINDS[shape](value), strict)
  } else if ('fields' in shape) {
    if (!note(tally, at, 'fields', isRecord(value), strict)) return
    const record = value as Json
    const under = path ? `${path}.` : ''
    for (const [names, inner] of Object.entries(shape.fields)) {
      if (inner === 'present') note(tally, under + names, 'present', names.split('|').some((name) => name in record), strict)
      else walk(inner, field(record, names), under + names, strict, tally)
    }
    for (const [names, inner] of Object.entries(shape.optional ?? {})) {
      const given = field(record, names)
      if (given !== undefined && given !== null) walk(inner, given, under + names, strict, tally)
    }
  } else if ('list' in shape) {
    if (note(tally, at, 'list', Array.isArray(value), strict)) for (const item of value as unknown[]) walk(shape.list, item, `${path}[]`, strict || shape.every === true, tally)
  } else if ('items' in shape) {
    const items = Array.isArray(value) ? value : isRecord(value) ? Object.values(value) : null
    if (note(tally, at, 'items', items !== null && items.length >= (shape.min ?? 0), strict)) for (const item of items!) walk(shape.items, item, `${path}{}`, strict, tally)
  } else if ('all' in shape) {
    for (const inner of shape.all) walk(inner, value, path, strict, tally)
  } else if ('rows' in shape) {
    const rows = shape.from(value)
    const under = `${path ? `${path}.` : ''}${shape.named}`
    if (note(tally, under, 'rows', rows !== null, true)) for (const row of rows!) walk(shape.rows, row, `${under}[]`, true, tally)
  } else if ('check' in shape) {
    const holds = shape.holds(value)
    if (holds !== null) note(tally, path ? `${path}: ${shape.check}` : shape.check, 'check', holds, strict)
  } else {
    walk((shape.forms.find((form) => form.when(value)) ?? shape.forms[0]).shape, value, path, strict, tally)
  }
}

export interface Verdict {
  /** Declared fields that the answers do not hold, sorted. */
  wrong: string[]
  /** Declared fields that the answers show to be good. One that is in neither list was not there to be seen. */
  confirmed: string[]
}

/** Judges together the answers of one reading. */
export function judge(shape: Shape, answers: unknown[]): Verdict {
  const tally: Tally = new Map()
  for (const answer of answers) walk(shape, answer, '', false, tally)
  const wrong = new Set<string>()
  const seen = new Set<string>()
  for (const item of tally.values()) {
    seen.add(item.path)
    if (item.strict ? item.wrong > 0 : item.wrong === item.checked) wrong.add(item.path)
  }
  return { wrong: [...wrong].sort(), confirmed: [...seen].filter((path) => !wrong.has(path)).sort() }
}

/** Empty: the code can read the answer. */
export function violations(shape: Shape, value: unknown): string[] {
  return judge(shape, [value]).wrong
}
