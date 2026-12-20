// N03 DIAGNOSTIC BRANCH ONLY (never merged). Measures whether renameSync onto a file that
// another process is reading (readFileSync, as storage.initialize does outside the lock)
// fails on this OS. Mode "reader" = concurrent reader process; "control" = no reader.
import { spawn } from 'child_process'
import { mkdtempSync, writeFileSync, renameSync, readFileSync, unlinkSync } from 'fs'
import { tmpdir } from 'os'
import { join } from 'path'

if (process.argv[2] === '--reader') {
  const target = process.argv[3]
  const until = Date.now() + Number(process.argv[4])
  let reads = 0, errors = 0
  while (Date.now() < until) { try { readFileSync(target); reads++ } catch { errors++ } }
  console.log(JSON.stringify({ reads, errors }))
  process.exit(0)
}
const mode = process.argv[2] ?? 'reader'
const writes = Number(process.argv[3] ?? 3000)
const dir = mkdtempSync(join(tmpdir(), 'n03-stress-'))
const target = join(dir, 'openbot.db')
const payload = Buffer.alloc(256 * 1024, 7)
writeFileSync(target, payload)
let reader
if (mode === 'reader') reader = spawn(process.execPath, [process.argv[1], '--reader', target, '60000'], { stdio: ['ignore', 'pipe', 'inherit'] })
await new Promise((r) => setTimeout(r, 500))
const codes = {}
let ok = 0
for (let i = 0; i < writes; i++) {
  const tmp = `${target}.${process.pid}.${i}.tmp`
  writeFileSync(tmp, payload)
  try { renameSync(tmp, target); ok++ } catch (e) { codes[e.code] = (codes[e.code] ?? 0) + 1; try { unlinkSync(tmp) } catch {} }
}
reader?.kill()
console.log('N03_STRESS ' + JSON.stringify({ platform: process.platform, mode, writes, ok, failuresByCode: codes }))
