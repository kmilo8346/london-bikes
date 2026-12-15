export interface Place {
  id: string
  name: string
  address: string
  isHome: boolean
  lat: number
  lng: number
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
