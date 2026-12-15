import { spawn } from 'node:child_process'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

const [executable, ...args] = process.argv.slice(2)
if (!executable) throw new Error('Usage: node single-instance-smoke.mjs <OpenBot executable> [args...]')

const profile = await mkdtemp(join(tmpdir(), 'openbot-single-instance-'))
const profileEnv = process.platform === 'win32'
  ? { APPDATA: profile }
  : { XDG_CONFIG_HOME: profile }
const childEnv = {
  ...process.env,
  ...profileEnv,
  OPENBOT_SMOKE_QUIT_AFTER_MS: '12000'
}

function launch() {
  const child = spawn(executable, args, {
    env: childEnv,
    windowsHide: true,
    stdio: ['ignore', 'pipe', 'pipe']
  })
  let output = ''
  child.stdout.setEncoding('utf8').on('data', (chunk) => { output += chunk })
  child.stderr.setEncoding('utf8').on('data', (chunk) => { output += chunk })
  const closed = new Promise((resolve) => {
    child.once('close', (code, signal) => resolve({ code, signal }))
  })
  return { child, get output() { return output }, closed }
}

function waitForMarker(instance, marker, timeoutMs) {
  return new Promise((resolve, reject) => {
    if (instance.output.includes(marker)) return resolve()
    const timeout = setTimeout(() => {
      clearInterval(poll)
      reject(new Error(`Timed out waiting for log marker: ${marker}\n${instance.output}`))
    }, timeoutMs)
    const poll = setInterval(() => {
      if (instance.output.includes(marker)) {
        clearTimeout(timeout)
        clearInterval(poll)
        resolve()
      } else if (instance.child.exitCode !== null) {
        clearTimeout(timeout)
        clearInterval(poll)
        reject(new Error(`OpenBot exited before marker ${marker}:\n${instance.output}`))
      }
    }, 100)
  })
}

let primary
let secondary
try {
  primary = launch()
  await waitForMarker(primary, 'OpenBot inicializado', 30000)

  secondary = launch()
  const secondExit = await Promise.race([
    secondary.closed,
    new Promise((_, reject) => setTimeout(() => reject(new Error('Second OpenBot instance did not exit')), 10000))
  ])
  if (secondExit.code !== 0) throw new Error(`Second instance exit code: ${secondExit.code}; signal: ${secondExit.signal}`)
  if (primary.child.exitCode !== null) throw new Error('Primary instance exited when the second instance was launched')
  if (secondary.output.includes('OpenBot inicializado')) {
    throw new Error('Second instance initialized AppOrchestrator instead of exiting on the single-instance lock')
  }

  const firstExit = await Promise.race([
    primary.closed,
    new Promise((_, reject) => setTimeout(() => reject(new Error('Primary OpenBot instance did not shut down')), 30000))
  ])
  if (firstExit.code !== 0) throw new Error(`Primary instance exit code: ${firstExit.code}; signal: ${firstExit.signal}`)
  if (!primary.output.includes('OpenBot encerrado')) throw new Error('Primary instance missed graceful-shutdown marker')

  process.stdout.write('SINGLE_INSTANCE_SMOKE_PASS\n')
  process.stdout.write('--- PRIMARY LOG ---\n' + primary.output + '\n')
  process.stdout.write('--- SECONDARY LOG ---\n' + secondary.output + '\n')
} catch (error) {
  primary?.child.kill('SIGKILL')
  secondary?.child.kill('SIGKILL')
  throw error
} finally {
  await rm(profile, { recursive: true, force: true })
}
