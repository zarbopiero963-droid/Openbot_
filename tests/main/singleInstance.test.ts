import { describe, expect, it, vi } from 'vitest'
import { acquireSingleInstanceGuard } from '../../src/main/singleInstance'

describe('acquireSingleInstanceGuard', () => {
  it('quits a second process before it can initialize application storage', () => {
    const requestLock = vi.fn(() => false)
    const quit = vi.fn()
    const subscribe = vi.fn()
    const getWindows = vi.fn(() => [])

    const ownsLock = acquireSingleInstanceGuard(requestLock, quit, subscribe, getWindows)

    expect(ownsLock).toBe(false)
    expect(requestLock).toHaveBeenCalledOnce()
    expect(quit).toHaveBeenCalledOnce()
    expect(subscribe).not.toHaveBeenCalled()
    expect(getWindows).not.toHaveBeenCalled()
  })

  it('restores and focuses the existing window when another instance is launched', () => {
    let secondInstance: (() => void) | undefined
    const window = {
      isMinimized: vi.fn(() => true),
      restore: vi.fn(),
      show: vi.fn(),
      focus: vi.fn()
    }
    const subscribe = vi.fn((listener: () => void) => { secondInstance = listener })

    const ownsLock = acquireSingleInstanceGuard(
      () => true,
      vi.fn(),
      subscribe,
      () => [window]
    )

    expect(ownsLock).toBe(true)
    expect(subscribe).toHaveBeenCalledOnce()
    secondInstance?.()
    expect(window.restore).toHaveBeenCalledOnce()
    expect(window.show).toHaveBeenCalledOnce()
    expect(window.focus).toHaveBeenCalledOnce()
  })

  it('does not attempt to focus a window before one exists', () => {
    let secondInstance: (() => void) | undefined
    const subscribe = (listener: () => void) => { secondInstance = listener }
    const ownsLock = acquireSingleInstanceGuard(() => true, vi.fn(), subscribe, () => [])

    expect(ownsLock).toBe(true)
    expect(() => secondInstance?.()).not.toThrow()
  })
})
