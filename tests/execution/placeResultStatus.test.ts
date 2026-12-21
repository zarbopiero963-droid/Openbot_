import { describe, expect, it } from 'vitest'
import type { BetStatus, Bookmaker, PlaceBetResult } from '@bolt-types/index'
import {
  blocksDuplicateResend,
  CERTAIN_REJECTION_CODES,
  hasCertainRejectionEvidence,
  resolvePlacementStatus,
  type CertainRejectionTable
} from '../../src/execution/placeResultStatus'

const ALL_STATUSES: BetStatus[] = ['PENDING', 'UNMATCHED', 'ACCEPTED', 'REJECTED', 'CANCELLED', 'LAPSED', 'VOIDED', 'SETTLED', 'UNKNOWN']
const BOOKMAKERS: Bookmaker[] = ['betfair', 'magicmarkets', 'betdex', 'fourcasters', 'golazo', 'betional', 'ex96']

// Synthetic table: documented code DOC_REJECT for betfair only (real codes are added with sources in RC-H01…H05).
const table: CertainRejectionTable = {
  ...CERTAIN_REJECTION_CODES,
  betfair: new Set(['DOC_REJECT'])
}

describe('RC-G01 T-G01-01 — error matrix: ambiguous → UNKNOWN, documented 4xx → REJECTED', () => {
  const cases: Array<[string, PlaceBetResult, BetStatus]> = [
    ['network error', { success: false, status: 'REJECTED', error: 'fetch failed: ECONNRESET' }, 'UNKNOWN'],
    ['timeout', { success: false, status: 'REJECTED', error: 'Request timed out' }, 'UNKNOWN'],
    ['HTTP 500 even with a documented code', { success: false, status: 'REJECTED', rejectionEvidence: { kind: 'PROVIDER_REJECTED', code: 'DOC_REJECT', httpStatus: 503 } }, 'UNKNOWN'],
    ['HTTP status 0', { success: false, status: 'REJECTED', rejectionEvidence: { kind: 'PROVIDER_REJECTED', code: 'DOC_REJECT', httpStatus: 0 } }, 'UNKNOWN'],
    ['HTTP 408', { success: false, status: 'REJECTED', rejectionEvidence: { kind: 'PROVIDER_REJECTED', code: 'DOC_REJECT', httpStatus: 408 } }, 'UNKNOWN'],
    ['documented 4xx code', { success: false, status: 'REJECTED', rejectionEvidence: { kind: 'PROVIDER_REJECTED', code: 'DOC_REJECT', httpStatus: 422 } }, 'REJECTED'],
    ['unknown 4xx code', { success: false, status: 'REJECTED', rejectionEvidence: { kind: 'PROVIDER_REJECTED', code: 'SOMETHING_ELSE', httpStatus: 422 } }, 'UNKNOWN'],
    ['4xx without code', { success: false, status: 'REJECTED', error: 'HTTP 400' }, 'UNKNOWN'],
    ['local refusal never sent', { success: false, status: 'REJECTED', rejectionEvidence: { kind: 'NOT_SENT', reason: 'INVALID_STAKE' } }, 'REJECTED'],
    ['NOT_SENT with empty reason', { success: false, status: 'REJECTED', rejectionEvidence: { kind: 'NOT_SENT', reason: '  ' as never } }, 'UNKNOWN'],
    ['NOT_SENT with free-text reason (message text is never evidence)', { success: false, status: 'REJECTED', rejectionEvidence: { kind: 'NOT_SENT', reason: 'stake below minimum' as never } }, 'UNKNOWN'],
    ['NOT_SENT reason in lowercase is not a typed reason', { success: false, status: 'REJECTED', rejectionEvidence: { kind: 'NOT_SENT', reason: 'invalid_stake' as never } }, 'UNKNOWN'],
    ['NOT_SENT on a result marked PENDING stays PENDING', { success: false, status: 'PENDING', rejectionEvidence: { kind: 'NOT_SENT', reason: 'INVALID_STAKE' } }, 'PENDING'],
    ['NOT_SENT on a success result is contradictory → UNKNOWN', { success: true, status: 'REJECTED', rejectionEvidence: { kind: 'NOT_SENT', reason: 'INVALID_STAKE' } }, 'UNKNOWN']
  ]
  it.each(cases)('%s', (_name, result, expected) => {
    expect(resolvePlacementStatus(result, 'betfair', table)).toBe(expected)
  })

  it('a documented code of one provider is not trusted for another provider', () => {
    const result: PlaceBetResult = { success: false, status: 'REJECTED', rejectionEvidence: { kind: 'PROVIDER_REJECTED', code: 'DOC_REJECT', httpStatus: 422 } }
    expect(resolvePlacementStatus(result, 'betional', table)).toBe('UNKNOWN')
    expect(resolvePlacementStatus(result, null, table)).toBe('UNKNOWN')
  })

  it('the shipped table trusts only codes sourced in a provider card (RC-H03: Magic Markets 400 refusals)', () => {
    for (const bookmaker of BOOKMAKERS) {
      if (bookmaker === 'magicmarkets') continue
      expect(CERTAIN_REJECTION_CODES[bookmaker].size).toBe(0)
    }
    expect([...CERTAIN_REJECTION_CODES.magicmarkets].sort()).toEqual(['no_available_customer_credit', 'validation_error'])
    const result: PlaceBetResult = { success: false, status: 'REJECTED', rejectionEvidence: { kind: 'PROVIDER_REJECTED', code: 'INSUFFICIENT_FUNDS', httpStatus: 400 } }
    for (const bookmaker of BOOKMAKERS) expect(resolvePlacementStatus(result, bookmaker)).toBe('UNKNOWN')
    const magic: PlaceBetResult = { success: false, status: 'REJECTED', rejectionEvidence: { kind: 'PROVIDER_REJECTED', code: 'validation_error', httpStatus: 400 } }
    expect(resolvePlacementStatus(magic, 'magicmarkets')).toBe('REJECTED')
    expect(resolvePlacementStatus({ ...magic, rejectionEvidence: { ...magic.rejectionEvidence!, httpStatus: 503 } as never }, 'magicmarkets')).toBe('UNKNOWN')
    for (const bookmaker of BOOKMAKERS) if (bookmaker !== 'magicmarkets') expect(resolvePlacementStatus(magic, bookmaker)).toBe('UNKNOWN')
  })
})

describe('RC-G01 T-G01-02 — REJECTED without evidence is impossible', () => {
  it('no combination of success flag, status, bookmaker and message yields REJECTED without evidence', () => {
    for (const success of [true, false]) {
      for (const status of ALL_STATUSES) {
        for (const bookmaker of [...BOOKMAKERS, null]) {
          for (const error of [undefined, 'rejected', 'HTTP 400 Bad Request', 'insufficient funds']) {
            expect(resolvePlacementStatus({ success, status, error }, bookmaker, table)).not.toBe('REJECTED')
          }
        }
      }
    }
  })

  it('PENDING and UNKNOWN are never promoted', () => {
    for (const success of [true, false]) {
      expect(resolvePlacementStatus({ success, status: 'PENDING' }, 'betfair')).toBe('PENDING')
      expect(resolvePlacementStatus({ success, status: 'UNKNOWN' }, 'betfair')).toBe('UNKNOWN')
    }
  })

  it('contradictory results become UNKNOWN', () => {
    expect(resolvePlacementStatus({ success: true, status: 'REJECTED' }, 'betfair')).toBe('UNKNOWN')
    expect(resolvePlacementStatus({ success: true, status: 'SETTLED' }, 'betfair')).toBe('UNKNOWN')
    for (const status of ['ACCEPTED', 'UNMATCHED', 'LAPSED', 'CANCELLED', 'VOIDED', 'SETTLED'] as const) {
      expect(resolvePlacementStatus({ success: false, status }, 'betfair')).toBe('UNKNOWN')
    }
  })

  it('successful placements keep their lifecycle status', () => {
    expect(resolvePlacementStatus({ success: true, status: 'ACCEPTED' }, 'betfair')).toBe('ACCEPTED')
    expect(resolvePlacementStatus({ success: true, status: 'UNMATCHED' }, 'betfair')).toBe('UNMATCHED')
    expect(resolvePlacementStatus({ success: true, status: 'LAPSED' }, 'betfair')).toBe('LAPSED')
  })

  it('evidence helper rejects malformed evidence', () => {
    expect(hasCertainRejectionEvidence({ success: false, status: 'REJECTED' }, 'betfair', table)).toBe(false)
    expect(hasCertainRejectionEvidence({ success: false, status: 'REJECTED', rejectionEvidence: { kind: 'PROVIDER_REJECTED', code: '' } }, 'betfair', table)).toBe(false)
    expect(hasCertainRejectionEvidence({ success: false, status: 'REJECTED', rejectionEvidence: { kind: 'OTHER' } as never }, 'betfair', table)).toBe(false)
  })
})

describe('blocksDuplicateResend', () => {
  it.each(['ACCEPTED', 'PENDING', 'UNKNOWN', 'UNMATCHED', 'SETTLED', 'LAPSED', 'CANCELLED', 'VOIDED'] as const)('%s blocks', (status) => {
    expect(blocksDuplicateResend(status, false)).toBe(true)
  })
  it('REJECTED blocks only with an external id', () => {
    expect(blocksDuplicateResend('REJECTED', false)).toBe(false)
    expect(blocksDuplicateResend('REJECTED', true)).toBe(true)
  })
})
