import { describe, expect, it } from 'vitest'
import {
  buildFourcastersLeg,
  buildFourcastersMarketId,
  buildFourcastersSelectionId,
  gameRoleFor,
  isHomeAwaySwapped,
  levelOddsForRisk,
  orderFieldsFor,
  parseFourcastersMarketId,
  parseFourcastersSelectionId,
  pickGameForRole,
  resolveFourcastersTarget
} from '../../src/fourcasters/fourcastersMarkets'
import type { FcGame, FcSingleOrderbook } from '../../src/fourcasters/types'

const HOME = '63efb0f86e531260127cac42'
const AWAY = '67217695115c80be8999d48e'
const ROOT = '6acbc7bab29da91e8f7fe3f8'
const teams = { homeTeam: 'Real Sociedad', awayTeam: 'Levante', homeScore: 0, awayScore: 0 }

const participants = [
  { id: AWAY, longName: 'Levante UD', homeAway: 'away' as const },
  { id: HOME, longName: 'Real Sociedad San Sebastian', homeAway: 'home' as const }
]

const root: FcGame = {
  id: ROOT,
  league: 'LA-LIGA',
  participants,
  homeMoneylines1x2: {
    homeYes: [
      { odds: -184, sumUntaken: 400 },
      { odds: -179, sumUntaken: 500 }
    ],
    homeNo: [{ odds: 172, sumUntaken: 440 }]
  },
  awayMoneylines1x2: { awayYes: [{ odds: 450, sumUntaken: 100 }] },
  draw1x2: { drawYes: [{ odds: 300, sumUntaken: 50 }], drawNo: [{ odds: -390, sumUntaken: 80 }] },
  over: { '2.5': [{ odds: 110, sumUntaken: 200 }] },
  under: { '2.5': [{ odds: -130, sumUntaken: 150 }] },
  homeSpreads: { '-1.5': [{ odds: 145, sumUntaken: 300 }] },
  awaySpreads: { '1.5': [{ odds: -170, sumUntaken: 250 }] }
}

const firstHalf: FcGame = { id: '6adc426ab775ff92b35faf58', league: '1H-LA-LIGA', periodName: '1H', participants }
const live: FcGame = { id: '6ade2e88ebfc7629915a5c3b', league: 'LA-LIGA-LIVE', periodName: 'Full Time', participants }
const btts: FcGame = {
  id: '6adc426ab775ff92b35faf59',
  cheapDataUID: `YN-${ROOT}-BOTH_TEAMS_TO_SCORE`,
  isYesNo: true,
  participants: [
    { id: 'aaaaaaaaaaaaaaaaaaaaaaaa', longName: 'Yes', homeAway: 'home' },
    { id: 'bbbbbbbbbbbbbbbbbbbbbbbb', longName: 'No', homeAway: 'away' }
  ],
  homeMoneylines: [{ odds: -120, sumUntaken: 90 }],
  awayMoneylines: [{ odds: 105, sumUntaken: 60 }]
}
const ttHome: FcGame = { id: '6adc426ab775ff92b35faf5a', cheapDataUID: 'Bookmaker-TT-HOME-x', participants }
const ttAway: FcGame = { id: '6adc426ab775ff92b35faf5b', cheapDataUID: 'Bookmaker-TT-AWAY-x', participants }

const book: FcSingleOrderbook = {
  game: root,
  childGames: [firstHalf, live],
  propGames: [ttHome, ttAway, btts]
}

function target(market: string, selection: string) {
  const resolved = resolveFourcastersTarget(market, selection, teams)
  if (!resolved) throw new Error(`sem alvo para ${market} / ${selection}`)
  return resolved
}

describe('orderFieldsFor', () => {
  it('1x2: a favor = yes, contra = no no mesmo resultado', () => {
    const t = target('MATCH_ODDS', '{TEAM_A}')
    expect(orderFieldsFor(t, 'BACK', root)).toEqual({ gameID: ROOT, type: 'moneyline1x2', side: 'yes', market: HOME })
    expect(orderFieldsFor(t, 'LAY', root)).toEqual({ gameID: ROOT, type: 'moneyline1x2', side: 'no', market: HOME })
    expect(orderFieldsFor(target('MATCH_ODDS', 'Empate'), 'LAY', root)?.market).toBe('draw')
  })

  it('times invertidos trocam o participante', () => {
    expect(orderFieldsFor(target('MATCH_ODDS', '{TEAM_A}'), 'BACK', root, true)?.market).toBe(AWAY)
  })

  it('gols: contra Mais vira a favor de Menos', () => {
    const t = target('OVER_UNDER_2.5_GOALS', 'Mais de 2,5 gols')
    expect(orderFieldsFor(t, 'BACK', root)).toMatchObject({ type: 'total', side: 'over', number: 2.5 })
    expect(orderFieldsFor(t, 'LAY', root)).toMatchObject({ type: 'total', side: 'under', number: 2.5 })
  })

  it('handicap: contra Casa −1,5 vira a favor do Visitante +1,5', () => {
    const t = target('ASIAN_HANDICAP', '{TEAM_A} -1.5')
    expect(orderFieldsFor(t, 'BACK', root)).toMatchObject({ type: 'spread', side: HOME, number: -1.5 })
    expect(orderFieldsFor(t, 'LAY', root)).toMatchObject({ type: 'spread', side: AWAY, number: 1.5 })
  })

  it('ambos marcam: contra Sim vira a favor de Não', () => {
    const t = target('BOTH_TEAMS_TO_SCORE', 'Sim')
    expect(orderFieldsFor(t, 'BACK', btts)?.side).toBe('aaaaaaaaaaaaaaaaaaaaaaaa')
    expect(orderFieldsFor(t, 'LAY', btts)?.side).toBe('bbbbbbbbbbbbbbbbbbbbbbbb')
  })
})

describe('buildFourcastersLeg', () => {
  it('ordena as ofertas da melhor odd para a pior', () => {
    const leg = buildFourcastersLeg(target('MATCH_ODDS', '{TEAM_A}'), 'BACK', root)
    expect(leg?.levels).toEqual([
      { odds: -179, risk: 500 },
      { odds: -184, risk: 400 }
    ])
    expect(levelOddsForRisk(leg!.levels, 700)).toBe(-184)
    expect(levelOddsForRisk(leg!.levels, 1000)).toBeUndefined()
  })

  it('LAY no 1x2 lê o lado No do livro', () => {
    const leg = buildFourcastersLeg(target('MATCH_ODDS', '{TEAM_A}'), 'LAY', root)
    expect(leg?.levels).toEqual([{ odds: 172, risk: 440 }])
  })

  it('LAY em handicap lê o livro do outro time', () => {
    const leg = buildFourcastersLeg(target('ASIAN_HANDICAP', '{TEAM_A} -1.5'), 'LAY', root)
    expect(leg?.levels).toEqual([{ odds: -170, risk: 250 }])
  })

  it('linha sem ofertas devolve lista vazia', () => {
    const leg = buildFourcastersLeg(target('OVER_UNDER_3.5_GOALS', 'Mais de 3,5 gols'), 'BACK', root)
    expect(leg?.levels).toEqual([])
  })
})

describe('jogo certo para cada mercado', () => {
  it('principal antes do jogo, filho -LIVE depois do apito', () => {
    expect(pickGameForRole(book, 'main')).toEqual({ game: root, live: false })
    const started = { ...book, game: { ...root, isMarketOpen: false } }
    expect(pickGameForRole(started, 'main')).toEqual({ game: live, live: true })
  })

  it('1º tempo, ambos marcam e total do time', () => {
    expect(pickGameForRole(book, gameRoleFor(target('ASIAN_HANDICAP_1ST_HALF', '{TEAM_A} -0.5'))).game).toBe(firstHalf)
    expect(pickGameForRole(book, gameRoleFor(target('BOTH_TEAMS_TO_SCORE', 'Sim'))).game).toBe(btts)
    const awayTotal = target('OVER_UNDER_{TEAM_B}_0.5_GOALS', 'Mais de 0,5 gols')
    expect(pickGameForRole(book, gameRoleFor(awayTotal)).game).toBe(ttAway)
    expect(pickGameForRole(book, gameRoleFor(awayTotal, true)).game).toBe(ttHome)
  })

  it('detecta times invertidos pelo nome', () => {
    expect(isHomeAwaySwapped(root, teams)).toBe(false)
    expect(isHomeAwaySwapped(root, { ...teams, homeTeam: 'Levante', awayTeam: 'Real Sociedad' })).toBe(true)
  })
})

describe('ids de mercado e seleção', () => {
  it('mercado é o mesmo para a favor/contra e antes/depois do apito', () => {
    const t = target('OVER_UNDER_2.5_GOALS', 'Mais de 2,5 gols')
    const id = buildFourcastersMarketId(ROOT, t)
    expect(id).toBe(`4c|${ROOT}|total:FT:2.5`)
    expect(parseFourcastersMarketId(id)).toEqual({ rootGameID: ROOT, scope: 'total:FT:2.5' })
    expect(parseFourcastersMarketId('1.234')).toBeUndefined()
  })

  it('seleção guarda os campos da ordem', () => {
    const fields = orderFieldsFor(target('ASIAN_HANDICAP', '{TEAM_A} -1.5'), 'LAY', root)!
    const id = buildFourcastersSelectionId(fields)
    expect(parseFourcastersSelectionId(id)).toEqual({ ...fields, market: undefined })
    const draw = orderFieldsFor(target('MATCH_ODDS', 'Empate'), 'BACK', root)!
    expect(parseFourcastersSelectionId(buildFourcastersSelectionId(draw))).toEqual({ ...draw, number: undefined })
    expect(parseFourcastersSelectionId('xyz|total|over||2.5')).toBeUndefined()
  })
})
