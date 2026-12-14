import type { WebContents } from 'electron'
import { INSTALL_BROWSER_PASSWORD_SAVE_SCRIPT } from './betfairDomAutomation'

export async function installBrowserPasswordSave(webContents: WebContents): Promise<void> {
  try {
    await webContents.executeJavaScript(INSTALL_BROWSER_PASSWORD_SAVE_SCRIPT, true)
  } catch {
    // página em transição
  }
}
