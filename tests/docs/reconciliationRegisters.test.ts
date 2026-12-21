// Automatic consistency check of the reconciliation registers (AGENTS.md §14.4, DT-006).
// Positive check on the repository, plus counter-proofs on altered copies: each rule must detect its defect.
import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync, mkdirSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
// @ts-expect-error -- plain ESM script without type declarations
import { checkRegisters } from '../../scripts/reconciliation/check-registers.mjs'

const ROOT = resolve(__dirname, '..', '..')
const R = 'docs/reconciliation'

type Result = { errors: string[]; stats: Record<string, number> }
const run = (root: string): Result => checkRegisters(root) as Result

describe('reconciliation registers — repository', () => {
  it('the current registers pass every rule', () => {
    const { errors, stats } = run(ROOT)
    expect(errors).toEqual([])
    expect(stats.cards).toBeGreaterThanOrEqual(77)
    expect(stats.followUps).toBeGreaterThanOrEqual(46)
  })
})

describe('reconciliation registers — counter-proofs on altered copies', () => {
  let dir: string
  const file = (p: string): string => join(dir, p)
  const edit = (p: string, from: string | RegExp, to: string): void => {
    const s = readFileSync(file(p), 'utf8').replace(/\r\n/g, '\n')
    const out = s.replace(from, to)
    expect(out, `alterazione non applicata a ${p}`).not.toBe(s)
    writeFileSync(file(p), out)
  }
  const errorsMatching = (re: RegExp): string[] => run(dir).errors.filter((e) => re.test(e))
  // State-independent values (they change at every merge): read them from the copy under test.
  const residue = (): number => {
    const m = readFileSync(file(`${R}/13-conteggio-pr.md`), 'utf8').match(/PR residue complessive: (\d+)\*\*/)
    expect(m, 'totale residuo non trovato in 13-conteggio-pr.md').not.toBeNull()
    return Number(m![1])
  }
  const firstOpenCard = (): string => {
    const m = readFileSync(file(`${R}/08-roadmap.md`), 'utf8').match(/~~ → (RC-[A-Z]+\d{2}) →/)
    expect(m, 'nessuna scheda aperta dopo una barrata nella roadmap').not.toBeNull()
    return m![1]
  }

  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), 'openbot-registers-'))
    mkdirSync(join(dir, 'scripts', 'reconciliation'), { recursive: true })
    cpSync(join(ROOT, R), join(dir, R), { recursive: true })
    cpSync(join(ROOT, 'AGENTS.md'), join(dir, 'AGENTS.md'))
    cpSync(join(ROOT, 'scripts/reconciliation/check-registers.mjs'), join(dir, 'scripts/reconciliation/check-registers.mjs'))
    expect(run(dir).errors).toEqual([])
  })
  afterEach(() => rmSync(dir, { recursive: true, force: true }))

  it('detects a duplicated follow-up ID', () => {
    edit(`${R}/18-follow-up-register.md`, '### FU-G01-B\n', '### FU-G01-M\n')
    expect(errorsMatching(/ID duplicato FU-G01-M/)).not.toHaveLength(0)
  })

  it('detects a state outside the allowed list', () => {
    edit(`${R}/18-follow-up-register.md`, /(### FU-R03-A[\s\S]*?- \*\*Stato:\*\* )COVERED_BY_EXISTING_CARD/, '$1DONE')
    expect(errorsMatching(/FU-R03-A: stato non ammesso/)).not.toHaveLength(0)
  })

  it('detects a destination card that does not exist', () => {
    edit(`${R}/18-follow-up-register.md`, /(### FU-CI-NSIS[\s\S]*?- \*\*Scheda:\*\* )RC-R03/, '$1RC-Z99')
    expect(errorsMatching(/scheda inesistente RC-Z99/)).not.toHaveLength(0)
  })

  it('detects an open follow-up without destination', () => {
    edit(`${R}/18-follow-up-register.md`, /(### FU-R03-A[\s\S]*?- \*\*Scheda:\*\* )RC-N02/, '$1—')
    expect(errorsMatching(/FU-R03-A: voce aperta senza scheda/)).not.toHaveLength(0)
  })

  it('detects NOT_APPLICABLE without a reason and RESOLVED without evidence', () => {
    edit(`${R}/18-follow-up-register.md`, /(### FU-B01-C[\s\S]*?- \*\*Motivazione dello stato:\*\* )[^\n]+/, '$1—')
    edit(`${R}/18-follow-up-register.md`, /(### FU-N03-D[\s\S]*?- \*\*Evidenze della risoluzione:\*\* )[^\n]+/, '$1—')
    expect(errorsMatching(/FU-B01-C: NOT_APPLICABLE senza motivazione/)).not.toHaveLength(0)
    expect(errorsMatching(/FU-N03-D: RESOLVED senza «Evidenze/)).not.toHaveLength(0)
  })

  it('detects an Issue field inconsistent with the destination card (review #91, M-3)', () => {
    edit(`${R}/18-follow-up-register.md`, /(### FU-H03-E[\s\S]*?- \*\*Issue:\*\* )#47/, '$1#48')
    expect(errorsMatching(/FU-H03-E: issue #47 della scheda RC-H11 assente/)).not.toHaveLength(0)
  })

  it('detects a required test that is not planned in the Test Master Plan', () => {
    edit(`${R}/10-test-master-plan.md`, /^\| T-H07-FU-01 \|[^\n]*\n/m, '')
    const errs = run(dir).errors
    expect(errs.some((e) => /test non pianificato nel TMP T-H07-FU-01/.test(e))).toBe(true)
    expect(errs.some((e) => /TMP: totale dichiarato/.test(e))).toBe(true)
  })

  it('detects summary rows inconsistent with the detailed entries', () => {
    edit(`${R}/18-follow-up-register.md`, /^\| FU-R03-A \| ([^|]+)\| P3 \| COVERED_BY_EXISTING_CARD \|/m, '| FU-R03-A | $1| P3 | BLOCKED |')
    expect(errorsMatching(/stato di FU-R03-A incoerente/)).not.toHaveLength(0)
  })

  it('detects a circular dependency between cards', () => {
    edit(`${R}/08-roadmap.md`, /(\| RC-R01 \|[^\n]*\| )RC-H03( \| #88 \|)/, '$1RC-H03, RC-R03$2')
    edit(`${R}/08-roadmap.md`, /(\| RC-R03 \|[^\n]*\| )—( \| #90 \|)/, '$1RC-R01$2')
    expect(errorsMatching(/dipendenza circolare/)).not.toHaveLength(0)
  })

  it('detects a card scheduled before one of its dependencies and a missing dependency', () => {
    edit(`${R}/08-roadmap.md`, /(\| RC-R01 \|[^\n]*\| )RC-H03( \| #88 \|)/, '$1RC-H03, RC-C01, RC-X01$2')
    expect(errorsMatching(/RC-R01 precede la sua dipendenza RC-C01/)).not.toHaveLength(0)
    expect(errorsMatching(/dipendenza inesistente: RC-R01 → RC-X01/)).not.toHaveLength(0)
    expect(errorsMatching(/scheda RC-R01: dipendenze diverse dalla roadmap/)).not.toHaveLength(0)
  })

  it('detects totals inconsistent with the roadmap', () => {
    const n = residue()
    edit(`${R}/13-conteggio-pr.md`, `PR residue complessive: ${n}**`, `PR residue complessive: ${n - 2}**`)
    expect(errorsMatching(new RegExp(`PR residue = ${n - 2}, atteso ${n}`))).not.toHaveLength(0)
  })

  it('detects a duplicated card and a card file missing from the roadmap', () => {
    cpSync(file(`${R}/09-schede/RC-R03.md`), file(`${R}/09-schede/RC-R04.md`))
    const errs = run(dir).errors
    expect(errs.some((e) => /RC-R04 assente dalla roadmap/.test(e))).toBe(true)
    expect(errs.some((e) => /RC-R04\.md: identificativo RC-R03 diverso/.test(e))).toBe(true)
  })

  it('detects a completed card not reflected in the progress table', () => {
    const id = firstOpenCard()
    edit(`${R}/08-roadmap.md`, `→ ${id} →`, `→ ~~${id}~~ →`)
    expect(errorsMatching(new RegExp(`${id} barrata nella roadmap ma non COMPLETATA`))).not.toHaveLength(0)
  })

  it('accepts CRLF line endings (Windows checkout)', () => {
    for (const p of [`${R}/08-roadmap.md`, `${R}/18-follow-up-register.md`, `${R}/13-conteggio-pr.md`, `${R}/09-schede/RC-R02.md`]) {
      writeFileSync(file(p), readFileSync(file(p), 'utf8').replace(/\r?\n/g, '\r\n'))
    }
    expect(run(dir).errors).toEqual([])
    const n = residue()
    edit(`${R}/13-conteggio-pr.md`, `PR residue complessive: ${n}**`, `PR residue complessive: ${n - 2}**`)
    expect(errorsMatching(new RegExp(`PR residue = ${n - 2}, atteso ${n}`))).not.toHaveLength(0)
  })

  it('imports and runs the check script itself when checked out with CRLF line endings (Windows)', async () => {
    // Counter-proof of the Windows failure on 1cab82a (shebang + CRLF → SyntaxError at import).
    const script = file('scripts/reconciliation/check-registers.crlf.mjs')
    writeFileSync(script, readFileSync(join(ROOT, 'scripts/reconciliation/check-registers.mjs'), 'utf8').replace(/\r?\n/g, '\r\n'))
    const mod = (await import(pathToFileURL(script).href)) as { checkRegisters: (root: string) => Result }
    expect(mod.checkRegisters(dir).errors).toEqual([])
  })

  it('checks references with the docs/reconciliation/ and ../ prefixes', () => {
    edit('AGENTS.md', 'docs/reconciliation/18-follow-up-register.md', 'docs/reconciliation/19-inesistente.md')
    edit(`${R}/09-schede/RC-C02.md`, '../18-follow-up-register.md', '../19-altro-inesistente.md')
    expect(errorsMatching(/AGENTS\.md: riferimento rotto docs\/reconciliation\/19-inesistente\.md/)).not.toHaveLength(0)
    expect(errorsMatching(/RC-C02\.md: riferimento rotto \.\.\/19-altro-inesistente\.md/)).not.toHaveLength(0)
  })

  it('fails loudly when a roadmap table loses its dependency column', () => {
    edit(`${R}/08-roadmap.md`, "| ID | Fase | Priorità | Classe | Titolo | Inserimento nell'ordine | Dipende da | Issue |\n|---|---|---|---|---|---|---|---|\n| RC-R01",
      "| ID | Fase | Priorità | Classe | Titolo | Inserimento nell'ordine | Dipendenze | Issue |\n|---|---|---|---|---|---|---|---|\n| RC-R01")
    expect(errorsMatching(/intestazione di tabella senza le colonne/)).not.toHaveLength(0)
  })

  it('detects a broken reference to a reconciliation document', () => {
    edit(`${R}/README.md`, /$/, '\nVedi `19-inesistente.md`.\n')
    expect(errorsMatching(/riferimento rotto 19-inesistente\.md/)).not.toHaveLength(0)
  })
})
