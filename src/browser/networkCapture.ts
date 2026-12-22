import type { Page } from 'puppeteer-core'

const EVENTS = [
  'Network.requestWillBeSent',
  'Network.requestWillBeSentExtraInfo',
  'Network.responseReceived',
  'Network.responseReceivedExtraInfo',
  'Network.loadingFinished',
  'Network.loadingFailed',
  'Network.webSocketCreated',
  'Network.webSocketHandshakeResponseReceived',
  'Network.webSocketFrameSent',
  'Network.webSocketFrameReceived',
  'Network.webSocketFrameError',
  'Network.webSocketClosed'
] as const

export type CaptureEvent = (typeof EVENTS)[number]

export interface NetworkCapture {
  body(requestId: string): Promise<{ body?: string; base64Encoded?: boolean }>
  stop(): Promise<void>
}

/**
 * RC-G03: listens to the network of a page the user has open, through a session of its own. It only listens: it does not
 * intercept, change, repeat or send anything. `onClosed`: the page or the browser is gone.
 */
export async function captureNetwork(
  page: Page,
  onEvent: (event: CaptureEvent, params: Record<string, unknown>) => void,
  onClosed: () => void
): Promise<NetworkCapture> {
  const client = await page.createCDPSession()
  for (const event of EVENTS) client.on(event, (params) => onEvent(event, params as unknown as Record<string, unknown>))
  const browser = page.browser()
  page.once('close', onClosed)
  browser.once('disconnected', onClosed)
  const stop = async (): Promise<void> => {
    page.off('close', onClosed)
    browser.off('disconnected', onClosed)
    client.removeAllListeners()
    // The page may be gone already. The network of the other sessions of the page is not touched.
    await client.detach().catch(() => undefined)
  }
  try {
    await client.send('Network.enable', { maxResourceBufferSize: 10_485_760, maxTotalBufferSize: 52_428_800 })
  } catch (error) {
    await stop()
    throw error
  }
  return { body: (requestId) => client.send('Network.getResponseBody', { requestId }), stop }
}
