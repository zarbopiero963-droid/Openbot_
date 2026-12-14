import { describe, expect, it } from 'vitest'
import { describeMagicCloseReason, mapMagicOrderStatus, classifyMagicOrder, magicOrderHasFill } from '../../src/magicmarkets/magicOrderStatus'

describe('mapMagicOrderStatus', () => {
  it('mantém unmatched enquanto a ordem está aberta', () => {
    expect(mapMagicOrderStatus('open')).toBe('UNMATCHED')
    expect(mapMagicOrderStatus('pending')).toBe('UNMATCHED')
  })

  it('marca timed_out e ordem fechada sem fill como não correspondida', () => {
    expect(mapMagicOrderStatus('open', 'timed_out')).toBe('LAPSED')
    expect(mapMagicOrderStatus('closed', 'timed_out')).toBe('LAPSED')
    expect(mapMagicOrderStatus('open', null, true)).toBe('LAPSED')
    expect(mapMagicOrderStatus('', null, true)).toBe('LAPSED')
  })

  it('mapeia cancelamento, void, fill e liquidação', () => {
    expect(mapMagicOrderStatus('cancelled')).toBe('CANCELLED')
    expect(mapMagicOrderStatus('open', 'user_cancelled')).toBe('CANCELLED')
    expect(mapMagicOrderStatus('full_void')).toBe('VOIDED')
    expect(mapMagicOrderStatus('done')).toBe('ACCEPTED')
    expect(mapMagicOrderStatus('reconciled')).toBe('SETTLED')
    expect(mapMagicOrderStatus('failed', 'timed_out')).toBe('LAPSED')
    expect(mapMagicOrderStatus('failed')).toBe('REJECTED')
  })

  it('descreve o motivo do encerramento', () => {
    expect(describeMagicCloseReason('timed_out')).toBe('tempo esgotado sem correspondência')
    expect(describeMagicCloseReason(null)).toBe('não correspondida')
  })

  it('trata fill parcial mesmo com timed_out ou close', () => {
    expect(
      magicOrderHasFill({
        status: 'open',
        close_reason: null,
        price: null,
        bets: [{ got_price: 1.8, got_stake: ['USDT', 5.99] }]
      })
    ).toBe(true)
    expect(
      classifyMagicOrder({
        status: 'done',
        close_reason: 'timed_out',
        closed: true,
        price: 1.8,
        stake: ['USDT', 5.99]
      })
    ).toBe('ACCEPTED')
    expect(
      classifyMagicOrder({
        status: 'open',
        close_reason: 'timed_out',
        closed: true,
        price: null
      })
    ).toBe('LAPSED')
  })
})
