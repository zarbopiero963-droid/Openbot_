import { beforeEach, describe, expect, it, vi } from 'vitest'

// RC-B05: menu, window options, navigation and IPC sender checks. Electron is a recording stub (level 1);
// the same facts are read on the installed package by scripts/certification/rc-b05-electron.cjs.
const e = vi.hoisted(() => ({
  packaged: true,
  handlers: new Map<string, (...args: unknown[]) => unknown>(),
  listeners: new Map<string, (...args: unknown[]) => unknown>(),
  menus: [] as unknown[],
  options: [] as Array<{ webPreferences: Record<string, unknown> }>,
  loaded: [] as string[],
  opened: [] as string[],
  view: null as unknown,
  emit: new Map<string, (...args: unknown[]) => unknown>(),
  openHandler: null as null | ((details: { url: string }) => { action: string }),
  calls: [] as string[]
}))
vi.mock('electron', () => {
  const contents = () => ({
    mainFrame: { url: '' },
    on: (name: string, fn: (...args: unknown[]) => unknown) => e.emit.set(name, fn),
    setWindowOpenHandler: (fn: typeof e.openHandler) => { e.openHandler = fn },
    setUserAgent: vi.fn(),
    send: vi.fn(),
    session: { webRequest: new Proxy({}, { get: () => vi.fn() }) },
    debugger: { on: vi.fn(), isAttached: () => false }
  })
  class Recorder {
    static getAllWindows = () => []
    webContents = contents()
    constructor(options: (typeof e.options)[number]) { e.options.push(options); e.view = this }
    on = vi.fn()
    isDestroyed = () => false
    loadURL = (url: string) => { e.loaded.push(url) }
  }
  return {
    app: { get isPackaged() { return e.packaged }, getPath: () => '/tmp/openbot-test-userdata' },
    BrowserWindow: Recorder,
    BrowserView: Recorder,
    Menu: { buildFromTemplate: (template: unknown) => template, setApplicationMenu: (menu: unknown) => e.menus.push(menu) },
    shell: { openExternal: async (url: string) => { e.opened.push(url) } },
    session: { fromPartition: () => ({ cookies: { on: vi.fn() }, setPermissionRequestHandler: vi.fn(), setPermissionCheckHandler: vi.fn() }) },
    ipcMain: {
      handle: (name: string, fn: (...args: unknown[]) => unknown) => e.handlers.set(name, fn),
      on: (name: string, fn: (...args: unknown[]) => unknown) => e.listeners.set(name, fn)
    }
  }
})
vi.mock('@logging/index', () => ({
  logger: { info: vi.fn(), warning: vi.fn(), debug: vi.fn(), error: vi.fn(), subscribe: () => { e.calls.push('subscribe'); return () => {} } },
  maskSensitiveData: (value: unknown) => value
}))
vi.mock('@api/index', () => ({
  appOrchestrator: new Proxy({}, { get: (_t, key) => () => { e.calls.push(String(key)); return String(key) } })
}))
vi.mock('@auth/index', () => ({ authManager: new Proxy({}, { get: (_t, key) => async () => { e.calls.push(String(key)) } }) }))
vi.mock('@futodds/index', () => ({ futoddsClient: {} }))

import { resolve } from 'path'
import { fileURLToPath, pathToFileURL } from 'url'
import { buildAppMenu, isAppUrl, rendererIndexPath, rendererIndexUrl } from '../../src/main/security'
import { areDevToolsAllowed } from '../../src/browser/devTools'
import { createMainWindow } from '../../src/main/window'
import { registerIpcHandlers } from '../../src/main/ipc'
import { BrowserManager } from '../../src/browser/BrowserManager'

const APP_URL = pathToFileURL(rendererIndexPath()).href
const roles = (menu: unknown) => JSON.stringify(menu).match(/"(role|accelerator)":"[^"]+"/g) ?? []
const forbidden = (menu: unknown) => roles(menu).filter((item) => /reload|devtools|accelerator/i.test(item))

beforeEach(() => {
  vi.unstubAllEnvs()
  vi.stubEnv('OPENBOT_DEVTOOLS', undefined)
  vi.stubEnv('ELECTRON_RENDERER_URL', undefined)
  e.packaged = true
  for (const list of [e.menus, e.options, e.loaded, e.opened, e.calls]) list.length = 0
})

describe('T-B05-03 / T-B05-04 — DevTools and reload', () => {
  it('packaged build: no DevTools or reload item or shortcut, DevTools disabled in the window', () => {
    createMainWindow()
    expect(e.menus).toHaveLength(1)
    expect(roles(e.menus[0]).length).toBeGreaterThan(8)
    expect(forbidden(e.menus[0])).toEqual([])
    for (const platform of ['win32', 'linux', 'darwin'] as const) expect(forbidden(buildAppMenu(false, platform))).toEqual([])
    expect(e.options[0].webPreferences).toMatchObject({ devTools: false, sandbox: true, contextIsolation: true, nodeIntegration: false })
  })

  it('development build, or a packaged one started with OPENBOT_DEVTOOLS=1: available', () => {
    e.packaged = false
    createMainWindow()
    e.packaged = true
    vi.stubEnv('OPENBOT_DEVTOOLS', '1')
    createMainWindow()
    for (const index of [0, 1]) {
      expect(forbidden(e.menus[index])).toEqual(['"role":"reload"', '"role":"forceReload"', '"role":"toggleDevTools"'])
      expect(e.options[index].webPreferences.devTools).toBe(true)
    }
  })

  it.each(['0', 'true', ''])('OPENBOT_DEVTOOLS=%j does not enable them on a packaged build', (value) => {
    vi.stubEnv('OPENBOT_DEVTOOLS', value)
    expect(areDevToolsAllowed()).toBe(false)
  })
})

describe('T-B05-02 — provider view', () => {
  it.each([[true, false], [false, true]])('sandbox on, isolated, no Node (packaged %s)', (packaged, devTools) => {
    e.packaged = packaged
    new BrowserManager().ensureViewForLogin()
    expect(e.options.at(-1)!.webPreferences).toEqual({
      partition: 'persist:betfair', sandbox: true, contextIsolation: true, nodeIntegration: false, devTools
    })
  })

  it('a link opened by the page goes to the system browser only for an official domain', async () => {
    new BrowserManager().ensureViewForLogin()
    expect(e.openHandler!({ url: 'https://evil.example/' })).toEqual({ action: 'deny' })
    expect(e.openHandler!({ url: 'https://www.betfair.com/help' })).toEqual({ action: 'deny' })
    await vi.waitFor(() => expect(e.opened).toEqual(['https://www.betfair.com/help']))
  })
})

describe('main window: only the OpenBot interface', () => {
  const navigate = (url: string) => {
    const event = { preventDefault: vi.fn() }
    e.emit.get('will-navigate')!(event, url)
    return event.preventDefault.mock.calls.length === 0
  }

  it('packaged: loads its own file and ignores ELECTRON_RENDERER_URL', () => {
    vi.stubEnv('ELECTRON_RENDERER_URL', 'http://127.0.0.1:5173')
    createMainWindow()
    expect(e.loaded).toEqual([APP_URL])
    expect(isAppUrl('http://127.0.0.1:5173/')).toBe(false)
    expect(isAppUrl(APP_URL)).toBe(true)
  })

  it('the address can be read back also when the installation path has a % (or a space, an accent, a #)', () => {
    const path = resolve('/x/100% y/é #1/index.html')
    expect(fileURLToPath(rendererIndexUrl(path))).toBe(path)
  })

  it('development: loads the dev server, whose origin is the interface', () => {
    e.packaged = false
    vi.stubEnv('ELECTRON_RENDERER_URL', 'http://localhost:5173')
    createMainWindow()
    expect(e.loaded).toEqual(['http://localhost:5173'])
    expect(isAppUrl('http://localhost:5173/index.html')).toBe(true)
    expect(isAppUrl('http://localhost:5174/')).toBe(false)
    expect(isAppUrl(APP_URL)).toBe(false)
  })

  it('refuses navigation and unofficial links', async () => {
    createMainWindow()
    expect(navigate(APP_URL)).toBe(true)
    for (const url of ['https://www.betfair.com/', 'file:///etc/passwd', `${APP_URL}.evil`, 'about:blank', 'x']) expect(navigate(url)).toBe(false)
    expect(e.openHandler!({ url: 'file:///etc/passwd' })).toEqual({ action: 'deny' })
    expect(e.openHandler!({ url: 'https://betional.com/' })).toEqual({ action: 'deny' })
    await vi.waitFor(() => expect(e.opened).toEqual(['https://betional.com/']))
  })
})

describe('T-B05-01 — IPC sender', () => {
  type Contents = { mainFrame: { url: string }; id?: number; isDestroyed?: () => boolean; once?: () => void }
  let contents: Contents
  let closed = false
  beforeEach(() => {
    closed = false
    registerIpcHandlers()
    const window = createMainWindow()
    window.isDestroyed = () => closed
    contents = window.webContents as unknown as Contents
    contents.mainFrame.url = APP_URL
    Object.assign(contents, { id: 1, isDestroyed: () => false, once: () => {} })
  })
  const trusted = () => ({ sender: contents, senderFrame: contents.mainFrame })
  const untrusted: Array<[string, () => object]> = [
    ['a subframe', () => ({ sender: contents, senderFrame: { url: APP_URL } })],
    ['another webContents', () => { const other = { mainFrame: { url: APP_URL } }; return { sender: other, senderFrame: other.mainFrame } }],
    ['the main frame showing another page', () => { contents.mainFrame.url = 'https://www.betfair.com/'; return trusted() }],
    ['another local file', () => { contents.mainFrame.url = 'file:///tmp/index.html'; return trusted() }],
    ['a frame already gone', () => ({ sender: contents, senderFrame: null })],
    ['an empty event', () => ({})],
    ['a closed window', () => { closed = true; return trusted() }]
  ]

  it('counter-proof: the interface is served on every channel', async () => {
    for (const [channel, handler] of e.handlers) if (!channel.startsWith('auth:')) await handler(trusted())
    e.listeners.get('logs:subscribe')!(trusted())
    expect(e.calls).toContain('getBookmaker')
    expect(e.calls).toContain('subscribe')
  })

  it.each(untrusted)('%s → refused on every channel, nothing executed', async (_name, event) => {
    const forged = event()
    expect(e.handlers.size).toBeGreaterThan(75)
    for (const [channel, handler] of e.handlers) {
      await expect(async () => handler(forged), channel).rejects.toThrow('remetente não autorizado')
    }
    expect([...e.listeners.keys()].sort()).toEqual(['logs:subscribe', 'logs:unsubscribe'])
    for (const listener of e.listeners.values()) listener(forged)
    expect(e.calls).toEqual([])
  })
})
