// N03 DIAGNOSTIC BRANCH ONLY (never merged). Runs the cross-process e2e file N times
// and records outcome, duration and failure signature of every iteration.
import { spawnSync } from 'child_process'
import { mkdirSync, writeFileSync, readFileSync, existsSync, readdirSync } from 'fs'
import { join } from 'path'

const iterations = Number(process.env.N03_ITERATIONS ?? 50)
const shard = process.env.N03_SHARD ?? '0'
const out = join(process.cwd(), 'n03-out', `shard-${shard}`)
mkdirSync(out, { recursive: true })
const diagDir = join(out, 'diag')
mkdirSync(diagDir, { recursive: true })
const results = []
for (let i = 1; i <= iterations; i++) {
  const json = join(out, `it-${i}.json`)
  const t0 = Date.now()
  const mode = process.env.N03_MODE ?? 'file'
  const target = mode === 'suite' ? [] : ['tests/execution/OrderExecutionReconciliation.e2e.test.ts']
  const filter = process.env.N03_FILTER ? ['-t', process.env.N03_FILTER] : []
  const r = spawnSync(process.execPath, [
    join('node_modules', 'vitest', 'vitest.mjs'), 'run', ...target, ...filter,
    '--reporter=json', `--outputFile=${json}`
  ], { encoding: 'utf8', env: { ...process.env, OPENBOT_N03_DIAG_DIR: diagDir }, timeout: 300000 })
  const ms = Date.now() - t0
  const failures = []
  if (existsSync(json)) {
    const rep = JSON.parse(readFileSync(json, 'utf8'))
    for (const f of rep.testResults ?? []) for (const a of f.assertionResults ?? []) {
      if (a.status !== 'passed' && a.status !== 'skipped' && a.status !== 'pending') {
        failures.push({ title: a.title, duration: a.duration, message: (a.failureMessages ?? []).join('\n').slice(0, 1500) })
      }
    }
  } else failures.push({ title: 'NO_REPORT', message: (r.stderr || r.stdout || String(r.error)).slice(0, 1500) })
  results.push({ i, code: r.status, ms, failures })
  console.log(`N03 shard=${shard} it=${i} code=${r.status} ms=${ms} failures=${failures.length}`)
}
const diagFiles = readdirSync(diagDir)
const summary = {
  shard, iterations, failedIterations: results.filter((x) => x.failures.length || x.code !== 0).length,
  failures: results.filter((x) => x.failures.length || x.code !== 0),
  durationsMs: results.map((x) => x.ms), diagFiles
}
writeFileSync(join(out, 'summary.json'), JSON.stringify(summary, null, 2))
console.log('N03_SUMMARY ' + JSON.stringify({ shard, iterations, failedIterations: summary.failedIterations, diagFiles: diagFiles.length }))
