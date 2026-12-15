import type { BrowserWindow } from 'electron'

type SingleInstanceWindow = Pick<BrowserWindow, 'isMinimized' | 'restore' | 'show' | 'focus'>

/**
 * Prevents multiple Electron main processes from opening the same userData
 * database. All normal app writes therefore remain in one process; the
 * order-level file lock still protects the SIM execution/reconciliation paths
 * against independent workers and test processes.
 */
export function acquireSingleInstanceGuard(
  requestLock: () => boolean,
  quit: () => void,
  subscribeToSecondInstance: (listener: () => void) => void,
  getWindows: () => SingleInstanceWindow[]
): boolean {
  if (!requestLock()) {
    quit()
    return false
  }

  subscribeToSecondInstance(() => {
    const window = getWindows()[0]
    if (!window) return
    if (window.isMinimized()) window.restore()
    window.show()
    window.focus()
  })
  return true
}
