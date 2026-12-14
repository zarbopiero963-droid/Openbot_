import { beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('electron', () => ({
  app: { getPath: () => '/tmp/openbot-test-user-data' },
  session: { fromPartition: () => ({}) }
}))

describe('findChromeExecutable on Linux', () => {
  beforeEach(() => {
    delete process.env.CHROME_PATH
    delete process.env.CHROMIUM_PATH
    delete process.env.PUPPETEER_EXECUTABLE_PATH
  })

  it('finds the system Chromium binary on the Agent37 Debian host', async () => {
    const { findChromeExecutable } = await import('../../src/browser/externalChrome')
    expect(findChromeExecutable()).toBe('/usr/bin/chromium')
  })

  it('honors an explicit CHROME_PATH override', async () => {
    process.env.CHROME_PATH = '/usr/bin/chromium'
    const { findChromeExecutable } = await import('../../src/browser/externalChrome')
    expect(findChromeExecutable()).toBe('/usr/bin/chromium')
  })
})
