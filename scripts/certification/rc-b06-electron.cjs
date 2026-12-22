// RC-B06 check on the REAL running application (development build or installed package): fake credentials are supplied
// at start-up, typed through the interface and left on disk by a "previous version"; then the log, the data directory
// and the requests are searched for them. Futodds is simulated on 127.0.0.1; no house is selected and no provider is
// contacted by this script. The values are placeholders. Evidence level 1 on the artifact.
// Usage: node rc-b06-electron.cjs [--expect-protected] <openbot binary> [arguments of the binary]   (a display is needed)
// --expect-protected: a system keyring is available (or Windows): the credential must be stored encrypted.
// Without it: no keyring (headless): nothing may be written.
'use strict'
const crypto = require('crypto'), fs = require('fs'), http = require('http'), os = require('os'), path = require('path'), { spawn } = require('child_process')
const args = process.argv.slice(2)
const isProtected = args[0] === '--expect-protected' && Boolean(args.shift())
const [binary, ...binaryArgs] = args
const windows = process.platform === 'win32'
// On Windows the data directory cannot be redirected: only on a disposable CI machine.
if (windows && process.env.CI !== 'true') { console.error('Windows: only on a CI machine'); process.exit(2) }
const work = fs.mkdtempSync(path.join(os.tmpdir(), 'b06-'))
const userData = windows ? path.join(process.env.APPDATA, 'openbot') : path.join(work, '.config', 'openbot')
fs.mkdirSync(userData, { recursive: true })

const tag = crypto.randomBytes(6).toString('hex')
const FUTODDS = `futodds-placeholder-${tag}`, GOLAZO = `golazo-placeholder-${tag}`, TELEGRAM = `telegram-placeholder-${tag}`, OLD = `old-placeholder-${tag}`
const secrets = [FUTODDS, GOLAZO, TELEGRAM, OLD]
const secretsFile = path.join(work, 'secrets.env')
fs.writeFileSync(secretsFile, `GOLAZO_API_KEY=${GOLAZO}\n`, { mode: 0o600 })
// A credential of a previous version, encrypted with the public password of basic_text (marker v10).
const planted = path.join(userData, 'magic_api_key.enc'), telegramFile = path.join(userData, 'telegram_bot_token.enc')
const key = crypto.pbkdf2Sync('peanuts', 'saltysalt', 1, 16, 'sha1')
const cipher = crypto.createCipheriv('aes-128-cbc', key, Buffer.alloc(16, ' '))
const plantedBytes = Buffer.concat([Buffer.from('v10'), cipher.update(OLD), cipher.final()])
fs.writeFileSync(planted, plantedBytes)

let pass = 0, fail = 0
const check = (name, ok, detail) => {
  const text = detail === undefined ? '' : `  ${JSON.stringify(detail)}`
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${ok ? '' : text}`); ok ? pass++ : fail++
}
const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms))
const leaked = (data) => secrets.filter((value) => data.includes(value) || data.includes(Buffer.from(value).toString('base64').slice(0, 24)))
const filesUnder = (dir) => fs.readdirSync(dir, { withFileTypes: true, recursive: true }).filter((entry) => entry.isFile()).map((entry) => path.join(entry.parentPath ?? entry.path, entry.name))

const requests = []
let accept = true
const server = http.createServer((req, res) => {
  requests.push({ url: req.url, authorization: req.headers.authorization })
  res.writeHead(accept ? 200 : 401, { 'Content-Type': 'application/json' })
  res.end(JSON.stringify(accept ? { success: true, data: [] } : { success: false, error: `refused ${req.headers.authorization}` }))
})

const children = new Set()
let everything = ''
/** One run of the application; `use` receives a function that evaluates code in its interface. */
async function run(extraEnv, use) {
  const env = { ...process.env, HOME: work, XDG_CONFIG_HOME: path.join(work, '.config'), FUTODDS_API_ENDPOINT: `http://127.0.0.1:${server.address().port}/live?api_token=${OLD}`, CHROME_PATH: path.join(work, 'no-chrome'), ...extraEnv }
  for (const name of ['ELECTRON_RUN_AS_NODE', 'OPENBOT_DEVTOOLS', 'ELECTRON_RENDERER_URL', 'FUTODDS_TOKEN_IN_URL']) delete env[name]
  const child = spawn(binary, ['--inspect=127.0.0.1:0', ...binaryArgs], { env, stdio: ['ignore', 'pipe', 'pipe'] })
  children.add(child)
  let output = ''
  for (const stream of [child.stdout, child.stderr]) stream.on('data', (chunk) => { output += chunk; everything += chunk })
  let address
  for (let i = 0; i < 120 && !(address = /ws:\/\/127\.0\.0\.1:\S+/.exec(output)?.[0]); i++) await wait(250)
  if (!address) throw new Error('inspector not available')
  const socket = new WebSocket(address)
  await new Promise((resolve, reject) => { socket.onopen = resolve; socket.onerror = () => reject(new Error('inspector connection failed')) })
  const pending = new Map()
  let id = 0
  socket.onmessage = (message) => { const data = JSON.parse(message.data); pending.get(data.id)?.(data); pending.delete(data.id) }
  const inMain = async (body) => {
    const reply = await new Promise((resolve) => {
      pending.set(++id, resolve)
      socket.send(JSON.stringify({ id, method: 'Runtime.evaluate', params: { expression: `(async () => { const electron = require('electron'), win = electron.BrowserWindow.getAllWindows()[0]; ${body} })()`, includeCommandLineAPI: true, awaitPromise: true, returnByValue: true } }))
    })
    if (reply.error || reply.result.exceptionDetails) throw new Error('evaluation failed in the application')
    return reply.result.result.value
  }
  // The first evaluations can arrive before Electron is ready: they are repeated, and only these.
  let ready = false
  for (let i = 0; i < 80 && !ready; i++) {
    ready = await inMain('return Boolean(win && !win.webContents.isLoading())').catch(() => false)
    if (!ready) await wait(250)
  }
  if (!ready) throw new Error('the window did not load')
  await wait(1500)
  const api = (code) => inMain(`return win.webContents.executeJavaScript(${JSON.stringify(`(async () => { const api = window.boltAPI; ${code} })()`)})`)
  await use({ inMain, api })
  await inMain('setTimeout(() => electron.app.quit(), 500); return true')
  socket.close()
  const code = child.exitCode ?? await Promise.race([new Promise((resolve) => child.once('exit', resolve)), wait(20000).then(() => 'timeout')])
  if (code !== 0 || !output.includes('OpenBot encerrado')) throw new Error(`the application did not close cleanly (${code})`)
}
const runtime = { OPENBOT_SECRET_FUTODDS_TOKEN: FUTODDS, ...(windows ? {} : { OPENBOT_SECRETS_FILE: secretsFile }) }
const state = (inventory, text) => inventory.items.find((item) => item.label.includes(text))?.state

async function main() {
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve))
  await run(runtime, async ({ inMain, api }) => {
    const inventory = await api('return api.getCredentials()')
    console.log(`INFO  packaged=${await inMain('return electron.app.isPackaged')} backend=${inventory.backend} protected=${inventory.protected}`)
    check(`storage backend ${isProtected ? 'protected' : 'not protected'}`, inventory.protected === isProtected, inventory)
    check('T-B06-06 supplied at start-up: Futodds token available', inventory.futodds.state === 'runtime', inventory.futodds)
    if (!windows) check('T-B06-06 supplied by a 0600 file: Golazo key available', state(inventory, 'Golazo') === 'runtime', inventory)
    check('the variables are removed from what other programs inherit', (await inMain("return Object.keys(process.env).filter((name) => name.startsWith('OPENBOT_SECRET_'))")).length === 0)
    if (!windows) check('T-B06-07 credential of a previous version without protection: blocked, procedure shown', state(inventory, 'Magic') === 'blocked' && /CREDENCIAIS\.md/.test(inventory.items.find((item) => item.label.includes('Magic')).help), inventory)

    requests.length = 0
    const valid = await api('return api.refreshAuth()')
    check('T-B06-02 Futodds: token in the header, not in the address', valid.valid === true && requests.length > 0 && requests.every((item) => item.authorization === `Bearer ${FUTODDS}` && !/token/i.test(item.url)), requests.map((item) => item.url))
    accept = false
    const refused = await api('return api.refreshAuth()')
    accept = true
    check('an error that repeats the token does not show it', refused.valid === false && leaked(JSON.stringify(refused)).length === 0)

    const saved = await api(`return api.storeTelegramBotToken(${JSON.stringify(TELEGRAM)})`)
    const status = await api('return api.getTelegramStatus()')
    if (isProtected) check('typed credential: encrypted by the system', saved.valid && !saved.notice && status.credential.state === 'stored' && fs.existsSync(telegramFile), { saved, status })
    else check('T-B06-05 typed credential: not written, only until the application closes', saved.valid && Boolean(saved.notice) && status.credential.state === 'memory' && !fs.existsSync(telegramFile), { saved, status })
    if (isProtected && !windows) check('file 0600, key in the keyring (marker v11)', (fs.statSync(telegramFile).mode & 0o777) === 0o600 && fs.readFileSync(telegramFile).subarray(0, 3).toString() === 'v11')
    check('no secret in the log and in the diagnostic report', leaked(JSON.stringify(await api('return [await api.getLogs(), await api.getDiagnostic()]'))).length === 0)
  })
  if (!windows) fs.chmodSync(secretsFile, 0o644)
  await run(runtime, async ({ api }) => {
    const inventory = await api('return api.getCredentials()')
    check(`after a restart: Futodds supplied again, typed credential ${isProtected ? 'still stored' : 'gone'}`, inventory.futodds.state === 'runtime' && state(inventory, 'Telegram') === (isProtected ? 'stored' : undefined), inventory)
    if (!windows) check('T-B06-08 secrets file 0644: refused', state(inventory, 'Golazo') === undefined && /Arquivo de segredos recusado: permissões 0644/.test(everything), inventory)
    if (isProtected) {
      await api('return api.clearTelegramBotToken()')
      check('removed by the user: file deleted', !fs.existsSync(telegramFile))
    }
  })
  check('T-B06-07 file of the previous version unchanged', fs.readFileSync(planted).equals(plantedBytes))
  check('inventory written in the log at start-up', /Armazenamento de credenciais: \w+ \(/.test(everything) && (windows || everything.includes('Magic Markets')))
  check('T-B06-03 no secret in the output of the application', leaked(everything).length === 0)
  const found = filesUnder(userData).filter((file) => { try { return leaked(fs.readFileSync(file)).length > 0 } catch { return false } })
  check('no secret in any file of the data directory', found.length === 0, found.map((file) => path.basename(file)))
  check('counter-proof: the search finds a value that is there', leaked(fs.readFileSync(secretsFile)).length === 1)
}
main().catch((error) => { check('completed', false, String(error)) }).finally(() => {
  for (const child of children) if (child.exitCode === null) child.kill('SIGKILL')
  server.close()
  fs.rmSync(planted, { force: true }); fs.rmSync(telegramFile, { force: true })
  fs.rmSync(work, { recursive: true, force: true, maxRetries: 5 })
  console.log(`RC-B06 ELECTRON: ${pass} PASS / ${fail} FAIL`)
  process.exit(fail === 0 ? 0 : 1)
})
