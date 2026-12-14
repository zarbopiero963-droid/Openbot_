const COUNTRY_ALIASES: Record<string, string> = {
  EN: 'Inglaterra',
  ENG: 'Inglaterra',
  UK: 'Reino Unido',
  GB: 'Reino Unido',
  SCO: 'Escócia',
  WAL: 'País de Gales',
  NIR: 'Irlanda do Norte',
  IE: 'Irlanda',
  INT: 'Internacional',
  WORLD: 'Internacional',
  WW: 'Internacional',
  EU: 'Europa',
  UEFA: 'Europa',
  CONMEBOL: 'América do Sul',
  CONCACAF: 'América do Norte',
  AFC: 'Ásia',
  CAF: 'África',
  OFC: 'Oceania'
}

const regionNames = new Intl.DisplayNames(['pt-BR'], { type: 'region' })

export function countryNameFromCode(code?: string): string {
  const normalized = String(code ?? '').trim().toUpperCase()
  if (!normalized) return '—'
  if (COUNTRY_ALIASES[normalized]) return COUNTRY_ALIASES[normalized]
  if (/^[A-Z]{2}$/.test(normalized)) {
    try {
      return regionNames.of(normalized) ?? normalized
    } catch {
      return normalized
    }
  }
  return normalized
}
