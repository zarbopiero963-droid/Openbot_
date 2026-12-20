import type { BrowserWindow } from 'electron'
import { logger } from '@logging/index'
import type { BetfairLoginResult } from '@bolt-types/index'
import { betfairLoginService } from './BetfairLoginService'
import { GEOLOCATION_BLOCKED_USER_ERROR } from './externalChrome'
import {
  browserManager,
  type BrowserBounds,
  type BrowserSessionStatus,
  type BrowserStatus
} from './BrowserManager'

export type { BrowserSessionStatus, BrowserStatus, BrowserBounds }

export class BetfairBrowser {
  getStatus(): BrowserStatus {
    return browserManager.getStatus()
  }

  subscribe(listener: (status: BrowserStatus) => void): () => void {
    return browserManager.subscribe(listener)
  }

  setMainWindow(window: BrowserWindow): void {
    browserManager.setMainWindow(window)
  }

  setBetfairUrl(url: string): void {
    browserManager.setBetfairUrl(url)
  }

  async reopenExchangeIfVisible(): Promise<void> {
    await browserManager.reopenExchangeIfVisible()
  }

  enableNetworkDebug(enabled: boolean): void {
    browserManager.enableNetworkDebug(enabled)
  }

  getWebContents() {
    return browserManager.getWebContents()
  }

  getNetworkMonitor() {
    return browserManager.getNetworkMonitor()
  }

  getNetworkRecorder() {
    return browserManager.getNetworkRecorder()
  }

  async startDiagnosticRecording(label?: string) {
    return browserManager.startDiagnosticRecording(label)
  }

  async stopDiagnosticRecording() {
    return browserManager.stopDiagnosticRecording()
  }

  getDiagnosticRecorderStatus() {
    return browserManager.getDiagnosticRecorderStatus()
  }

  getDiagnosticEntries() {
    return browserManager.getDiagnosticEntries()
  }

  addDiagnosticMarker(label: string) {
    return browserManager.addDiagnosticMarker(label)
  }

  clearDiagnosticEntries() {
    return browserManager.clearDiagnosticEntries()
  }

  exportDiagnosticReport() {
    return browserManager.exportDiagnosticReport()
  }

  exportDiagnosticToFile() {
    return browserManager.exportDiagnosticToFile()
  }

  subscribeDiagnosticEntries(listener: (entry: import('./BetfairNetworkRecorder').DiagnosticNetworkEntry) => void) {
    return browserManager.subscribeDiagnosticEntries(listener)
  }

  async launch(): Promise<void> {
    logger.info('BetfairBrowser pronto', 'BetfairBrowser')
  }

  async navigateToBetfair(url: string): Promise<void> {
    browserManager.setBetfairUrl(url)
    await browserManager.open()
  }

  async open(): Promise<BrowserStatus> {
    return browserManager.open()
  }

  async openEvent(url: string): Promise<BrowserStatus> {
    return browserManager.openEvent(url)
  }

  show(bounds: BrowserBounds): void {
    browserManager.show(bounds)
  }

  hide(): void {
    browserManager.hide()
  }

  async checkSession(): Promise<BrowserSessionStatus> {
    return browserManager.checkSession()
  }

  /** Verifica esplicita dell'utente (IPC `betfair:check-session`). */
  async verifySessionByUser(): Promise<BrowserSessionStatus> {
    return browserManager.verifySessionByUser()
  }

  isGeolocationBlocked(): boolean {
    return browserManager.isGeolocationBlocked()
  }

  async disconnectSession(): Promise<void> {
    await browserManager.disconnectSession()
  }

  async loginWithBrowser(): Promise<BetfairLoginResult> {
    // RC-B01: login esplicito dell'utente — un blocco già presente può essere tolto da questo login.
    browserManager.beginUserLogin()
    const result = await betfairLoginService.loginWithBrowser(browserManager.getBetfairUrl())
    browserManager.applyLoginResult(result)
    if (result.success && browserManager.isGeolocationBlocked()) {
      // RC-B01: sessione autenticata ma pagina "geolocation-required": capability BLOCKED.
      return { success: false, error: GEOLOCATION_BLOCKED_USER_ERROR, url: result.url }
    }
    return result
  }

  async ensureSession(): Promise<BetfairLoginResult> {
    await browserManager.preparePersistedSession()
    await browserManager.checkSession()
    if (browserManager.getStatus().status === 'connected') {
      return { success: true, url: browserManager.getStatus().url }
    }
    return {
      success: false,
      error: 'Faça login no Dashboard ou inicie o bot para autenticar na Betfair'
    }
  }

  setAutoReloginEnabled(enabled: boolean): void {
    browserManager.setAutoReloginEnabled(enabled)
  }

  getBetfairUrl(): string {
    return browserManager.getBetfairUrl()
  }

  async preparePersistedSession(): Promise<void> {
    return browserManager.preparePersistedSession()
  }

  async shutdownBrowser(): Promise<void> {
    return browserManager.shutdownBrowser()
  }

  async close(): Promise<void> {
    await browserManager.close()
  }

  isConnected(): boolean {
    return browserManager.isConnected()
  }
}

export const betfairBrowser = new BetfairBrowser()
