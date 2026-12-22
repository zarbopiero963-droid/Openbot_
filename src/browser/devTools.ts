import { app } from 'electron'

/**
 * RC-B05 (owner decision of 20/12/2026, I-12): DevTools and reload do not exist in packaged builds.
 * They are available in development and, on a packaged build, only for an authorized diagnosis:
 * start OpenBot with the environment variable OPENBOT_DEVTOOLS=1.
 */
export function areDevToolsAllowed(): boolean {
  return !app.isPackaged || process.env.OPENBOT_DEVTOOLS === '1'
}
