// RC-B06 (T-B06-03, T-B06-10): searches the distributed files and the CI logs for secrets.
// Usage: node scan-secrets.mjs <file or directory>...   Exit 1 when something is found, 2 when there is nothing to search.
// Only the kind and the place are printed, never the text found.
import { readFileSync, readdirSync, statSync } from 'node:fs'
import { basename, join, sep } from 'node:path'
import { pathToFileURL } from 'node:url'

/** Shapes of real secrets, and the placeholders used by the tests and by the certification scripts. */
const EVERYWHERE = [
  ['4casters/Golazo key', /4ck_[A-Za-z0-9_-]{8}_[A-Za-z0-9_-]{40,}/],
  ['Telegram bot token', /(?<!\d)\d{8,10}:AA[\w-]{33}(?![\w-])/],
  ['token in an address', /[?&]api_token=[\w-]{12,}/],
  ['placeholder of a test', /4ck_TESTKEY1|SYNTHETICvalue42|synthetic-futodds-token|store-synthetic-secret|runtime-synthetic-|(?:token|key)-not-real|harness-placeholder|(?:futodds|golazo|telegram|old)-placeholder-[0-9a-f]{12}/]
]
/** Not in the Chromium binaries, which hold these shapes for their own use. */
const APPLICATION = [
  ['private key', /-----BEGIN (?:[A-Z]+ )?PRIVATE KEY-----\s*[A-Za-z0-9+/]{40}/],
  ['JWT', /eyJ[\w-]{10,}\.eyJ[\w-]{10,}\.[\w-]{10,}/],
  ['Bearer token', /Bearer [A-Za-z0-9._~+/-]{24,}/]
]
const FORBIDDEN_NAMES = /\.enc$|^\.env(?:\..+)?$|^secrets\.env$|\.sqlite$|^openbot\.db/

export function scanText(text, application = true) {
  return [...EVERYWHERE, ...(application ? APPLICATION : [])].filter(([, pattern]) => pattern.test(text)).map(([kind]) => kind)
}

export function scan(paths) {
  const found = []
  let files = 0
  const visit = (path) => {
    const stat = statSync(path)
    if (stat.isDirectory()) return readdirSync(path, { withFileTypes: true }).forEach((entry) => { if (!entry.isSymbolicLink()) visit(join(path, entry.name)) })
    if (!stat.isFile()) return
    files++
    if (FORBIDDEN_NAMES.test(basename(path))) found.push([path, 'file that must not be distributed'])
    const application = /\.(?:asar|log|txt|js|cjs|mjs|json|html|ya?ml)$/.test(path) || path.includes(`${sep}app.asar`)
    for (const kind of scanText(readFileSync(path, 'latin1'), application)) found.push([path, kind])
  }
  paths.forEach(visit)
  return { files, found }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const { files, found } = scan(process.argv.slice(2))
  for (const [path, kind] of found) console.log(`FOUND  ${kind}: ${path}`)
  console.log(`SECRET SCAN: ${files} files, ${found.length} found`)
  process.exit(files === 0 ? 2 : found.length === 0 ? 0 : 1)
}
