export type ExchangeFramePresence = 'live' | 'navigating' | 'missing'

const LOGIN_STATUS_PATH = '/customer/api/account/login/status'

export function authStatusDecision(input: {
  status: number
  frameBefore: ExchangeFramePresence
  frameNow: ExchangeFramePresence
  stillOpening: boolean
}): 'expired' | 'opening' | 'continue' {
  if (input.status !== 401 && input.status !== 403) return 'continue'
  if (input.frameBefore !== 'live' || input.frameNow !== 'live' || input.stillOpening) return 'opening'
  return 'expired'
}

export function loginGatewayKeepsSession(path: string, status: number): boolean {
  if (path !== LOGIN_STATUS_PATH) return false
  return status === 502 || status === 503 || status === 504
}

export function isLoginStatusShell(text: string): boolean {
  if (text.trimStart().startsWith('<')) return true
  try {
    const data = JSON.parse(text) as { desktopSettings?: unknown; message?: unknown }
    if (!data || typeof data !== 'object' || !data.desktopSettings) return false
    return typeof data.message === 'string' && data.message.trim().startsWith('<')
  } catch {
    return false
  }
}
