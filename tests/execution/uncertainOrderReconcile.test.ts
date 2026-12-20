import { describe, expect, it, vi } from 'vitest'
import { isTransportUncertainty, pollReconcileLookup } from '../../src/execution/uncertainOrderReconcile'

const noSleep = async () => {}

describe('RC-G01 pollReconcileLookup (read-only)', () => {
  it('returns the order as soon as it is found', async () => {
    const lookup = vi.fn().mockResolvedValueOnce(null).mockResolvedValueOnce({ id: 'x' })
    await expect(pollReconcileLookup(lookup, { sleep: noSleep })).resolves.toEqual({ outcome: 'found', value: { id: 'x' }, attempts: 2 })
    expect(lookup).toHaveBeenCalledTimes(2)
  })
  it('empty results are inconclusive "not-found", never proof of absence', async () => {
    const lookup = vi.fn().mockResolvedValue(null)
    await expect(pollReconcileLookup(lookup, { attempts: 3, sleep: noSleep })).resolves.toEqual({ outcome: 'not-found', attempts: 3 })
  })
  it('any failed or throwing lookup yields lookup-failed', async () => {
    const lookup = vi.fn().mockResolvedValueOnce(null).mockRejectedValueOnce(new Error('boom')).mockResolvedValueOnce(undefined)
    await expect(pollReconcileLookup(lookup, { attempts: 3, sleep: noSleep })).resolves.toEqual({ outcome: 'lookup-failed', attempts: 3 })
  })
  it('waits between attempts only', async () => {
    const sleep = vi.fn(noSleep)
    await pollReconcileLookup(vi.fn().mockResolvedValue(null), { attempts: 4, delayMs: 10, sleep })
    expect(sleep).toHaveBeenCalledTimes(3)
    expect(sleep).toHaveBeenCalledWith(10)
  })
  it.each([0, 11, 1.5, Number.NaN])('rejects attempts=%s', async (attempts) => {
    await expect(pollReconcileLookup(vi.fn(), { attempts, sleep: noSleep })).rejects.toThrow(RangeError)
  })
  it.each([-1, 60_001, Number.POSITIVE_INFINITY])('rejects delayMs=%s', async (delayMs) => {
    await expect(pollReconcileLookup(vi.fn(), { delayMs, sleep: noSleep })).rejects.toThrow(RangeError)
  })
})

describe('RC-G01 isTransportUncertainty', () => {
  it.each([0, 408, 500, 502, 503, 504])('status %s is uncertain', (status) => {
    expect(isTransportUncertainty(status)).toBe(true)
  })
  it.each([200, 400, 401, 403, 404, 409, 422, 429])('status %s alone is not a transport uncertainty', (status) => {
    expect(isTransportUncertainty(status)).toBe(false)
  })
  it.each(['Request timed out', 'fetch failed', 'ECONNRESET', 'getaddrinfo ENOTFOUND x', 'socket hang up', 'The operation was aborted', 'EAI_AGAIN'])('message "%s" is uncertain', (message) => {
    expect(isTransportUncertainty(undefined, message)).toBe(true)
  })
  it('plain rejection messages are not transport errors', () => {
    expect(isTransportUncertainty(undefined, 'insufficient funds')).toBe(false)
    expect(isTransportUncertainty(null, null)).toBe(false)
  })
})
