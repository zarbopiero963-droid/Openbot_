import { describe, expect, it } from 'vitest'
import {
  DEFAULT_TELEGRAM_MESSAGE_TEMPLATE,
  buildTelegramTemplateVars,
  renderTelegramTemplate
} from '../../src/telegram/telegramTemplate'
import type { BetRecord } from '../../src/types/index'

const bet: BetRecord = {
  id: 'bet-1',
  strategyId: 'st-1',
  strategyName: 'Over 2.5',
  eventId: 'ev-1',
  eventName: 'Time A x Time B',
  marketId: 'mkt-1',
  marketName: 'Mais/Menos de 2,5 Gols',
  selectionId: 'sel-1',
  selectionName: 'Mais de 2,5 gols',
  side: 'BACK',
  odds: 1.94,
  stake: 10,
  status: 'ACCEPTED',
  mode: 'SIMULATION',
  placedAt: '2026-11-01T20:00:00.000Z'
}

describe('telegramTemplate', () => {
  it('monta as variáveis da mensagem', () => {
    const vars = buildTelegramTemplateVars(bet, 'fourcasters')
    expect(vars.modo).toBe('SIMULAÇÃO')
    expect(vars.casa).toBe('4casters')
    expect(vars.lado).toBe('a favor')
    expect(vars.moeda).toBe('USD')
    expect(vars.odd).toBe('1.94')
    expect(vars.stake).toBe('10')
    expect(vars.betId).toBe('bet-1')
  })

  it('usa contra e REAL quando aplicável', () => {
    const vars = buildTelegramTemplateVars({ ...bet, side: 'LAY', mode: 'REAL' }, 'betfair')
    expect(vars.lado).toBe('contra')
    expect(vars.modo).toBe('REAL')
    expect(vars.moeda).toBe('R$')
  })

  it('substitui placeholders e deixa desconhecidos vazios', () => {
    const text = renderTelegramTemplate(
      '[{{modo}}] {{casa}} · {{evento}} · {{inexistente}}',
      buildTelegramTemplateVars(bet, 'golazo')
    )
    expect(text).toBe('[SIMULAÇÃO] Golazo · Time A x Time B · ')
  })

  it('o modelo padrão inclui os campos principais', () => {
    const text = renderTelegramTemplate(
      DEFAULT_TELEGRAM_MESSAGE_TEMPLATE,
      buildTelegramTemplateVars(bet, 'magicmarkets')
    )
    expect(text).toContain('[SIMULAÇÃO] Magic Markets')
    expect(text).toContain('Time A x Time B')
    expect(text).toContain('Mais de 2,5 gols (a favor)')
    expect(text).toContain('Odd 1.94 · Stake 10 USDT')
    expect(text).toContain('Estratégia: Over 2.5')
    expect(text).toContain('Status: ACCEPTED')
  })
})
