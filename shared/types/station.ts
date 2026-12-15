import type { Place } from './place'

export interface Station {
  id: number
  name: string
  lat: number
  long: number
  installed: boolean
  locked: boolean
  temporary: boolean
  nbBikes: number
  nbStandardBikes: number
  nbEBikes: number
  nbEmptyDocks: number
  nbDocks: number
  distanceMeters: number | null
  walkingMinutes: number | null
}

// Visible area of the map viewport, used to filter the station list.
export interface MapBounds {
  north: number
  south: number
  east: number
  west: number
}

export interface StationsEnvelope {
  data: Station[]
  home: Place | null
  metaData: {
    totalCount: number
  }
}
