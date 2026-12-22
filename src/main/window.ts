import { BrowserWindow, Menu } from 'electron'
import { join } from 'path'
import { logger } from '@logging/index'
import { openOfficialLinkFromPage } from '../browser/officialLinks'
import { areDevToolsAllowed } from '../browser/devTools'
import { buildAppMenu, devRendererUrl, isAppUrl, rendererIndexPath } from './security'

let mainWindow: BrowserWindow | null = null

export function createMainWindow(): BrowserWindow {
  const devTools = areDevToolsAllowed()
  Menu.setApplicationMenu(Menu.buildFromTemplate(buildAppMenu(devTools)))
  const window = new BrowserWindow({
    width: 1280,
    height: 860,
    minWidth: 1024,
    minHeight: 700,
    show: false,
    title: 'OpenBot — Assistente de Apostas',
    backgroundColor: '#0f1419',
    webPreferences: {
      preload: join(__dirname, '../preload/index.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      devTools
    }
  })

  mainWindow = window

  window.on('ready-to-show', () => {
    window.show()
  })

  window.on('closed', () => {
    mainWindow = null
  })

  window.webContents.setWindowOpenHandler(({ url }) => {
    openOfficialLinkFromPage(url)
    return { action: 'deny' }
  })

  // RC-B05: this window has the OpenBot preload, so it only ever shows the OpenBot interface.
  window.webContents.on('will-navigate', (event, url) => {
    if (isAppUrl(url)) return
    event.preventDefault()
    logger.warning('Navegação da janela principal recusada', 'Main')
  })

  const devUrl = devRendererUrl()
  if (devUrl) {
    window.loadURL(devUrl)
  } else {
    window.loadFile(rendererIndexPath())
  }

  return window
}

export function getMainWindow(): BrowserWindow | null {
  return mainWindow
}
