export type PlaceType = 'home' | 'work' | 'favorite'

export interface Place {
  id: string
  type: PlaceType
  name: string
  address: string
  lat: number
  lng: number
}
