import { app, type BrowserWindow, type IpcMainEvent, type IpcMainInvokeEvent, type MenuItemConstructorOptions } from 'electron'
import { normalize, join } from 'path'
import { fileURLToPath, pathToFileURL } from 'url'

/** Explicit application menu: without it Electron installs its own, with Reload and Toggle Developer Tools. */
export function buildAppMenu(devTools: boolean, platform: NodeJS.Platform = process.platform): MenuItemConstructorOptions[] {
  const separator: MenuItemConstructorOptions = { type: 'separator' }
  return [
    ...(platform === 'darwin' ? [{ role: 'appMenu' } as MenuItemConstructorOptions] : []),
    { label: 'Arquivo', submenu: [{ role: 'quit', label: 'Sair' }] },
    {
      label: 'Editar',
      submenu: [
        { role: 'undo', label: 'Desfazer' },
        { role: 'redo', label: 'Refazer' },
        separator,
        { role: 'cut', label: 'Recortar' },
        { role: 'copy', label: 'Copiar' },
        { role: 'paste', label: 'Colar' },
        { role: 'selectAll', label: 'Selecionar tudo' }
      ]
    },
    {
      label: 'Exibir',
      submenu: [
        ...(devTools
          ? ([
              { role: 'reload', label: 'Recarregar' },
              { role: 'forceReload', label: 'Forçar recarga' },
              { role: 'toggleDevTools', label: 'Ferramentas de desenvolvedor' },
              separator
            ] as MenuItemConstructorOptions[])
          : []),
        { role: 'resetZoom', label: 'Tamanho normal' },
        { role: 'zoomIn', label: 'Ampliar' },
        { role: 'zoomOut', label: 'Reduzir' },
        separator,
        { role: 'togglefullscreen', label: 'Tela cheia' }
      ]
    },
    { label: 'Janela', submenu: [{ role: 'minimize', label: 'Minimizar' }, { role: 'close', label: 'Fechar' }] }
  ]
}

/** Address of the electron-vite dev server; ignored by packaged builds, which only load their own files. */
export function devRendererUrl(): string | null {
  return app.isPackaged ? null : process.env.ELECTRON_RENDERER_URL || null
}

export function rendererIndexPath(): string {
  return join(__dirname, '../renderer/index.html')
}

/** As a URL: unlike loadFile, it also escapes a `%` in the installation path, so the address can be read back. */
export function rendererIndexUrl(path = rendererIndexPath()): string {
  return pathToFileURL(path).href
}

/** True only for the page of the OpenBot interface. */
export function isAppUrl(url: string): boolean {
  try {
    const parsed = new URL(url)
    const dev = devRendererUrl()
    if (dev) return parsed.origin === new URL(dev).origin
    const comparable = (path: string) => (process.platform === 'win32' ? normalize(path).toLowerCase() : normalize(path))
    return comparable(fileURLToPath(parsed)) === comparable(rendererIndexPath())
  } catch {
    return false
  }
}

/** An IPC message is accepted only from the main frame of the main window showing the OpenBot interface. */
export function isTrustedIpcSender(event: IpcMainEvent | IpcMainInvokeEvent, window: BrowserWindow | null): boolean {
  if (!window || window.isDestroyed()) return false
  const frame = event.senderFrame
  return Boolean(frame) && frame === window.webContents.mainFrame && isAppUrl(frame!.url)
}
