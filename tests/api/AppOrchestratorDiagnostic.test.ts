import { mkdtempSync, readdirSync, readFileSync, rmSync } from 'fs'
import { tmpdir } from 'os'
import { join } from 'path'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'

// RC-G03: which page is recorded, for which house, and where the files go. Sessions and capture are stubs (level 1).
const h = vi.hoisted(() => ({ userData: '' }))
vi.mock('electron', () => ({
  app: { getPath: () => h.userData }, ipcMain: { handle: vi.fn(), on: vi.fn() }, shell: {},
  BrowserWindow: class {}, BrowserView: class {}, session: { fromPartition: () => ({}) }, safeStorage: { isEncryptionAvailable: () => false }
}))
import type { Page } from 'puppeteer-core'
import { AppOrchestrator } from '../../src/api/AppOrchestrator'
import { betfairBrowser } from '../../src/browser/BetfairBrowser'
import { externalChromeSession } from '../../src/browser/externalChrome'
import { networkRecorder } from '../../src/browser/NetworkRecorder'
import { betionalSession } from '../../src/betional/BetionalSession'
import { ex96Session } from '../../src/ex96/Ex96Session'
import { storageManager } from '@storage/index'

const emitter = { on: () => {}, once: () => {}, off: () => {} }
const captured: string[] = []
const page = (name: string) => ({
  ...emitter, browser: () => emitter, isClosed: () => false,
  createCDPSession: async () => { captured.push(name); return { on: () => {}, send: async () => ({}), detach: async () => {}, removeAllListeners: () => {} } }
}) as unknown as Page

type House = 'betfair' | 'betional' | 'ex96' | 'betdex'
const app = (bookmaker: House) => Object.assign(Object.create(AppOrchestrator.prototype) as AppOrchestrator, { bookmaker })
beforeEach(() => { h.userData = mkdtempSync(join(tmpdir(), 'g03-')); captured.length = 0 })
afterEach(async () => { await networkRecorder.discard(); vi.restoreAllMocks(); rmSync(h.userData, { recursive: true, force: true }) })

it('records the page of the house in use', async () => {
  vi.spyOn(betfairBrowser, 'pageToRecord').mockResolvedValue(page('betfair'))
  vi.spyOn(betionalSession, 'networkPage').mockReturnValue(page('betional'))
  vi.spyOn(ex96Session, 'networkPage').mockReturnValue(page('ex96'))
  for (const house of ['betfair', 'betional', 'ex96'] as const) {
    expect(await app(house).startDiagnostic()).toMatchObject({ recording: true, house })
    await app(house).stopDiagnostic()
  }
  expect(captured).toEqual(['betfair', 'betional', 'ex96'])
})

it('refuses a house without a browser, and Betional or 96EX without an open page', async () => {
  await expect(app('betdex').startDiagnostic()).rejects.toThrow('não usa o navegador')
  await expect(app('betional').startDiagnostic()).rejects.toThrow('Abra a Betional')
  await expect(app('ex96').startDiagnostic()).rejects.toThrow('Abra a 96EX')
  expect(() => externalChromeSession.networkPage()).toThrow('Abra a Betfair')
  expect(networkRecorder.isRecording()).toBe(false)
})

it('the house changed while Betfair was opening: nothing is recorded', async () => {
  const orchestrator = app('betfair')
  vi.spyOn(betfairBrowser, 'pageToRecord').mockImplementation(async () => { Object.assign(orchestrator, { bookmaker: 'ex96' }); return page('betfair') })
  await expect(orchestrator.startDiagnostic()).rejects.toThrow('trocada')
  expect(captured).toEqual([])
})

it('saves in the profile of the user and deletes when asked', async () => {
  vi.spyOn(ex96Session, 'networkPage').mockReturnValue(page('ex96'))
  const orchestrator = app('ex96')
  await orchestrator.startDiagnostic('lab')
  orchestrator.addDiagnosticMarker('here')
  const { path } = orchestrator.saveDiagnosticReport()
  expect(path.startsWith(join(h.userData, 'diagnostics'))).toBe(true)
  expect(JSON.parse(readFileSync(path, 'utf8'))).toMatchObject({ house: 'ex96', label: 'lab', entries: [{ markerLabel: 'here' }] })
  expect(orchestrator.deleteDiagnosticFiles()).toBe(1)
  expect(readdirSync(join(h.userData, 'diagnostics'))).toEqual([])
})

it('another house: the recording is stopped and forgotten', async () => {
  vi.spyOn(ex96Session, 'networkPage').mockReturnValue(page('ex96'))
  const orchestrator = app('ex96')
  await orchestrator.startDiagnostic()
  orchestrator.addDiagnosticMarker('here')
  // What follows needs the whole application: not the subject here.
  await orchestrator.selectBookmaker('betdex').catch(() => undefined)
  expect(orchestrator.getDiagnosticStatus()).toMatchObject({ recording: false, entryCount: 0 })
})

it('a recording started while the change of house was waiting for the orders does not go on', async () => {
  vi.spyOn(ex96Session, 'networkPage').mockReturnValue(page('ex96'))
  const orchestrator = app('ex96')
  let free = () => {}
  vi.spyOn(storageManager, 'isInitialized').mockReturnValue(true)
  vi.spyOn(storageManager, 'withOrderExecutionLock').mockImplementation(async (work) => { await new Promise<void>((resolve) => { free = resolve }); return work() })
  const change = orchestrator.selectBookmaker('betional').catch(() => undefined)
  await vi.waitFor(() => expect(storageManager.withOrderExecutionLock).toHaveBeenCalled())
  await orchestrator.startDiagnostic()
  expect(networkRecorder.isRecording()).toBe(true)
  free(); await change
  expect(orchestrator.getBookmaker()).toBe('betional')
  expect(orchestrator.getDiagnosticStatus()).toMatchObject({ recording: false, entryCount: 0 })
})

it('the application closes: the recording ends before the browser', async () => {
  vi.spyOn(ex96Session, 'networkPage').mockReturnValue(page('ex96'))
  const orchestrator = Object.assign(app('ex96'), { realOrderReconciliation: { stop: () => {} }, simulationReconciliation: { stop: () => {} } })
  await orchestrator.startDiagnostic()
  // Nothing after this step is the subject here.
  const browser = vi.spyOn(betfairBrowser, 'shutdownBrowser').mockImplementation(async () => { expect(networkRecorder.isRecording()).toBe(false); throw new Error('enough') })
  await expect(orchestrator.shutdown()).rejects.toThrow('enough')
  expect(browser).toHaveBeenCalledOnce()
})
