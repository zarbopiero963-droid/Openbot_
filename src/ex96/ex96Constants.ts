export const EX96_HOST = 'ex.96ex.one'
export const EX96_ORIGIN = `https://${EX96_HOST}`
export const EX96_HOME_URL = 'https://96ex.one/pt/'
export const EX96_EXCHANGE_URL = 'https://96ex.one/pt/game_play2/Exchange'
export const EX96_DEFAULT_MIN_BET = 1
export const EX96_DEFAULT_CURRENCY = 'USD'

export function buildEx96EventUrl(eventId: string): string {
  return `${EX96_EXCHANGE_URL}?gameId=${encodeURIComponent(eventId)}`
}
