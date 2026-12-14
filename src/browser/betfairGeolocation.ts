import type { Session, WebContents } from 'electron'
import { logger } from '@logging/index'

const SAO_PAULO_GEO = {
  latitude: -23.5505,
  longitude: -46.6333,
  accuracy: 100
}

export function setupBetfairSessionPermissions(session: Session): void {
  session.setPermissionRequestHandler((webContents, permission, callback, details) => {
    const origin = details.requestingUrl ?? webContents.getURL()
    if (permission === 'geolocation' && origin.includes('betfair')) {
      callback(true)
      return
    }
    callback(false)
  })

  session.setPermissionCheckHandler((_webContents, permission, requestingOrigin) => {
    if (permission === 'geolocation' && requestingOrigin.includes('betfair')) {
      return true
    }
    return false
  })
}

export async function applyGeolocationOverride(webContents: WebContents): Promise<void> {
  try {
    if (!webContents.debugger.isAttached()) {
      webContents.debugger.attach('1.3')
    }
    await webContents.debugger.sendCommand('Emulation.setGeolocationOverride', SAO_PAULO_GEO)
  } catch (err) {
    logger.debug(
      `Geolocalização CDP não aplicada: ${err instanceof Error ? err.message : String(err)}`,
      'BetfairGeolocation'
    )
  }
}

export async function handleGeolocationRequiredPage(
  webContents: WebContents,
  exchangeUrl: string,
  maxAttempts = 5
): Promise<boolean> {
  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    const url = webContents.getURL().toLowerCase()
    if (!url.includes('geolocation-required')) return true

    logger.info(
      `Betfair pede geolocalização — tentativa ${attempt}/${maxAttempts}`,
      'BetfairGeolocation'
    )

    await delay(5000)
    try {
      await webContents.loadURL(exchangeUrl)
      await delay(3000)
    } catch {
      // segue
    }
  }

  return !webContents.getURL().toLowerCase().includes('geolocation-required')
}

function delay(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms))
}
