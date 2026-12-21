import { describe, expect, it, vi } from 'vitest'
import type { Bookmaker } from '@bolt-types/index'
import {
  REAL_RECONCILIATION_BOOKMAKERS,
  selectRealReconciliationLookup,
  type RealReconciliationCandidate
} from '../../src/api/realOrderReconciliationTarget'

// RC-R01 (#88): which provider the 15 s REAL read-only reconciliation loop of AppOrchestrator uses.
// Evidence level 1 (pure function). BetDEX keeps its behaviour; Magic Markets is added; every other
// bookmaker stays out of the loop (its uncertain rows remain UNKNOWN until its own card).

function candidate(bookmaker: Bookmaker, connected = true, mode: 'REAL' | 'SIMULATION' = 'REAL'): RealReconciliationCandidate {
  return {
    bookmaker,
    accountKey: `${bookmaker}-account`,
    referenceLookupMode: mode,
    isConnected: () => connected,
    findOrdersByClientReference: vi.fn(async () => null)
  }
}

describe('RC-R01 — selectRealReconciliationLookup', () => {
  it('enabled bookmakers are exactly BetDEX and Magic Markets', () => {
    expect([...REAL_RECONCILIATION_BOOKMAKERS]).toEqual(['betdex', 'magicmarkets'])
  })

  it('REAL mode + active bookmaker + connected provider → that provider', () => {
    const betdex = candidate('betdex')
    const magic = candidate('magicmarkets')
    expect(selectRealReconciliationLookup('betdex', 'REAL', { betdex, magicmarkets: magic })).toBe(betdex)
    expect(selectRealReconciliationLookup('magicmarkets', 'REAL', { betdex, magicmarkets: magic })).toBe(magic)
  })

  it('fails closed: SIMULATION, no bookmaker, disconnected, other bookmaker, wrong declared bookmaker or SIM lookup → null', () => {
    const magic = candidate('magicmarkets')
    expect(selectRealReconciliationLookup('magicmarkets', 'SIMULATION', { magicmarkets: magic })).toBeNull()
    expect(selectRealReconciliationLookup(null, 'REAL', { magicmarkets: magic })).toBeNull()
    expect(selectRealReconciliationLookup('magicmarkets', 'REAL', { magicmarkets: candidate('magicmarkets', false) })).toBeNull()
    expect(selectRealReconciliationLookup('magicmarkets', 'REAL', {})).toBeNull()
    expect(selectRealReconciliationLookup('magicmarkets', 'REAL', { magicmarkets: candidate('betdex') })).toBeNull()
    expect(selectRealReconciliationLookup('magicmarkets', 'REAL', { magicmarkets: candidate('magicmarkets', true, 'SIMULATION') })).toBeNull()
    for (const other of ['betfair', 'betional', 'ex96', 'fourcasters', 'golazo'] as Bookmaker[]) {
      expect(selectRealReconciliationLookup(other, 'REAL', { [other]: candidate(other) })).toBeNull()
    }
  })

  it('never calls the lookup itself (selection only)', () => {
    const magic = candidate('magicmarkets')
    selectRealReconciliationLookup('magicmarkets', 'REAL', { magicmarkets: magic })
    expect(magic.findOrdersByClientReference).not.toHaveBeenCalled()
  })
})
