import { join } from 'path'
import { app, BrowserWindow } from 'electron'
import { appOrchestrator } from '@api/index'
import { logger } from '@logging/index'
import { runtimeSecrets } from '@secrets/index'
import { registerIpcHandlers } from './ipc'
import { createMainWindow } from './window'
import { acquireSingleInstanceGuard } from './singleInstance'

// RC-B06: before any other program starts, so that none inherits the credentials of the operator.
runtimeSecrets.load()

let isQuitting = false
let shutdownStarted = false
let betfairSessionPersisted = false

// Mantém userData estável entre dev/prod em cada sistema operacional (openbot).
app.setName('openbot')
app.setPath('userData', join(app.getPath('appData'), 'openbot'))
logger.info(`userData Chromium: ${app.getPath('userData')}`, 'Main')

const ownsSingleInstance = acquireSingleInstanceGuard(
  () => app.requestSingleInstanceLock(),
  () => app.quit(),
  (listener) => { app.on('second-instance', listener) },
  () => BrowserWindow.getAllWindows()
)

if (ownsSingleInstance) {
// RC-C04: only the process that owns the instance writes the files.
logger.writeTo(join(app.getPath('userData'), 'logs'))

app.whenReady().then(async () => {
  await appOrchestrator.initialize()
  registerIpcHandlers()
  const mainWindow = createMainWindow()
  await appOrchestrator.setupBetfairBrowser(mainWindow)

  mainWindow.on('close', (event) => {
    if (betfairSessionPersisted) return
    event.preventDefault()
    void appOrchestrator.persistBetfairSession().finally(() => {
      betfairSessionPersisted = true
      mainWindow.destroy()
    })
  })

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) {
      const win = createMainWindow()
      void appOrchestrator.setupBetfairBrowser(win)
    }
  })

  // CI-only lifecycle hook: requests a normal app.quit() after startup so
  // packaging tests exercise before-quit and the complete async teardown.
  const smokeQuitAfterMs = Number(process.env.OPENBOT_SMOKE_QUIT_AFTER_MS)
  if (Number.isInteger(smokeQuitAfterMs) && smokeQuitAfterMs >= 1000 && smokeQuitAfterMs <= 60000) {
    logger.info(`CI graceful-shutdown smoke scheduled in ${smokeQuitAfterMs}ms`, 'Main')
    setTimeout(() => app.quit(), smokeQuitAfterMs)
  }
})

app.on('before-quit', (event) => {
  if (isQuitting) return
  event.preventDefault()
  if (shutdownStarted) return
  shutdownStarted = true
  void appOrchestrator.shutdown().then(() => {
    isQuitting = true
    app.quit()
  }).catch((error: unknown) => {
    logger.error(`Shutdown fallito: ${error instanceof Error ? error.stack ?? error.message : String(error)}`, 'Main')
    app.exit(1)
  })
})

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') {
    app.quit()
  }
})

}

process.on('uncaughtException', (error) => {
  logger.error(`Exceção não tratada: ${error.stack ?? error.message}`, 'Main')
})

process.on('unhandledRejection', (reason) => {
  logger.error(`Promise rejeitada: ${reason instanceof Error ? reason.stack ?? reason.message : String(reason)}`, 'Main')
})
