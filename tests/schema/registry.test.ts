// RC-G04: the registry is versioned. A shape that changes without a new version fails, also when the document is rewritten.
import { createHash } from 'node:crypto'
import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { REGISTRY, type Endpoint } from '../../src/schema/registry'
import type { Shape } from '../../src/schema/shape'

const PATH = join(__dirname, '../../docs/providers/registro-schemi.md')

/** The fields a shape asks for. A check is known by its name: a different condition needs a different name. */
function fieldsOf(shape: Shape, path = ''): string[] {
  const at = path || '(resposta)'
  if (typeof shape === 'string') return [`${at}: ${shape}`]
  if ('fields' in shape) {
    const under = path ? `${path}.` : ''
    return [
      ...Object.entries(shape.fields).flatMap(([name, inner]) => fieldsOf(inner, under + name)),
      ...Object.entries(shape.optional ?? {}).flatMap(([name, inner]) => fieldsOf(inner, `${under}${name}?`))
    ]
  }
  if ('list' in shape) return fieldsOf(shape.list, `${path}[${shape.every ? 'tutti' : ''}]`)
  if ('items' in shape) return [...(shape.min ? [`${at}: almeno ${shape.min}`] : []), ...fieldsOf(shape.items, `${path}{}`)]
  if ('all' in shape) return shape.all.flatMap((inner) => fieldsOf(inner, path))
  if ('rows' in shape) return [`${path}${shape.named}: elenco`, ...fieldsOf(shape.rows, `${path}${shape.named}[tutti]`)]
  if ('check' in shape) return [`${path ? `${path}: ` : ''}«${shape.check}»`]
  return [shape.forms.map((form) => fieldsOf(form.shape, path).join(', ') || 'nessun mercato').join(' **oppure** ')]
}

const text = (endpoint: Endpoint): string => (endpoint.answer ? fieldsOf(endpoint.answer).join(', ') : 'non controllata')
const print = (endpoint: Endpoint): string => createHash('sha256').update(text(endpoint)).digest('hex').slice(0, 12)

function document(): string {
  const lines = [
    '# Registro degli schemi delle case usate tramite browser', '',
    'Generato da `tests/schema/registry.test.ts` a partire da `src/schema/registry.ts` (RC-G04). Non modificare a mano: `UPDATE_SCHEMA_REGISTRY=1 npx vitest run tests/schema`.', '',
    'Contiene solo gli indirizzi che il codice usa. I campi vengono dai lettori del codice, **non da traffico osservato**: nessuna registrazione reale è ancora disponibile. `a|b` = basta uno dei nomi; `?` = facoltativo; `[]` = elenco (errore solo se il campo manca in tutti gli elementi); `[tutti]` = elenco in cui basta un elemento errato; `{}` = parte variabile.', '',
    'Quando un campo richiesto risulta errato per il numero di letture di fila indicato in «Soglia», le capability elencate diventano BLOCKED e nessun nuovo ordine REAL parte verso quella casa. Lo sblocco avviene quando una risposta mostra di nuovo corretto quel campo; una risposta che non lo contiene, come un elenco vuoto, non conta.', ''
  ]
  for (const [house, endpoints] of Object.entries(REGISTRY)) {
    lines.push(`## ${house}`, '', '| Nome | Versione | Impronta | Richiesta | Soglia | Capability | Campi della risposta |', '|---|---|---|---|---|---|---|')
    for (const [name, endpoint] of Object.entries(endpoints)) {
      const query = [endpoint.with && `con \`${endpoint.with}\``, endpoint.without && `senza \`${endpoint.without}\``].filter(Boolean).join(', ')
      lines.push(`| ${name} | ${endpoint.version} | \`${print(endpoint)}\` | ${endpoint.method} \`${endpoint.path}\`${query ? ` (${query})` : ''} | ${endpoint.answer ? endpoint.after : '—'} | ${endpoint.answer ? endpoint.affects.join(', ') : '—'} | ${text(endpoint).replaceAll('|', '\\|')} |`)
    }
    lines.push('')
  }
  return lines.join('\n')
}

describe('schema registry', () => {
  const written = existsSync(PATH) ? readFileSync(PATH, 'utf8').replaceAll('\r\n', '\n') : ''

  it('a different answer has a different version', () => {
    const rows = [...written.matchAll(/^## (\w+)$|^\| (\w+) \| (\d+) \| `([0-9a-f]{12})`/gm)]
    let house = '' as keyof typeof REGISTRY
    let compared = 0
    for (const [, title, name, version, before] of rows) {
      if (title) { house = title as keyof typeof REGISTRY; continue }
      const endpoint = REGISTRY[house][name]
      if (!endpoint) continue
      compared++
      if (print(endpoint) !== before) expect(endpoint.version, `${house}/${name}: raise its version`).toBeGreaterThan(Number(version))
      else expect(endpoint.version, `${house}/${name}`).toBe(Number(version))
    }
    if (written) expect(compared).toBeGreaterThan(0)
  })

  it('docs/providers/registro-schemi.md is current (UPDATE_SCHEMA_REGISTRY=1 rewrites it)', () => {
    if (process.env.UPDATE_SCHEMA_REGISTRY === '1') writeFileSync(PATH, document())
    expect(readFileSync(PATH, 'utf8').replaceAll('\r\n', '\n')).toBe(document())
  })

  it('every address can block the orders', () => {
    for (const endpoints of Object.values(REGISTRY)) for (const endpoint of Object.values(endpoints)) {
      expect(endpoint.affects).toContain('placeOrder')
      expect(endpoint.affects).not.toContain('cancelOrder')
      expect(endpoint.after).toBeGreaterThanOrEqual(1)
    }
  })
})
