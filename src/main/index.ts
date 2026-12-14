import { join } from 'path'
import { app, BrowserWindow } from 'electron'
import { appOrchestrator } from '@api/index'
import { logger } from '@logging/index'
import { registerIpcHandlers } from './ipc'
import { createMainWindow } from './window'

let isQuitting = false
let betfairSessionPersisted = false

// Mantém userData estável entre dev/prod em cada sistema operacional (openbot).
app.setName('openbot')
app.setPath('userData', join(app.getPath('appData'), 'openbot'))
logger.info(`userData Chromium: ${app.getPath('userData')}`, 'Main')
// Ajuda o gerenciador de senhas do Chromium no navegador embutido
app.commandLine.appendSwitch('disable-blink-features', 'AutomationControlled')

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
})

app.on('before-quit', (event) => {
  if (isQuitting) return
  event.preventDefault()
  void appOrchestrator.shutdown().finally(() => {
    isQuitting = true
    app.quit()
  })
})

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') {
    app.quit()
  }
})

process.on('uncaughtException', (error) => {
  logger.error(`Exceção não tratada: ${error.message}`, 'Main')
})

process.on('unhandledRejection', (reason) => {
  logger.error(`Promise rejeitada: ${String(reason)}`, 'Main')
})
