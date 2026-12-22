// RC-B05 check on the REAL running application (development build or installed package): the app is started with the
// Node inspector on 127.0.0.1 and the facts are read inside its main process: menu, window preferences, DevTools,
// navigation, links, IPC sender. The external Chrome is replaced (CHROME_PATH) by a recorder that writes its arguments
// and exits, so no provider page is opened. Linux only. No account, no network request made by this script.
// Evidence level 1 on the artifact (no provider involved).
// Usage: node rc-b05-electron.cjs [--diagnostics] <openbot binary> [arguments of the binary]
// (or: ELECTRON_RUN_AS_NODE=1 <openbot binary> rc-b05-electron.cjs <openbot binary> …). A display is needed (Xvfb).
// --diagnostics: starts it with OPENBOT_DEVTOOLS=1 and expects DevTools and reload to be available.
'use strict'
const fs = require('fs'), os = require('os'), path = require('path'), { spawn } = require('child_process')
const args = process.argv.slice(2)
const diagnostics = args[0] === '--diagnostics' && Boolean(args.shift())
const [binary, ...binaryArgs] = args
const work = fs.mkdtempSync(path.join(os.tmpdir(), 'b05-'))
const recorder = path.join(work, 'chrome-recorder.sh'), recorded = path.join(work, 'chrome-args')
fs.mkdirSync(recorded)
// One file for each start: the three houses start together.
fs.writeFileSync(recorder, `#!/bin/sh\nprintf '%s\\n' "$@" > '${recorded}'/$$\nexit 1\n`, { mode: 0o755 })

let pass = 0, fail = 0
const check = (name, ok, detail) => { console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${ok || detail === undefined ? '' : `  ${JSON.stringify(detail)}`}`); ok ? pass++ : fail++ }
const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms))

const env = { ...process.env, HOME: work, XDG_CONFIG_HOME: path.join(work, '.config'), CHROME_PATH: recorder }
for (const name of ['ELECTRON_RUN_AS_NODE', 'OPENBOT_DEVTOOLS', 'ELECTRON_RENDERER_URL']) delete env[name]
if (diagnostics) env.OPENBOT_DEVTOOLS = '1'
// A packaged build must ignore this address (nothing listens there).
else env.ELECTRON_RENDERER_URL = 'http://127.0.0.1:9/'
const child = spawn(binary, ['--inspect=127.0.0.1:0', ...binaryArgs], { env, stdio: ['ignore', 'pipe', 'pipe'] })
let output = ''
child.stdout.on('data', (chunk) => { output += chunk })
child.stderr.on('data', (chunk) => { output += chunk })

async function main() {
  let address
  for (let i = 0; i < 120 && !(address = /ws:\/\/127\.0\.0\.1:\S+/.exec(output)?.[0]); i++) await wait(250)
  if (!address) throw new Error(`inspector not available: ${output.slice(-600)}`)
  const socket = new WebSocket(address)
  await new Promise((resolve, reject) => { socket.onopen = resolve; socket.onerror = () => reject(new Error('inspector connection failed')) })
  const pending = new Map()
  let id = 0
  socket.onmessage = (message) => { const data = JSON.parse(message.data); pending.get(data.id)?.(data); pending.delete(data.id) }
  /** Runs an async function body in the main process of the application. */
  const inMain = async (body) => {
    const reply = await new Promise((resolve) => {
      pending.set(++id, resolve)
      socket.send(JSON.stringify({ id, method: 'Runtime.evaluate', params: {
        expression: `(async () => { const electron = require('electron'); const wait = (ms) => new Promise((r) => setTimeout(r, ms));
          const win = electron.BrowserWindow.getAllWindows()[0]; ${body} })()`,
        includeCommandLineAPI: true, awaitPromise: true, returnByValue: true } }))
    })
    if (reply.error || reply.result.exceptionDetails) throw new Error(JSON.stringify(reply.error ?? reply.result.exceptionDetails.exception?.description))
    return reply.result.result.value
  }
  for (let i = 0; i < 80 && !(await inMain('return Boolean(win && !win.webContents.isLoading())')); i++) await wait(250)
  await wait(1500)

  const info = await inMain(`
    const items = []; const walk = (menu) => { for (const item of menu.items) { items.push([item.role ?? '', String(item.accelerator ?? '')]); if (item.submenu) walk(item.submenu) } };
    walk(electron.Menu.getApplicationMenu());
    return { packaged: electron.app.isPackaged, url: win.webContents.getURL(), prefs: win.webContents.getLastWebPreferences(), items,
      switches: ['disable-blink-features', 'enable-automation'].filter((name) => electron.app.commandLine.hasSwitch(name)) }`)
  console.log(`INFO  packaged=${info.packaged} diagnostics=${diagnostics}`)
  const devTools = diagnostics || !info.packaged
  const developer = info.items.filter(([role, key]) => /reload|devtools/i.test(role) || /^(F5|F12|.*\+R|.*\+I)$/i.test(key))
  check(`menu: ${devTools ? 'DevTools and reload available' : 'no DevTools or reload item or shortcut'}`, info.items.length > 10 && developer.length === (devTools ? 3 : 0), info.items)
  check('window: sandbox, contextIsolation, no Node', info.prefs.sandbox === true && info.prefs.contextIsolation === true && info.prefs.nodeIntegration === false, info.prefs)
  if (info.packaged) check('packaged: own page loaded, ELECTRON_RENDERER_URL ignored', /^file:\/\/.*\/out\/renderer\/index\.html/.test(info.url), info.url)
  check('embedded browser: no switch that hides the automation', info.switches.length === 0, info.switches)

  const opened = await inMain(`win.webContents.openDevTools({ mode: 'detach' }); await wait(2500);
    const open = win.webContents.isDevToolsOpened(); if (open) win.webContents.closeDevTools(); return open`)
  check(`openDevTools(): ${devTools ? 'opened' : 'refused'}`, opened === devTools, opened)

  const page = await inMain(`return win.webContents.executeJavaScript("(async () => ({ node: typeof require + typeof process, api: typeof window.boltAPI, mode: await window.boltAPI.getMode(), gate: await window.boltAPI.getRealGate() }))()")`)
  check('interface: no Node in the page, IPC served, SIMULATION with LIVE off', page.node === 'undefinedundefined' && page.api === 'object' && page.mode === 'SIMULATION' && page.gate.live === false, page)

  const links = await inMain(`
    const calls = []; electron.shell.openExternal = async (url) => { calls.push(url) };
    const before = win.webContents.getURL(), windows = electron.BrowserWindow.getAllWindows().length;
    for (const url of ['https://betfair.com.evil.example/', 'http://www.betfair.com/', 'file:///etc/passwd', 'https://www.betfair.com/help'])
      await win.webContents.executeJavaScript('void window.open(' + JSON.stringify(url) + ')', true);
    await win.webContents.executeJavaScript("void (location.href = 'https://betfair.com.evil.example/')", true);
    await wait(1500);
    return { calls, same: before === win.webContents.getURL(), windows: electron.BrowserWindow.getAllWindows().length - windows }`)
  check('links: only the official https one opened, no new window, no navigation', links.same && links.windows === 0 && links.calls.join() === 'https://www.betfair.com/help', links)

  const other = await inMain(`
    const fs = require('fs'), file = ${JSON.stringify(path.join(work, 'index.html'))}; fs.writeFileSync(file, '<p>other</p>');
    const intruder = new electron.BrowserWindow({ show: false, webPreferences: { preload: require('path').join(electron.app.getAppPath(), 'out/preload/index.js'), sandbox: true, contextIsolation: true } });
    await intruder.loadFile(file);
    const result = await intruder.webContents.executeJavaScript("window.boltAPI.getMode().then((mode) => 'served ' + mode, (error) => 'refused ' + error.message)");
    intruder.destroy(); return result`)
  check('T-B05-01 another window with the same preload: IPC refused', /^refused .*remetente não autorizado/.test(other), other)

  await inMain(`await win.webContents.executeJavaScript("Promise.allSettled([window.boltAPI.openBetfairBrowser(), window.boltAPI.openBetionalBrowser(), window.boltAPI.openEx96Browser()]).then(() => true)"); return true`)
  const starts = fs.readdirSync(recorded).map((name) => fs.readFileSync(path.join(recorded, name), 'utf8').trim().split('\n'))
  const profiles = new Set(starts.map((list) => /chrome-(\w+)-profile/.exec(list.join(' '))?.[1]))
  check('#78 the three houses start Chrome with --enable-automation and nothing that hides it', ['betfair', 'betional', 'ex96'].every((name) => profiles.has(name)) &&
    starts.every((list) => list.includes('--enable-automation') && !list.some((arg) => /AutomationControlled|disable-blink-features/.test(arg))), starts)

  await inMain('setTimeout(() => electron.app.quit(), 500); return true')
  socket.close() // an attached inspector keeps the process waiting
  const code = child.exitCode ?? await Promise.race([new Promise((resolve) => child.once('exit', resolve)), wait(20000).then(() => 'timeout')])
  check('graceful exit', code === 0 && /OpenBot encerrado/.test(output) && /Interface conectada/.test(output), code)
}
main().catch((error) => { check('completed', false, String(error)) }).finally(() => {
  if (child.exitCode === null) child.kill('SIGKILL')
  fs.rmSync(work, { recursive: true, force: true })
  console.log(`RC-B05 ELECTRON: ${pass} PASS / ${fail} FAIL`)
  process.exit(fail === 0 ? 0 : 1)
})
