import type { Station } from './station'

export type TripPointSource = 'favorite' | 'google' | 'map'

export interface TripPoint {
  label: string
  address?: string
  lat: number
  lng: number
  source: TripPointSource
  isHome?: boolean
}

export interface Coordinates {
  lat: number
  lng: number
}

export type TripRisk = 'low' | 'medium' | 'high'
export type TripRiskCertainty = 'high' | 'low'
export type TripRiskSource = 'snapshot_projection' | 'current_occupancy'

export type LngLat = [number, number]

export interface TripOption {
  id: string
  pickup: Station
  dropoff: Station
  walkToPickupMeters: number
  walkToPickupMinutes: number
  bikeMeters: number
  bikeMinutes: number
  walkToDestinationMeters: number
  walkToDestinationMinutes: number
  totalMinutes: number
  estimatedFreeDocks: number
  risk: TripRisk
  riskCertainty: TripRiskCertainty
  riskSource: TripRiskSource
  occupancyPercent: number
  walkToPickupPath: LngLat[]
  bikePath: LngLat[]
  walkToDestinationPath: LngLat[]
}

export interface TripPlanRequest {
  origin: Coordinates
  destination: Coordinates
  maxTrips?: number
}

export interface TripPlanResponse {
  data: TripOption[]
  metaData: {
    totalCount: number
    maxTrips: number
    snapshotWindowMinutes: number
    minSnapshotSpanMinutes: number
  }
}
