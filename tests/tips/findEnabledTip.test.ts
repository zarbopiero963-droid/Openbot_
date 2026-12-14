import { describe, expect, it } from 'vitest'
import type { Tip } from '../../src/types/index'
import {
  findEnabledTipForGame,
  listTipProviders,
  parseTipProviders,
  toggleTipProviderList
} from '../../src/tips/findEnabledTip'

function tip(partial: Partial<Tip> & Pick<Tip, 'id' | 'provider' | 'eventId'>): Tip {
  return {
    sourceId: 'src',
    sourceLabel: 'csv',
    marketType: 'OVER_UNDER_35',
    selectionName: 'Under 3.5',
    price: 1.9,
    fetchedAt: '2026-09-01T12:00:00.000Z',
    enabled: true,
    ...partial
  }
}

describe('findEnabledTipForGame', () => {
  const tips = [
    tip({ id: 'a', provider: 'vb_under35', eventId: '100' }),
    tip({ id: 'b', provider: 'vb_under35', eventId: '200', enabled: false }),
    tip({ id: 'c', provider: 'outro', eventId: '100' })
  ]

  it('acha dica ativa do provider no evento', () => {
    expect(findEnabledTipForGame(tips, '100', 'VB_UNDER35')?.id).toBe('a')
  })

  it('ignora dica inativa', () => {
    expect(findEnabledTipForGame(tips, '200', 'vb_under35')).toBeUndefined()
  })

  it('não usa outro provider', () => {
    expect(findEnabledTipForGame(tips, '100', 'outro')?.id).toBe('c')
    expect(findEnabledTipForGame(tips, '100', 'ausente')).toBeUndefined()
  })

  it('aceita vários providers separados por vírgula', () => {
    expect(findEnabledTipForGame(tips, '100', 'ausente, vb_under35')?.id).toBe('a')
    expect(findEnabledTipForGame(tips, '100', 'outro, vb_under35')?.id).toBe('a')
  })
})

describe('parseTipProviders', () => {
  it('separa, limpa e remove duplicados', () => {
    expect(parseTipProviders(' vb_under35, outro, VB_UNDER35 , ')).toEqual([
      'vb_under35',
      'outro'
    ])
  })
})

describe('toggleTipProviderList', () => {
  it('adiciona e remove do campo separado por vírgula', () => {
    expect(toggleTipProviderList('', 'vb_under35')).toBe('vb_under35')
    expect(toggleTipProviderList('vb_under35', 'outro')).toBe('vb_under35, outro')
    expect(toggleTipProviderList('vb_under35, outro', 'vb_under35')).toBe('outro')
  })
})

describe('listTipProviders', () => {
  it('lista providers únicos', () => {
    expect(
      listTipProviders([
        tip({ id: '1', provider: 'vb_under35', eventId: '1' }),
        tip({ id: '2', provider: 'vb_under35', eventId: '2' }),
        tip({ id: '3', provider: 'outro', eventId: '3' })
      ])
    ).toEqual(['outro', 'vb_under35'])
  })
})
