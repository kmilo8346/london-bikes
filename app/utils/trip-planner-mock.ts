import type { Station } from '#shared/types/station'
import { haversineMeters } from '#shared/distance'

// Client-side trip simulation for the planner mockup. There is no routing
// backend yet: times come from straight-line distance and paths are
// street-like zig-zags, so everything shown is illustrative.

export type TripPointSource = 'favorite' | 'google' | 'map'

export interface TripPoint {
  label: string
  address?: string
  lat: number
  lng: number
  source: TripPointSource
  isHome?: boolean
}

export type TripRisk = 'low' | 'medium' | 'high'

export type LngLat = [number, number]

export interface TripOption {
  id: string
  pickup: Station
  dropoff: Station
  walkToPickupMinutes: number
  bikeMinutes: number
  walkToDestinationMinutes: number
  totalMinutes: number
  estimatedFreeDocks: number
  risk: TripRisk
  walkToPickupPath: LngLat[]
  bikePath: LngLat[]
  walkToDestinationPath: LngLat[]
}

const WALK_METERS_PER_MINUTE = 80
const BIKE_METERS_PER_MINUTE = 250
const WALK_DETOUR = 1.3
const BIKE_DETOUR = 1.25
const CANDIDATES_PER_END = 4
const MAX_OPTIONS = 3
const MAX_WALK_METERS = 1500

function minutes(meters: number, metersPerMinute: number, detour: number): number {
  return Math.max(1, Math.round((meters * detour) / metersPerMinute))
}

function nearest(stations: Station[], point: { lat: number; lng: number }, usable: (s: Station) => boolean): Station[] {
  return stations
    .filter(s => s.installed && !s.locked && usable(s))
    .map(s => ({ s, d: haversineMeters(point.lat, point.lng, s.lat, s.long) }))
    .filter(({ d }) => d <= MAX_WALK_METERS)
    .sort((a, b) => a.d - b.d)
    .slice(0, CANDIDATES_PER_END)
    .map(({ s }) => s)
}

// Stable pseudo-random 0..1 from a string, so a trip keeps its numbers.
function hash01(key: string): number {
  let h = 2166136261
  for (let i = 0; i < key.length; i++) {
    h ^= key.charCodeAt(i)
    h = Math.imul(h, 16777619)
  }
  return ((h >>> 0) % 1000) / 1000
}

// Street-like zig-zag between two points (alternating lng/lat legs).
export function streetPath(from: LngLat, to: LngLat, seed: string): LngLat[] {
  const meters = haversineMeters(from[1], from[0], to[1], to[0])
  const steps = Math.min(8, Math.max(2, Math.round(meters / 350)))
  const path: LngLat[] = [from]
  let [lng, lat] = from
  for (let i = 1; i < steps; i++) {
    const remaining = steps - i + 1
    const jitter = 0.6 + hash01(`${seed}-${i}`) * 0.8
    const dLng = ((to[0] - lng) / remaining) * jitter
    const dLat = ((to[1] - lat) / remaining) * jitter
    if (i % 2 === 1) {
      lng += dLng
      path.push([lng, lat])
      lat += dLat
    }
    else {
      lat += dLat
      path.push([lng, lat])
      lng += dLng
    }
    path.push([lng, lat])
  }
  path.push(to)
  return path
}

function riskFor(pickup: Station, freeDocks: number): TripRisk {
  if (freeDocks <= 1 || pickup.nbBikes <= 1) return 'high'
  if (freeDocks <= 3 || pickup.nbBikes <= 3) return 'medium'
  return 'low'
}

export function planTrips(stations: Station[], origin: TripPoint, destination: TripPoint): TripOption[] {
  const pickups = nearest(stations, origin, s => s.nbBikes > 0)
  const dropoffs = nearest(stations, destination, s => s.nbEmptyDocks > 0)

  const candidates: TripOption[] = []
  for (const pickup of pickups) {
    for (const dropoff of dropoffs) {
      if (pickup.id === dropoff.id) continue
      const id = `${pickup.id}-${dropoff.id}`
      const walkToPickupMinutes = minutes(haversineMeters(origin.lat, origin.lng, pickup.lat, pickup.long), WALK_METERS_PER_MINUTE, WALK_DETOUR)
      const bikeMinutes = minutes(haversineMeters(pickup.lat, pickup.long, dropoff.lat, dropoff.long), BIKE_METERS_PER_MINUTE, BIKE_DETOUR)
      const walkToDestinationMinutes = minutes(haversineMeters(dropoff.lat, dropoff.long, destination.lat, destination.lng), WALK_METERS_PER_MINUTE, WALK_DETOUR)
      const estimatedFreeDocks = Math.max(0, dropoff.nbEmptyDocks - Math.round(hash01(id) * 3))
      const originLngLat: LngLat = [origin.lng, origin.lat]
      const pickupLngLat: LngLat = [pickup.long, pickup.lat]
      const dropoffLngLat: LngLat = [dropoff.long, dropoff.lat]
      const destinationLngLat: LngLat = [destination.lng, destination.lat]
      candidates.push({
        id,
        pickup,
        dropoff,
        walkToPickupMinutes,
        bikeMinutes,
        walkToDestinationMinutes,
        totalMinutes: walkToPickupMinutes + bikeMinutes + walkToDestinationMinutes,
        estimatedFreeDocks,
        risk: riskFor(pickup, estimatedFreeDocks),
        walkToPickupPath: streetPath(originLngLat, pickupLngLat, `w1-${id}`),
        bikePath: streetPath(pickupLngLat, dropoffLngLat, `b-${id}`),
        walkToDestinationPath: streetPath(dropoffLngLat, destinationLngLat, `w2-${id}`),
      })
    }
  }

  candidates.sort((a, b) => a.totalMinutes - b.totalMinutes)

  // Prefer variety: one option per pickup station first, then fill up.
  const picked: TripOption[] = []
  const usedPickups = new Set<number>()
  for (const c of candidates) {
    if (picked.length >= MAX_OPTIONS) break
    if (usedPickups.has(c.pickup.id)) continue
    picked.push(c)
    usedPickups.add(c.pickup.id)
  }
  for (const c of candidates) {
    if (picked.length >= MAX_OPTIONS) break
    if (!picked.includes(c)) picked.push(c)
  }
  return picked
}
