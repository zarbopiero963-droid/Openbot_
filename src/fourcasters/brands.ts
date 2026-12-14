/**
 * Marcas que rodam na plataforma da 4casters. A Golazo é white-label: usa a mesma API
 * (`https://api.4casters.io`), o mesmo login e os mesmos ids de jogo; muda só o site.
 */
export type FourcastersBrandId = 'fourcasters' | 'golazo'

export interface FourcastersBrand {
  id: FourcastersBrandId
  label: string
  siteUrl: string
  siteHost: string
  credentialFile: string
}

export const FOURCASTERS_BRANDS: Record<FourcastersBrandId, FourcastersBrand> = {
  fourcasters: {
    id: 'fourcasters',
    label: '4casters',
    siteUrl: 'https://4casters.io',
    siteHost: '4casters.io',
    credentialFile: 'fourcasters_credentials.enc'
  },
  golazo: {
    id: 'golazo',
    label: 'Golazo',
    siteUrl: 'https://golazo44.com',
    siteHost: 'golazo44.com',
    credentialFile: 'golazo_credentials.enc'
  }
}

export const FOURCASTERS_BRAND_IDS = Object.keys(FOURCASTERS_BRANDS) as FourcastersBrandId[]

export function isFourcastersBrand(value: unknown): value is FourcastersBrandId {
  return typeof value === 'string' && value in FOURCASTERS_BRANDS
}

/** Página do jogo no site da marca (o id do jogo é o mesmo em todas). */
export function fourcastersGameUrl(brand: FourcastersBrandId, gameId: string): string {
  return `${FOURCASTERS_BRANDS[brand].siteUrl}/exchange-single/${gameId}`
}
