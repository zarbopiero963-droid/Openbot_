import { resolve } from 'path'
import { pathToFileURL } from 'url'

/** RC-B05: the main window as the IPC sender check sees it, and an event sent by its main frame. */
export function trustedIpc(url = pathToFileURL(resolve('src/renderer/index.html')).href) {
  const mainFrame = { url }
  const webContents = { mainFrame }
  const window = { isDestroyed: () => false, webContents }
  return { window, event: { sender: webContents, senderFrame: mainFrame } }
}
