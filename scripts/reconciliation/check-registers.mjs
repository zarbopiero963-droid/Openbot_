// Automatic consistency check of the reconciliation registers (AGENTS.md §14.4).
// No external dependencies: Node built-ins only. Run: node scripts/reconciliation/check-registers.mjs [repoRoot]
// Exit code 0 = PASS, 1 = at least one error (each error printed on its own line).
import { readFileSync, readdirSync, existsSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

export const STATES = [
  'OPEN', 'PLANNED', 'IN_PROGRESS', 'COVERED_BY_EXISTING_CARD', 'DEDICATED_PR_REQUIRED', 'BLOCKED',
  'WAITING_EXTERNAL', 'OWNER_DECISION_REQUIRED', 'RESOLVED', 'VERIFIED', 'DUPLICATE', 'SUPERSEDED', 'NOT_APPLICABLE'
]
const CLOSED = new Set(['RESOLVED', 'VERIFIED', 'DUPLICATE', 'SUPERSEDED', 'NOT_APPLICABLE'])
const NEEDS_REASON = new Set(['DUPLICATE', 'SUPERSEDED', 'NOT_APPLICABLE'])
const NO_CARD_OK = new Set(['OWNER_DECISION_REQUIRED', 'WAITING_EXTERNAL', 'BLOCKED'])
export const REGISTER_FIELDS = [
  'Titolo', 'Data di individuazione', 'Fonte originale', 'URL', 'Commit di riferimento', 'Provider o componente',
  'Descrizione tecnica', 'Impatto funzionale', 'Impatto finanziario potenziale', 'Impatto sulla sicurezza', 'Gravità',
  'Priorità', 'Stato', 'Motivazione dello stato', 'Dipendenze', 'Issue', 'Scheda', 'PR prevista', 'Test richiesti',
  'Criteri di accettazione', 'Certificazione richiesta', 'Autorizzazioni esterne', 'Evidenze della risoluzione',
  'Commit finale', 'Revisione indipendente', 'Data di chiusura'
]
const CARD_RE = /RC-(?:NP|[A-Z])\d{2}/g
const EMPTY = new Set(['', '—', '-'])

const cells = (line) => line.trim().replace(/^\|/, '').replace(/\|$/, '').split(/(?<!\\)\|/).map((c) => c.trim())
const cardsIn = (text) => [...new Set(text.match(CARD_RE) ?? [])]

export function parseRoadmap(text) {
  const cards = new Map()
  const errors = []
  // Columns are located from the header of each table, so a layout change fails loudly instead of silently.
  let cols = null
  for (const line of text.split('\n')) {
    if (!line.startsWith('|')) { cols = null; continue }
    const c = cells(line)
    if (c.includes('ID') && c.includes('Classe')) {
      cols = { id: c.indexOf('ID'), cls: c.indexOf('Classe'), priority: c.indexOf('Priorità'), deps: c.indexOf('Dipende da'), issue: c.indexOf('Issue') }
      if (Object.values(cols).some((i) => i < 0)) errors.push(`roadmap: intestazione di tabella senza le colonne ID/Classe/Priorità/Dipende da/Issue: ${line.trim()}`)
      continue
    }
    if (!/^\|\s*(\d+\s*\|\s*)?RC-/.test(line)) continue
    if (!cols) { errors.push(`roadmap: riga di scheda fuori da una tabella con intestazione: ${line.trim().slice(0, 60)}`); continue }
    const id = c[cols.id]
    if (!/^RC-(?:NP|[A-Z])\d{2}$/.test(id ?? '')) { errors.push(`roadmap: colonna ID non valida nella riga: ${line.trim().slice(0, 60)}`); continue }
    if (cards.has(id)) errors.push(`roadmap: scheda duplicata ${id}`)
    cards.set(id, { id, priority: c[cols.priority], cls: c[cols.cls], deps: cardsIn(c[cols.deps] ?? ''), issue: c[cols.issue] })
  }
  const m = text.match(/## Ordine cronologico completo[^\n]*\n+([^\n]+)/)
  const order = m ? m[1].split('→').map((s) => s.trim()) : []
  const completed = new Set(order.filter((s) => /^~~.*~~$/.test(s)).map((s) => s.replace(/~/g, '')))
  return { cards, order: order.map((s) => s.replace(/~/g, '')), completed, errors }
}

export function parseRegister(text) {
  const entries = []
  const blocks = text.split(/^### /m).slice(1)
  for (const b of blocks) {
    const lines = b.split('\n')
    const id = lines[0].trim()
    if (!/^FU-/.test(id)) continue
    const fields = {}
    for (const l of lines.slice(1)) {
      const fm = l.match(/^- \*\*(.+?):\*\* ?(.*)$/)
      if (fm) fields[fm[1]] = fm[2].trim()
    }
    entries.push({ id, fields })
  }
  const summary = []
  const sec = text.split('## 2. Riepilogo')[1]?.split('\n## ')[0] ?? ''
  for (const l of sec.split('\n')) {
    if (!/^\| FU-/.test(l)) continue
    const c = cells(l)
    summary.push({ id: c[0], priority: c[2], state: c[3] })
  }
  return { entries, summary }
}

export function checkRegisters(root) {
  const errors = []
  // CRLF is normalised: Windows checkouts may convert line endings (core.autocrlf).
  const rd = (p) => readFileSync(join(root, p), 'utf8').replace(/\r\n/g, '\n')
  const R = 'docs/reconciliation'

  // 1. Cards and roadmap
  const roadmap = parseRoadmap(rd(`${R}/08-roadmap.md`))
  errors.push(...roadmap.errors)
  const files = readdirSync(join(root, R, '09-schede')).filter((f) => f.endsWith('.md'))
  const fileIds = new Set()
  for (const f of files) {
    const id = f.replace(/\.md$/, '')
    const body = rd(`${R}/09-schede/${f}`)
    const m = body.match(/### 1\. Identificativo\s+(\S+)/)
    if (m && m[1] !== id) errors.push(`scheda ${f}: identificativo ${m[1]} diverso dal nome del file`)
    fileIds.add(id)
    const dm = body.match(/### 16\. Dipendenze\n([^\n]*)/)
    const road = roadmap.cards.get(id)
    if (dm && road) {
      const cardDeps = cardsIn(dm[1])
      const diff = [...road.deps.filter((d) => !cardDeps.includes(d)), ...cardDeps.filter((d) => !road.deps.includes(d))]
      if (diff.length) errors.push(`scheda ${id}: dipendenze diverse dalla roadmap (${diff.join(', ')})`)
    }
  }
  for (const id of roadmap.cards.keys()) if (!fileIds.has(id)) errors.push(`roadmap: ${id} senza file in 09-schede`)
  for (const id of fileIds) if (!roadmap.cards.has(id)) errors.push(`09-schede: ${id} assente dalla roadmap`)

  // 2. Dependencies: exist, acyclic, respected by the chronological order
  for (const c of roadmap.cards.values()) {
    for (const d of c.deps) if (!roadmap.cards.has(d)) errors.push(`dipendenza inesistente: ${c.id} → ${d}`)
  }
  const state = new Map()
  const visit = (id, path) => {
    if (state.get(id) === 2) return
    if (state.get(id) === 1) { errors.push(`dipendenza circolare: ${[...path, id].join(' → ')}`); return }
    state.set(id, 1)
    for (const d of roadmap.cards.get(id)?.deps ?? []) if (roadmap.cards.has(d)) visit(d, [...path, id])
    state.set(id, 2)
  }
  for (const id of roadmap.cards.keys()) visit(id, [])
  const pos = new Map()
  roadmap.order.forEach((id, i) => { if (pos.has(id)) errors.push(`ordine cronologico: ${id} ripetuta`); pos.set(id, i) })
  for (const id of roadmap.cards.keys()) if (!pos.has(id)) errors.push(`ordine cronologico: ${id} mancante`)
  for (const id of pos.keys()) if (!roadmap.cards.has(id)) errors.push(`ordine cronologico: ${id} non è una scheda`)
  for (const c of roadmap.cards.values()) {
    for (const d of c.deps) if (pos.has(d) && pos.has(c.id) && pos.get(d) > pos.get(c.id)) errors.push(`ordine cronologico: ${c.id} precede la sua dipendenza ${d}`)
  }

  // 3. Counts (13-conteggio-pr.md) consistent with the roadmap
  const total = roadmap.cards.size
  const mand = [...roadmap.cards.values()].filter((c) => c.cls === 'OBBLIGATORIO')
  const cond = [...roadmap.cards.values()].filter((c) => c.cls === 'CONDIZIONATO')
  const done = roadmap.completed
  const doneMand = mand.filter((c) => done.has(c.id)).length
  const doneCond = cond.filter((c) => done.has(c.id)).length
  if (mand.length + cond.length !== total) errors.push(`roadmap: classi non riconosciute (${total} schede, ${mand.length} obbligatorie, ${cond.length} condizionate)`)
  const count = rd(`${R}/13-conteggio-pr.md`)
  const num = (re, label) => { const m = count.match(re); if (!m) { errors.push(`13-conteggio: valore «${label}» non trovato`); return NaN } return Number(m[1]) }
  const expect = (got, want, label) => { if (!Number.isNaN(got) && got !== want) errors.push(`13-conteggio: ${label} = ${got}, atteso ${want}`) }
  expect(num(/Totale complessivo aggiornato: (\d+)\*\*/, 'totale'), total, 'totale complessivo')
  expect(num(/Totale complessivo aggiornato: \d+\*\*[^\n]*?obbligatorie \*\*(\d+)\*\*/, 'obbligatorie'), mand.length, 'obbligatorie')
  expect(num(/Totale complessivo aggiornato: \d+\*\*[^\n]*?condizionate \*\*(\d+)\*\*/, 'condizionate'), cond.length, 'condizionate')
  expect(num(/\*\*PR completate: (\d+)\. /, 'PR completate'), done.size, 'PR completate')
  expect(num(/PR residue complessive: (\d+)\*\*/, 'residue'), total - done.size, 'PR residue')
  expect(num(/PR residue complessive: \d+\*\* — obbligatorie \*\*(\d+)\*\*/, 'residue obbligatorie'), mand.length - doneMand, 'residue obbligatorie')
  expect(num(/PR residue complessive: \d+\*\* — obbligatorie \*\*\d+\*\*, condizionate \*\*(\d+)\*\*/, 'residue condizionate'), cond.length - doneCond, 'residue condizionate')
  const progress = new Set([...count.matchAll(/^\| (RC-(?:NP|[A-Z])\d{2}) \([^)]*\) \|[^\n]*\| COMPLETATA/gm)].map((m) => m[1]))
  for (const id of done) if (!progress.has(id)) errors.push(`13-conteggio: ${id} barrata nella roadmap ma non COMPLETATA nell'avanzamento`)
  for (const id of progress) if (!done.has(id)) errors.push(`roadmap: ${id} COMPLETATA nell'avanzamento ma non barrata nell'ordine cronologico`)

  // 4. Test Master Plan
  const tmp = rd(`${R}/10-test-master-plan.md`)
  const testRows = [...tmp.matchAll(/^\| (T-[A-Z0-9]+(?:-FU)?-\d+) \|[^|]*\| ([^|]+) \|/gm)]
  const testIds = new Set()
  const cardsWithTests = new Set()
  for (const m of testRows) {
    if (testIds.has(m[1])) errors.push(`TMP: test duplicato ${m[1]}`)
    testIds.add(m[1])
    for (const c of cardsIn(m[2])) cardsWithTests.add(c)
  }
  for (const id of roadmap.cards.keys()) if (!cardsWithTests.has(id)) errors.push(`TMP: nessun test per ${id}`)
  const tot = tmp.match(/Totale test pianificati: (\d+)/)
  if (!tot) errors.push('TMP: totale dei test non trovato')
  else if (Number(tot[1]) !== testIds.size) errors.push(`TMP: totale dichiarato ${tot[1]}, test presenti ${testIds.size}`)

  // 5. Follow-up register
  const reg = parseRegister(rd(`${R}/18-follow-up-register.md`))
  const seen = new Set()
  for (const { id, fields } of reg.entries) {
    if (!/^FU-[A-Z0-9]+-[A-Z0-9]+$/.test(id)) errors.push(`registro: ID non valido ${id}`)
    if (seen.has(id)) errors.push(`registro: ID duplicato ${id}`)
    seen.add(id)
    for (const f of REGISTER_FIELDS) if (!(f in fields) || fields[f] === '') errors.push(`registro ${id}: campo «${f}» mancante`)
    const st = fields['Stato']
    if (!STATES.includes(st)) errors.push(`registro ${id}: stato non ammesso «${st}»`)
    if (!/^P[0-3]\b/.test(fields['Priorità'] ?? '')) errors.push(`registro ${id}: priorità non valida`)
    if (NEEDS_REASON.has(st) && EMPTY.has(fields['Motivazione dello stato'] ?? '')) errors.push(`registro ${id}: ${st} senza motivazione`)
    const cardRefs = cardsIn(fields['Scheda'] ?? '')
    for (const c of cardRefs) if (!roadmap.cards.has(c)) errors.push(`registro ${id}: scheda inesistente ${c}`)
    // The issue of every destination card (from the roadmap) must be listed in the entry's Issue field.
    for (const c of cardRefs) {
      const iss = roadmap.cards.get(c)?.issue
      if (iss && /^#\d+$/.test(iss) && !(fields['Issue'] ?? '').split(/[^#\d]+/).includes(iss)) errors.push(`registro ${id}: issue ${iss} della scheda ${c} assente dal campo Issue`)
    }
    if (!CLOSED.has(st) && !NO_CARD_OK.has(st) && cardRefs.length === 0) errors.push(`registro ${id}: voce aperta senza scheda di destinazione`)
    if (!CLOSED.has(st) && EMPTY.has(fields['Issue'] ?? '')) errors.push(`registro ${id}: voce aperta senza issue`)
    if (st === 'COVERED_BY_EXISTING_CARD' || st === 'PLANNED') {
      for (const c of cardRefs) if (done.has(c)) errors.push(`registro ${id}: ${st} su scheda già completata ${c}`)
    }
    if (st === 'RESOLVED' || st === 'VERIFIED') {
      for (const f of ['Evidenze della risoluzione', 'Data di chiusura', 'Revisione indipendente']) if (EMPTY.has(fields[f] ?? '')) errors.push(`registro ${id}: ${st} senza «${f}»`)
    }
    for (const t of (fields['Test richiesti'] ?? '').match(/T-[A-Z0-9]+(?:-FU)?-\d+/g) ?? []) if (!testIds.has(t)) errors.push(`registro ${id}: test non pianificato nel TMP ${t}`)
  }
  const sumIds = new Set()
  for (const s of reg.summary) {
    if (sumIds.has(s.id)) errors.push(`registro, riepilogo: riga duplicata ${s.id}`)
    sumIds.add(s.id)
    const e = reg.entries.find((x) => x.id === s.id)
    if (!e) { errors.push(`registro, riepilogo: ${s.id} senza scheda di dettaglio`); continue }
    if (e.fields['Stato'] !== s.state) errors.push(`registro, riepilogo: stato di ${s.id} incoerente`)
    if (!(e.fields['Priorità'] ?? '').startsWith(s.priority)) errors.push(`registro, riepilogo: priorità di ${s.id} incoerente`)
  }
  for (const e of reg.entries) if (!sumIds.has(e.id)) errors.push(`registro, riepilogo: ${e.id} assente`)
  const declared = rd(`${R}/18-follow-up-register.md`).match(/Totale voci: \*\*(\d+)\*\*/)
  if (!declared || Number(declared[1]) !== reg.entries.length) errors.push(`registro: totale voci dichiarato ${declared?.[1]}, presenti ${reg.entries.length}`)

  // 6. References to reconciliation documents are not broken
  const docs = readdirSync(join(root, R)).filter((f) => f.endsWith('.md'))
  const known = new Set(docs)
  for (const f of [...docs.map((d) => `${R}/${d}`), ...files.map((d) => `${R}/09-schede/${d}`), 'AGENTS.md']) {
    // Bare names and the prefixes `docs/reconciliation/` and `../` (from 09-schede) all point to docs/reconciliation.
    for (const m of rd(f).matchAll(/(?<![\w/.-])(docs\/reconciliation\/|\.\.\/)?(\d{2}-[a-z0-9-]+\.md)\b/g)) if (!known.has(m[2])) errors.push(`${f}: riferimento rotto ${m[1] ?? ''}${m[2]}`)
  }
  for (const p of ['scripts/reconciliation/check-registers.mjs']) if (!existsSync(join(root, p))) errors.push(`file mancante ${p}`)

  return { errors, stats: { cards: total, mandatory: mand.length, conditional: cond.length, completed: done.size, followUps: reg.entries.length, tests: testIds.size } }
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const root = resolve(process.argv[2] ?? join(fileURLToPath(import.meta.url), '..', '..', '..'))
  const { errors, stats } = checkRegisters(root)
  for (const e of errors) console.error(`ERRORE: ${e}`)
  console.log(`${errors.length === 0 ? 'PASS' : 'FAIL'} ${JSON.stringify(stats)}`)
  process.exit(errors.length === 0 ? 0 : 1)
}
