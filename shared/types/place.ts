export const FAVORITE_MAX_NAME_LENGTH = 120
export const HOME_DEFAULT_NAME = 'Home'

export interface Place {
  id: string
  name: string
  address: string
  isHome: boolean
  lat: number
  lng: number
}

export interface FavoriteInput {
  name: string
  address: string
  isHome: boolean
  lat: number
  lng: number
}

export interface FavoritesEnvelope {
  home: Place | null
  data: Place[]
  metaData: {
    limit: number
    hasMore: boolean
    nextCursor: string | null
  }
}

export interface AddressSuggestion {
  placeId: string
  mainText: string
  secondaryText: string
  description: string
}

export interface ResolvedAddress {
  placeId: string
  address: string
  lat: number
  lng: number
}
