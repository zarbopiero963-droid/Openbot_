// RC-G03 check on the REAL running application (development build or installed package) with a REAL Chromium and a local
// test site. Chromium is started by the application through a wrapper (CHROME_PATH) that sends EVERY name to 127.0.0.1:
// no house is ever contacted. The site answers as 96ex.one with synthetic secrets in cookies, headers, addresses, bodies
// and WebSocket frames; the recording is started, stopped, saved and deleted through the interface API (IPC).
// Linux only; needs a display (Xvfb) and a Chromium. No account. Evidence level 1 on the artifact.
// Usage: CHROMIUM=<chromium binary> node rc-g03-electron.cjs <openbot binary> [arguments of the binary]
// (or: ELECTRON_RUN_AS_NODE=1 <openbot binary> rc-g03-electron.cjs <openbot binary> …)
'use strict'
const fs = require('fs'), os = require('os'), path = require('path'), https = require('https'), crypto = require('crypto')
const { spawn } = require('child_process')
const [binary, ...binaryArgs] = process.argv.slice(2)
const chromium = process.env.CHROMIUM
const work = fs.mkdtempSync(path.join(os.tmpdir(), 'g03-'))
let pass = 0, fail = 0, child
const check = (name, ok, detail) => { console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${ok || detail === undefined ? '' : `  ${JSON.stringify(detail).slice(0, 1500)}`}`); ok ? pass++ : fail++ }
const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms))

const S = Object.fromEntries(['cookie', 'httponly', 'bearer', 'csrf', 'query', 'frame', 'answer', 'password'].map((name) => [name, `canary${name}${crypto.randomBytes(8).toString('hex')}1`]))
S.email = 'canary.person@example.com'
S.password = 'Canary horse 77' // recognised only because the login was seen
const seen = [], hosts = new Set() // what the site really received
let secretsReceived = 0

// ---- the local site
// A throwaway self-signed certificate, written by hand because openssl may be missing.
const der = (tag, ...parts) => {
  const body = Buffer.concat(parts), size = body.length < 128 ? [body.length] : [0x82, body.length >> 8, body.length & 255]
  return Buffer.concat([Buffer.from([tag, ...size]), body])
}
const pair = crypto.generateKeyPairSync('rsa', { modulusLength: 2048 })
const algorithm = der(0x30, Buffer.from('06092a864886f70d01010b0500', 'hex')) // sha256WithRSAEncryption
const subject = der(0x30, der(0x31, der(0x30, Buffer.from('0603550403', 'hex'), der(0x0c, Buffer.from('localhost')))))
const time = (days) => der(0x17, Buffer.from(new Date(Date.now() + days * 86400000).toISOString().replace(/[-:T]|\.\d+/g, '').slice(2)))
const unsigned = der(0x30, der(0x02, Buffer.from([1])), algorithm, subject, der(0x30, time(-1), time(2)), subject, pair.publicKey.export({ type: 'spki', format: 'der' }))
const certificate = der(0x30, unsigned, algorithm, der(0x03, Buffer.from([0]), crypto.sign('sha256', unsigned, pair.privateKey)))
const cert = `-----BEGIN CERTIFICATE-----\n${certificate.toString('base64').replace(/.{64}/g, '$&\n').trim()}\n-----END CERTIFICATE-----\n`
const html = (body) => `<!doctype html><meta charset="utf-8"><title>local test site</title>${body}`
const INNER = html(`<script>
  document.cookie = 'CSRF-TOKEN=${S.csrf}; path=/; secure';
  const json = { 'Content-Type': 'application/json', Authorization: 'Bearer ${S.bearer}', 'X-CSRF-TOKEN': '${S.csrf}' };
  let round = 0;
  const run = async () => {
    round++;
    await fetch('/customer/api/myBets?page=0&size=20&access_token=${S.query}', { headers: json });
    await fetch('/customer/api/echo', { method: 'POST', headers: json, body: JSON.stringify({ marketId: '1.5', email: '${S.email}', nested: JSON.stringify({ apiKey: '${S.bearer}' }) }) });
    await fetch('/customer/api/missing').catch(() => 0);
    if (round % 3 === 0) await fetch('/customer/api/login', { method: 'POST', headers: json, body: JSON.stringify({ user: 'canary', password: '${S.password}' }) });
    const ws = new WebSocket('wss://ex.96ex.one/customer/ws/multiple-market-prices/001/${S.query}/websocket');
    ws.onmessage = (e) => { if (e.data === 'o') ws.send(JSON.stringify([JSON.stringify([{ marketId: '1.5', sessionToken: '${S.frame}' }])])); else ws.close(); };
    setTimeout(run, 700);
  };
  run();
</script>`)
const server = https.createServer({ key: pair.privateKey.export({ type: 'pkcs8', format: 'pem' }), cert }, (request, response) => {
  const host = request.headers.host ?? '', address = request.url.replace(/\?.*/, '')
  hosts.add(host)
  let body = ''
  request.on('data', (chunk) => { body += chunk })
  request.on('end', () => {
    seen.push(`${request.method} ${host}${address}`)
    if (JSON.stringify(request.headers).includes(S.httponly) && (JSON.stringify(request.headers) + body + request.url).includes('canary')) secretsReceived++
    const send = (status, type, text) => { response.writeHead(status, { 'Content-Type': type, 'Set-Cookie': [`sid=${S.httponly}; Path=/; Secure; HttpOnly; SameSite=None`, `other=${S.cookie}; Path=/; Secure`], 'X-RateLimit-Remaining': '42' }); response.end(text) }
    if (address === '/customer/api/account/login/status') return send(200, 'application/json', 'true')
    if (address === '/customer/api/missing') return send(429, 'application/json', '{"error":"TOO_MANY"}')
    if (address.startsWith('/customer/api/')) return send(200, 'application/json', JSON.stringify({ rows: [{ marketId: '1.5', odds: 2.02 }], refreshToken: S.answer, username: 'canary user', note: `again ${S.answer} ${S.httponly} ${S.email} ${S.password}`, balance: 12.5 }))
    if (host.startsWith('ex.')) return send(200, 'text/html', INNER)
    send(200, 'text/html', html('<iframe src="https://ex.96ex.one/exchange" width="900" height="500"></iframe><script>fetch("https://tracker.example/collect").catch(() => 0)</script>'))
  })
})
server.on('upgrade', (request, socket) => {
  seen.push('WS')
  const key = crypto.createHash('sha1').update(`${request.headers['sec-websocket-key']}258EAFA5-E914-47DA-95CA-C5AB0DC85B11`).digest('base64')
  socket.write(`HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Accept: ${key}\r\n\r\n`)
  const text = (value) => { const data = Buffer.from(value), head = data.length < 126 ? Buffer.from([0x81, data.length]) : Buffer.from([0x81, 126, data.length >> 8, data.length & 255]); socket.write(Buffer.concat([head, data])) }
  text('o')
  let answered = false
  socket.on('data', (data) => {
    if ((data[0] & 15) === 8) return socket.end(Buffer.from([0x88, 0]))
    if (answered) return
    answered = true
    text(`a${JSON.stringify([JSON.stringify({ id: '1.5', echo: S.frame, rc: [{ id: 47972, bdatb: [{ index: 0, odds: 2.02, amount: 50 }] }] })])}`)
  })
  socket.on('error', () => {})
})

async function main() {
  if (!chromium || !fs.existsSync(chromium)) throw new Error('CHROMIUM not found')
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve))
  const wrapper = path.join(work, 'chromium.sh'), pids = path.join(work, 'pids')
  fs.writeFileSync(wrapper, `#!/bin/sh\necho $$ >> '${pids}'\nexec '${chromium}' --no-sandbox --no-proxy-server --ignore-certificate-errors --disable-background-networking '--host-resolver-rules=MAP * 127.0.0.1:${server.address().port}' "$@"\n`, { mode: 0o755 })
  const env = { ...process.env, HOME: work, XDG_CONFIG_HOME: path.join(work, '.config'), CHROME_PATH: wrapper, FUTODDS_API_ENDPOINT: 'http://127.0.0.1:9/live' }
  for (const name of ['ELECTRON_RUN_AS_NODE', 'OPENBOT_DEVTOOLS', 'ELECTRON_RENDERER_URL']) delete env[name]
  child = spawn(binary, ['--inspect=127.0.0.1:0', ...binaryArgs], { env, stdio: ['ignore', 'pipe', 'pipe'] })
  let output = ''
  child.stdout.on('data', (chunk) => { output += chunk })
  child.stderr.on('data', (chunk) => { output += chunk })
  let address
  for (let i = 0; i < 120 && !(address = /ws:\/\/127\.0\.0\.1:\S+/.exec(output)?.[0]); i++) await wait(250)
  if (!address) throw new Error(`inspector not available: ${output.slice(-600)}`)
  const socket = new WebSocket(address)
  await new Promise((resolve, reject) => { socket.onopen = resolve; socket.onerror = () => reject(new Error('inspector connection failed')) })
  const pending = new Map()
  let id = 0
  socket.onmessage = (message) => { const data = JSON.parse(message.data); pending.get(data.id)?.(data); pending.delete(data.id) }
  const inMain = async (body) => {
    const reply = await new Promise((resolve) => {
      pending.set(++id, resolve)
      socket.send(JSON.stringify({ id, method: 'Runtime.evaluate', params: { expression: `(async () => { const electron = require('electron'); const win = electron.BrowserWindow.getAllWindows()[0]; ${body} })()`, includeCommandLineAPI: true, awaitPromise: true, returnByValue: true } }))
    })
    if (reply.error || reply.result.exceptionDetails) throw new Error(JSON.stringify(reply.error ?? reply.result.exceptionDetails.exception?.description))
    return reply.result.result.value
  }
  /** Calls the interface API as the page does. */
  const api = (call) => inMain(`return win.webContents.executeJavaScript(${JSON.stringify(`window.boltAPI.${call}.then((value) => ({ value }), (error) => ({ error: error.message }))`)}, true)`)
  for (let i = 0; i < 80 && !(await inMain('return Boolean(win && !win.webContents.isLoading())')); i++) await wait(250)
  await wait(1500)
  console.log(`INFO  packaged=${await inMain('return electron.app.isPackaged')}`)
  const directory = path.join(await inMain("return electron.app.getPath('userData')"), 'diagnostics')

  const before = (await api('getDiagnosticStatus()')).value
  check('off by default: nothing recorded, no file', before.recording === false && before.entryCount === 0 && !fs.existsSync(directory), before)
  await api("selectBookmaker('ex96')")
  const opened = await api('openEx96Browser()')
  check('the application opened the local site in the real Chromium', opened.value?.status === 'connected', opened)
  await wait(1500)
  check('opt-in: the traffic of the page is not recorded before the user asks', (await api('getDiagnosticStatus()')).value.entryCount === 0)
  const started = await api(`startDiagnostic('lab ${S.email}')`)
  check('recording started', started.value?.recording === true && started.value.house === 'ex96', started)
  const requestsBefore = new Set(seen)
  await api(`addDiagnosticMarker('mark token=${S.bearer}')`)
  await wait(5000)
  const stopped = await api('stopDiagnostic()')
  check('recording stopped', stopped.value?.recording === false && stopped.value.entryCount > 10, stopped)
  const count = stopped.value?.entryCount
  await wait(1500)
  check('nothing is added after the stop', (await api('getDiagnosticStatus()')).value.entryCount === count)

  const saved = await api('saveDiagnosticReport()')
  const text = saved.value ? fs.readFileSync(saved.value.path, 'utf8') : ''
  const report = text ? JSON.parse(text) : { entries: [] }
  check('file saved in the profile of the user, mode 600', Boolean(text) && path.dirname(saved.value.path) === directory && (fs.statSync(saved.value.path).mode & 0o777) === 0o600, saved)
  check('T-G03-01 the site received the secrets (the next check is effective)', secretsReceived > 3, secretsReceived)
  const everything = text + JSON.stringify((await api('getDiagnosticEntries()')).value) + JSON.stringify(stopped) + output
  const leaked = Object.entries(S).filter(([, secret]) => everything.includes(secret)).map(([name]) => name)
  check('T-G03-01 no secret in the file, in the interface or in the log', text.length > 1000 && leaked.length === 0, leaked)

  const find = (method, part) => report.entries.find((entry) => entry.method === method && entry.url.includes(part))
  const get = find('GET', '/customer/api/myBets'), post = find('POST', '/customer/api/echo'), limited = find('GET', '/customer/api/missing')
  check('HTTP inside the frame of the exchange: method, address, parameters, status, body', get?.statusCode === 200 && get.url.includes('page=0&size=20') && get.responseBody?.rows?.[0]?.odds === 2.02 && get.responseBody.balance === 12.5, get)
  check('request body and header names, cookies added by the browser included', post?.requestBody?.marketId === '1.5' && post.requestHeaders?.cookie === '***MASKED***' && post.requestHeaders.authorization === 'Bearer ***MASKED***' && post.responseHeaders?.['set-cookie'] === '***MASKED***', post)
  check('error answer and rate limit are readable', limited?.statusCode === 429 && limited.responseBody?.error === 'TOO_MANY' && limited.responseHeaders?.['x-ratelimit-remaining'] === '42', limited)
  const frames = report.entries.filter((entry) => entry.kind === 'websocket')
  check('WebSocket: open, sent, received, closed, more than one connection', ['open', 'sent', 'received', 'closed'].every((kind) => frames.some((entry) => entry.frame === kind)) && new Set(frames.map((entry) => entry.requestId)).size > 1, frames.slice(0, 5))
  check('WebSocket: prices readable', frames.some((entry) => typeof entry.responseBody === 'string' && entry.responseBody.includes('2.02')), frames.slice(0, 5))
  check('only the house: the other sites called by the page are not recorded', hosts.has('tracker.example') && !text.includes('tracker.example'), [...hosts])
  const added = [...new Set(seen)].filter((request) => !requestsBefore.has(request) && !request.endsWith('/customer/api/login'))
  check('the recorder sent no request to the house', added.length === 0, added)

  await api('startDiagnostic()')
  await wait(1500)
  for (const pid of fs.readFileSync(pids, 'utf8').trim().split('\n')) try { process.kill(Number(pid), 'SIGKILL') } catch { /* gone */ }
  await wait(1500)
  const crashed = (await api('getDiagnosticStatus()')).value
  check('Chromium killed: the recording ends by itself and is kept', crashed.recording === false && /fechado/.test(crashed.stoppedBecause ?? '') && crashed.entryCount > 0, crashed)
  await api("selectBookmaker('betional')")
  const other = (await api('getDiagnosticStatus()')).value
  check('another house: nothing of the previous one', other.entryCount === 0 && other.house === undefined, other)
  await api("selectBookmaker('betdex')")
  const none = await api('startDiagnostic()')
  check('house without a browser: refused', /não usa o navegador/.test(none.error ?? ''), none)
  const deleted = await api('deleteDiagnosticFiles()')
  check('files deleted by the user', deleted.value === 1 && fs.readdirSync(directory).length === 0, deleted)

  await inMain('setTimeout(() => electron.app.quit(), 500); return true')
  socket.close()
  const code = child.exitCode ?? await Promise.race([new Promise((resolve) => child.once('exit', resolve)), wait(20000).then(() => 'timeout')])
  check('graceful exit', code === 0 && /OpenBot encerrado/.test(output), code)
}
main().catch((error) => { check('completed', false, String(error)) }).finally(async () => {
  if (child && child.exitCode === null) child.kill('SIGKILL')
  await wait(500)
  server.closeAllConnections(); server.close()
  fs.rmSync(work, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 })
  console.log(`RC-G03 ELECTRON: ${pass} PASS / ${fail} FAIL`)
  process.exit(fail === 0 ? 0 : 1)
})
