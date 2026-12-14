import { beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('electron', () => ({
  app: { getPath: () => '/tmp/openbot-test-user-data' },
  session: { fromPartition: () => ({}) }
}))

beforeEach(() => {
  delete process.env.CHROME_PATH
  delete process.env.CHROMIUM_PATH
  delete process.env.PUPPETEER_EXECUTABLE_PATH
  vi.resetModules()
})

describe.skipIf(process.platform !== 'linux')('findChromeExecutable on Linux', () => {
  it('finds an installed Chrome/Chromium executable on Linux', async () => {
    const { findChromeExecutable } = await import('../../src/browser/externalChrome')
    const executable = findChromeExecutable()
    expect(executable).not.toBeNull()
    const executableName = executable?.split(/[\\\\/]/).pop()
    expect(['google-chrome', 'google-chrome-stable', 'chromium', 'chromium-browser']).toContain(executableName)
  })
})

describe('findChromeExecutable environment override', () => {
  it('honors an explicit CHROME_PATH override', async () => {
    process.env.CHROME_PATH = '/usr/bin/chromium'
    const { findChromeExecutable } = await import('../../src/browser/externalChrome')
    expect(findChromeExecutable()).toBe('/usr/bin/chromium')
  })
})
