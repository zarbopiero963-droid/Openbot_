// RC-G05: runs every in-process harness of harnesses.json on one compiled application, each in its own process,
// temporary directory and network guard, and writes one standard report. A harness passes only with exit 0, no FAIL
// and exactly the declared number of checks: one that skips a check, or gains one nobody declared, is not a PASS.
// Evidence level 1 on the compiled application (AGENTS.md §5): replaced transports, no house, no account. Not SIM.
//
// Usage: node scripts/agent37/run-harnesses.mjs <out/main/index.js> [--runtime <openbot binary>] [--report <dir>] [--only a,b]
import { spawnSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'

const HERE = dirname(fileURLToPath(import.meta.url))
export const HARNESSES = resolve(HERE, '../certification')
const GUARD = resolve(HERE, 'network-guard.cjs')
const TIMEOUT_MS = 180_000

/** What the output of a harness proves. Pure: the reasons why it is not a PASS, empty when it is. */
export function judge({ status, output, network }, expected) {
  const reasons = []
  const total = /IN-PROCESS TOTAL PASS=(\d+) FAIL=(\d+)/.exec(output)
  const passed = output.split(/\r?\n/).filter((line) => /^PASS\s/.test(line)).length
  if (status !== 0) reasons.push(`exit ${status}`)
  if (!total) reasons.push('no total')
  else {
    if (Number(total[2]) !== 0) reasons.push(`${total[2]} FAIL`)
    if (Number(total[1]) !== expected) reasons.push(`${total[1]} checks, ${expected} declared`)
    if (Number(total[1]) !== passed) reasons.push(`total says ${total[1]}, the output has ${passed}`)
  }
  if (/^FAIL\s/m.test(output) && !reasons.some((reason) => reason.endsWith('FAIL'))) reasons.push('FAIL in the output')
  if (!network.includes('ARMED')) reasons.push('network guard not active')
  const blocked = network.filter((line) => line.startsWith('BLOCKED'))
  if (blocked.length > 0) reasons.push(`network requests: ${[...new Set(blocked)].join(', ')}`)
  return reasons
}

/** Runs one harness on `bundle`. `runtime`: the binary of an installed OpenBot in place of this Node. */
export function runHarness(file, bundle, { runtime, args = [] } = {}) {
  const work = mkdtempSync(join(tmpdir(), 'openbot-cert-'))
  try {
    const log = join(work, 'network.log')
    // NODE_OPTIONS also reaches the processes a harness starts. Quoted: a path can have spaces, on Windows backslashes.
    const guard = `--require "${GUARD.replace(/\\/g, '\\\\')}"`
    const env = { ...process.env, NODE_OPTIONS: guard, OPENBOT_NETWORK_LOG: log, HOME: work, USERPROFILE: work, TMPDIR: work, TEMP: work, TMP: work, ...(runtime ? { ELECTRON_RUN_AS_NODE: '1' } : {}) }
    for (const name of ['XDG_CONFIG_HOME', 'XDG_DATA_HOME', 'HTTP_PROXY', 'HTTPS_PROXY', 'http_proxy', 'https_proxy']) delete env[name]
    const child = spawnSync(runtime ?? process.execPath, [file, bundle, ...args], { cwd: work, env, encoding: 'utf8', timeout: TIMEOUT_MS, maxBuffer: 64 * 1024 * 1024 })
    return {
      status: child.status ?? `none (${child.signal ?? child.error?.message})`,
      output: child.stdout ?? '',
      errors: child.stderr ?? '',
      network: existsSync(log) ? readFileSync(log, 'utf8').split('\n').filter(Boolean) : []
    }
  } finally {
    rmSync(work, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 })
  }
}

const sha256 = (path) => createHash('sha256').update(readFileSync(path)).digest('hex')

/** Same fields for every certification. Never a house, an account or a value read from an answer. */
export function report(rows, facts) {
  const failed = rows.filter((row) => row.result !== 'PASS').length
  const json = { schema: 1, ...facts, level: '1 (compiled application, replaced transports; not SIM)', live: 'OFF', realBudget: 0, harnesses: rows, passed: rows.length - failed, failed }
  const markdown = [
    `## Certification of the compiled application: ${failed === 0 ? 'PASS' : 'FAIL'}`, '',
    ...Object.entries(facts).map(([name, value]) => `- ${name}: \`${value}\``),
    `- level: ${json.level}`, '- LIVE OFF, REAL OFF, 0 €', '',
    '| Harness | Checks | Result |', '|---|---|---|',
    ...rows.map((row) => `| ${row.file} | ${row.expected} | ${row.result}${row.reasons.length > 0 ? `: ${row.reasons.join('; ').replace(/\|/g, '\\|')}` : ''} |`), ''
  ].join('\n')
  return { json, markdown, failed }
}

function main(argv) {
  const option = (name) => { const at = argv.indexOf(name); return at < 0 ? undefined : argv.splice(at, 2)[1] }
  const runtime = option('--runtime'), out = option('--report'), only = option('--only')?.split(',')
  const [bundle] = argv
  if (!bundle || argv.length !== 1) { console.error('usage: run-harnesses.mjs <out/main/index.js> [--runtime <binary>] [--report <dir>] [--only a,b]'); return 2 }
  const list = JSON.parse(readFileSync(join(HERE, 'harnesses.json'), 'utf8')).inProcess.filter(({ file }) => !only || only.includes(file))
  if (list.length === 0) { console.error('no harness to run'); return 2 }
  const rows = list.map(({ file, pass }) => {
    const path = join(HARNESSES, file)
    const run = runHarness(path, runtime ? bundle : resolve(bundle), { runtime })
    const reasons = judge(run, pass)
    console.log(`${reasons.length === 0 ? 'PASS' : 'FAIL'}  ${file} ${pass}${reasons.length === 0 ? '' : `: ${reasons.join('; ')}`}`)
    if (reasons.length > 0) console.log([...run.output.split('\n').filter((line) => line.startsWith('FAIL')), run.errors].join('\n').slice(-4000))
    return { file, sha256: sha256(path), expected: pass, result: reasons.length === 0 ? 'PASS' : 'FAIL', reasons }
  })
  const { json, markdown, failed } = report(rows, { commit: process.env.HEAD_SHA || process.env.GITHUB_SHA || 'not given', platform: `${process.platform}-${process.arch}`, runtime: runtime ? 'installed OpenBot' : `node ${process.version}`, date: new Date().toISOString() })
  if (out) {
    mkdirSync(out, { recursive: true })
    writeFileSync(join(out, 'report.json'), `${JSON.stringify(json, null, 2)}\n`)
    writeFileSync(join(out, 'report.md'), markdown)
  }
  console.log(`HARNESSES TOTAL PASS=${rows.length - failed} FAIL=${failed}`)
  return failed === 0 ? 0 : 1
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) process.exitCode = main(process.argv.slice(2))
