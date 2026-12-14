export interface TeamContext {
  homeTeam: string
  awayTeam: string
}

/** Contexto completo para resolver mercado (times + placar para VARs dinâmicos). */
export interface MarketResolveContext extends TeamContext {
  homeScore?: number
  awayScore?: number
}

export function normalizeTeamName(name: string): string {
  return name
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim()
}

export function expandTeamTokens(text: string, teams?: TeamContext): string {
  if (!teams) return text
  return text
    .replace(/\{TEAM_A\}/gi, teams.homeTeam)
    .replace(/\{TEAM_B\}/gi, teams.awayTeam)
}

export function namesMatch(left: string, right: string): boolean {
  return normalizeTeamName(left) === normalizeTeamName(right)
}

export function teamNamesMatch(runnerName: string, teamName: string): boolean {
  if (namesMatch(runnerName, teamName)) return true

  const normalizedRunner = normalizeTeamName(runnerName)
  const normalizedTeam = normalizeTeamName(teamName)
  if (normalizedRunner.includes(normalizedTeam) || normalizedTeam.includes(normalizedRunner)) {
    return true
  }

  const stripClubTokens = (value: string): string =>
    value
      .replace(/\b(fc|sc|cd|cf|afc|club|deportivo|atletico|atlético)\b/gi, '')
      .replace(/\s+/g, ' ')
      .trim()

  const strippedRunner = stripClubTokens(normalizedRunner)
  const strippedTeam = stripClubTokens(normalizedTeam)
  if (
    strippedRunner &&
    strippedTeam &&
    (strippedRunner.includes(strippedTeam) || strippedTeam.includes(strippedRunner))
  ) {
    return true
  }

  const runnerWord = strippedRunner.split(' ')[0]
  const teamWord = strippedTeam.split(' ')[0]
  if (runnerWord.length >= 4 && teamWord.length >= 4 && runnerWord === teamWord) {
    return true
  }

  // "Man City" ↔ "Manchester City": palavras do nome mais curto como prefixo no mais longo
  const significantWords = (value: string): string[] =>
    value.split(' ').filter((word) => word.length >= 3)

  const teamWords = significantWords(strippedTeam)
  const runnerWords = significantWords(strippedRunner)
  if (teamWords.length > 0 && runnerWords.length > 0) {
    const shorter = teamWords.length <= runnerWords.length ? teamWords : runnerWords
    const longer = teamWords.length <= runnerWords.length ? runnerWords : teamWords
    if (
      shorter.every((word) =>
        longer.some((candidate) => candidate.startsWith(word) || word.startsWith(candidate))
      )
    ) {
      return true
    }
  }

  return false
}

export function marketNameMatchesTemplate(
  marketName: string,
  template: string,
  teams?: TeamContext
): boolean {
  const expanded = expandTeamTokens(template, teams)
  if (namesMatch(marketName, expanded)) return true

  if (!teams) return false

  const pattern = template
    .replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
    .replace(/\\\{TEAM_A\\\}/gi, escapeRegex(teams.homeTeam))
    .replace(/\\\{TEAM_B\\\}/gi, escapeRegex(teams.awayTeam))

  return new RegExp(`^${pattern}$`, 'i').test(marketName.trim())
}

export function runnerNameMatchesTemplate(
  runnerName: string,
  template: string,
  teams?: TeamContext
): boolean {
  return marketNameMatchesTemplate(runnerName, template, teams)
}

function escapeRegex(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
}

export function toApiTeamToken(teamName: string): string {
  return teamName
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .replace(/[^a-zA-Z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .toUpperCase()
}

export function resolveStrategyMarketType(template: string, teams?: TeamContext): string {
  if (!teams) return template
  return template
    .replace(/\{TEAM_A\}/gi, toApiTeamToken(teams.homeTeam))
    .replace(/\{TEAM_B\}/gi, toApiTeamToken(teams.awayTeam))
}

export function resolveTeamFromApiToken(apiToken: string, teams?: TeamContext): string {
  const label = apiToken.replace(/_/g, ' ')
  if (!teams) return label

  const needle = normalizeTeamName(label)
  const home = normalizeTeamName(teams.homeTeam)
  const away = normalizeTeamName(teams.awayTeam)

  if (home.includes(needle) || needle.includes(home)) return teams.homeTeam
  if (away.includes(needle) || needle.includes(away)) return teams.awayTeam

  return label
}

export function buildDynamicMarketLabel(marketType: string, teams?: TeamContext): string | null {
  let match = marketType.match(/^OVER_UNDER_([A-Z0-9_]+?)_(\d+\.?\d)_GOALS$/)
  if (match) {
    const team = resolveTeamFromApiToken(match[1], teams)
    const line = match[2].replace('.', ',')
    return `${team} Mais/Menos de ${line} Gols`
  }

  match = marketType.match(/^TEAM_GOALS_([A-Z0-9_]+?)_PLUS_(\d+)$/)
  if (match) {
    return `${resolveTeamFromApiToken(match[1], teams)} +${match[2]}`
  }

  match = marketType.match(/^([A-Z0-9_]+?)_WIN_TO_NIL$/)
  if (match) {
    return `${resolveTeamFromApiToken(match[1], teams)} Vence Sem Sofrer Gols`
  }

  return null
}

export function getSelectionUILabel(template: string): string {
  return template
    .replace(/\{TEAM_A\}/g, 'Time da casa')
    .replace(/\{TEAM_B\}/g, 'Time visitante')
}

export function getMarketUILabel(marketKey: string, displayName: string): string {
  return getSelectionUILabel(displayName || marketKey)
}
