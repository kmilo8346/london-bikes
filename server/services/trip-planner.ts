import { haversineMeters } from '#shared/distance'
import type { Station } from '#shared/types/station'
import type {
  Coordinates,
  LngLat,
  TripOption,
  TripPlanRequest,
  TripPlanResponse,
  TripRisk,
  TripRiskCertainty,
  TripRiskSource,
} from '#shared/types/trip'
import { usePrisma } from '../database/client'

export const DEFAULT_MAX_TRIPS = 3
export const MAX_ALLOWED_TRIPS = 5
export const DROPOFF_CANDIDATES = 5
export const MAX_WALK_METERS = 1500
export const SAME_PLACE_METERS = 50
export const SNAPSHOT_WINDOW_MINUTES = 30
export const MIN_SNAPSHOT_SPAN_MINUTES = 10

const WALK_METERS_PER_MINUTE = 80
const BIKE_METERS_PER_MINUTE = 250
const WALK_DETOUR = 1.3
const BIKE_DETOUR = 1.25

const RISK_RANK: Record<TripRisk, number> = {
  low: 0,
  medium: 1,
  high: 2,
}

export interface SnapshotPoint {
  capturedAt: Date
  nbEmptyDocks: number
}

export interface RiskAssessment {
  risk: TripRisk
  riskCertainty: TripRiskCertainty
  riskSource: TripRiskSource
  estimatedFreeDocks: number
  occupancyPercent: number
}

export class TripPlannerError extends Error {
  statusCode: number

  constructor(statusCode: number, message: string) {
    super(message)
    this.name = 'TripPlannerError'
    this.statusCode = statusCode
  }
}

function parseCoordinates(value: unknown, field: 'origin' | 'destination'): Coordinates {
  if (!value || typeof value !== 'object') {
    throw new TripPlannerError(400, `invalid_${field}`)
  }
  const { lat, lng } = value as Record<string, unknown>
  if (
    typeof lat !== 'number'
    || typeof lng !== 'number'
    || !Number.isFinite(lat)
    || !Number.isFinite(lng)
    || lat < -90
    || lat > 90
    || lng < -180
    || lng > 180
  ) {
    throw new TripPlannerError(400, `invalid_${field}`)
  }
  return { lat, lng }
}

export function parseTripPlanRequest(body: unknown): Required<TripPlanRequest> {
  if (!body || typeof body !== 'object') {
    throw new TripPlannerError(400, 'invalid_payload')
  }
  const record = body as Record<string, unknown>
  const origin = parseCoordinates(record.origin, 'origin')
  const destination = parseCoordinates(record.destination, 'destination')
  if (haversineMeters(origin.lat, origin.lng, destination.lat, destination.lng) < SAME_PLACE_METERS) {
    throw new TripPlannerError(400, 'same_origin_destination')
  }

  let maxTrips = DEFAULT_MAX_TRIPS
  if (record.maxTrips !== undefined) {
    if (
      typeof record.maxTrips !== 'number'
      || !Number.isInteger(record.maxTrips)
      || record.maxTrips < 1
      || record.maxTrips > MAX_ALLOWED_TRIPS
    ) {
      throw new TripPlannerError(400, 'invalid_max_trips')
    }
    maxTrips = record.maxTrips
  }

  return { origin, destination, maxTrips }
}

function estimateMinutes(meters: number, metersPerMinute: number, detour: number): number {
  return Math.max(1, Math.round((meters * detour) / metersPerMinute))
}

function hash01(key: string): number {
  let h = 2166136261
  for (let i = 0; i < key.length; i++) {
    h ^= key.charCodeAt(i)
    h = Math.imul(h, 16777619)
  }
  return ((h >>> 0) % 1000) / 1000
}

export function buildStreetPath(from: LngLat, to: LngLat, seed: string): LngLat[] {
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

export function assessDropoffRisk(
  dropoff: Pick<Station, 'nbDocks' | 'nbEmptyDocks'>,
  snapshots: SnapshotPoint[],
  etaMinutes: number,
  now: Date = new Date(),
): RiskAssessment {
  const occupancyRatio = dropoff.nbDocks > 0
    ? Math.max(0, Math.min(1, (dropoff.nbDocks - dropoff.nbEmptyDocks) / dropoff.nbDocks))
    : 1
  const occupancyPercent = Math.round(occupancyRatio * 100)

  if (snapshots.length >= 2) {
    const first = snapshots[0]!
    const last = snapshots[snapshots.length - 1]!
    const spanMinutes = (last.capturedAt.getTime() - first.capturedAt.getTime()) / 60_000

    if (spanMinutes >= MIN_SNAPSHOT_SPAN_MINUTES) {
      // Snapshots are deduplicated when a station doesn't change, so include
      // any quiet period between the last snapshot and `now` in the rate denominator.
      const elapsedMinutes = Math.max(
        spanMinutes,
        (now.getTime() - first.capturedAt.getTime()) / 60_000,
      )
      const ratePerMin = (dropoff.nbEmptyDocks - first.nbEmptyDocks) / elapsedMinutes
      const projected = Math.round(dropoff.nbEmptyDocks + ratePerMin * etaMinutes)
      const estimatedFreeDocks = Math.max(0, Math.min(dropoff.nbDocks, projected))

      let risk: TripRisk = 'low'
      if (estimatedFreeDocks <= 1) risk = 'high'
      else if (estimatedFreeDocks <= 3) risk = 'medium'

      return {
        risk,
        riskCertainty: 'high',
        riskSource: 'snapshot_projection',
        estimatedFreeDocks,
        occupancyPercent,
      }
    }
  }

  let risk: TripRisk = 'low'
  if (occupancyRatio >= 0.85 || dropoff.nbEmptyDocks <= 1) risk = 'high'
  else if (occupancyRatio >= 0.65 || dropoff.nbEmptyDocks <= 3) risk = 'medium'

  return {
    risk,
    riskCertainty: 'low',
    riskSource: 'current_occupancy',
    estimatedFreeDocks: dropoff.nbEmptyDocks,
    occupancyPercent,
  }
}

function selectNearestStations(
  stations: Station[],
  point: Coordinates,
  usable: (station: Station) => boolean,
  limit: number,
): Station[] {
  return stations
    .filter(s => s.installed && !s.locked && usable(s))
    .map(s => ({ station: s, distance: haversineMeters(point.lat, point.lng, s.lat, s.long) }))
    .filter(({ distance }) => distance <= MAX_WALK_METERS)
    .sort((a, b) => (a.distance - b.distance) || (a.station.id - b.station.id))
    .slice(0, limit)
    .map(({ station }) => station)
}

function compareTrips(a: TripOption, b: TripOption): number {
  return (
    (RISK_RANK[a.risk] - RISK_RANK[b.risk])
    || (a.totalMinutes - b.totalMinutes)
    || (b.estimatedFreeDocks - a.estimatedFreeDocks)
    || (a.pickup.id - b.pickup.id)
    || (a.dropoff.id - b.dropoff.id)
  )
}

export function computeTrips(
  stations: Station[],
  snapshotsByStationId: Map<number, SnapshotPoint[]>,
  origin: Coordinates,
  destination: Coordinates,
  maxTrips: number = DEFAULT_MAX_TRIPS,
  now: Date = new Date(),
): TripOption[] {
  const pickups = selectNearestStations(stations, origin, s => s.nbBikes > 0, maxTrips)
  const dropoffs = selectNearestStations(stations, destination, s => s.nbEmptyDocks > 0, DROPOFF_CANDIDATES)

  if (pickups.length === 0 || dropoffs.length === 0) {
    return []
  }

  const originLngLat: LngLat = [origin.lng, origin.lat]
  const destinationLngLat: LngLat = [destination.lng, destination.lat]
  const chosen: TripOption[] = []

  for (const pickup of pickups) {
    const pickupLngLat: LngLat = [pickup.long, pickup.lat]
    const walkToPickupMeters = Math.round(haversineMeters(origin.lat, origin.lng, pickup.lat, pickup.long))
    const walkToPickupMinutes = estimateMinutes(walkToPickupMeters, WALK_METERS_PER_MINUTE, WALK_DETOUR)

    let bestForPickup: TripOption | null = null

    for (const dropoff of dropoffs) {
      if (dropoff.id === pickup.id) continue

      const id = `${pickup.id}-${dropoff.id}`
      const bikeMeters = Math.round(haversineMeters(pickup.lat, pickup.long, dropoff.lat, dropoff.long))
      const bikeMinutes = estimateMinutes(bikeMeters, BIKE_METERS_PER_MINUTE, BIKE_DETOUR)
      const walkToDestinationMeters = Math.round(haversineMeters(dropoff.lat, dropoff.long, destination.lat, destination.lng))
      const walkToDestinationMinutes = estimateMinutes(walkToDestinationMeters, WALK_METERS_PER_MINUTE, WALK_DETOUR)
      const totalMinutes = walkToPickupMinutes + bikeMinutes + walkToDestinationMinutes
      const etaMinutes = walkToPickupMinutes + bikeMinutes

      const assessment = assessDropoffRisk(
        dropoff,
        snapshotsByStationId.get(dropoff.id) ?? [],
        etaMinutes,
        now,
      )

      const dropoffLngLat: LngLat = [dropoff.long, dropoff.lat]
      const candidate: TripOption = {
        id,
        pickup,
        dropoff,
        walkToPickupMeters,
        walkToPickupMinutes,
        bikeMeters,
        bikeMinutes,
        walkToDestinationMeters,
        walkToDestinationMinutes,
        totalMinutes,
        estimatedFreeDocks: assessment.estimatedFreeDocks,
        risk: assessment.risk,
        riskCertainty: assessment.riskCertainty,
        riskSource: assessment.riskSource,
        occupancyPercent: assessment.occupancyPercent,
        walkToPickupPath: buildStreetPath(originLngLat, pickupLngLat, `w1-${id}`),
        bikePath: buildStreetPath(pickupLngLat, dropoffLngLat, `b-${id}`),
        walkToDestinationPath: buildStreetPath(dropoffLngLat, destinationLngLat, `w2-${id}`),
      }

      if (!bestForPickup || compareTrips(candidate, bestForPickup) < 0) {
        bestForPickup = candidate
      }
    }

    if (bestForPickup) {
      chosen.push(bestForPickup)
    }
  }

  chosen.sort(compareTrips)
  return chosen
}

export async function planTripsFromDatabase(
  request: Required<TripPlanRequest>,
  now: Date = new Date(),
): Promise<TripPlanResponse> {
  const prisma = usePrisma()
  const rows = await prisma.station.findMany()

  if (rows.length === 0) {
    throw new TripPlannerError(503, 'no_sync_data')
  }

  const stations: Station[] = rows.map(s => ({
    id: s.id,
    name: s.name,
    lat: s.lat,
    long: s.long,
    installed: s.installed,
    locked: s.locked,
    temporary: s.temporary,
    nbBikes: s.nbBikes,
    nbStandardBikes: s.nbStandardBikes,
    nbEBikes: s.nbEBikes,
    nbEmptyDocks: s.nbEmptyDocks,
    nbDocks: s.nbDocks,
    distanceMeters: null,
    walkingMinutes: null,
  }))

  const candidateDropoffs = selectNearestStations(
    stations,
    request.destination,
    s => s.nbEmptyDocks > 0,
    DROPOFF_CANDIDATES,
  )

  const snapshotsByStationId = new Map<number, SnapshotPoint[]>()

  if (candidateDropoffs.length > 0) {
    const windowStart = new Date(now.getTime() - SNAPSHOT_WINDOW_MINUTES * 60_000)
    const snapshots = await prisma.stationSnapshot.findMany({
      where: {
        stationId: { in: candidateDropoffs.map(s => s.id) },
        capturedAt: { gte: windowStart, lte: now },
      },
      orderBy: { capturedAt: 'asc' },
      select: {
        stationId: true,
        capturedAt: true,
        nbEmptyDocks: true,
      },
    })

    for (const snap of snapshots) {
      const list = snapshotsByStationId.get(snap.stationId)
      if (list) list.push({ capturedAt: snap.capturedAt, nbEmptyDocks: snap.nbEmptyDocks })
      else snapshotsByStationId.set(snap.stationId, [{ capturedAt: snap.capturedAt, nbEmptyDocks: snap.nbEmptyDocks }])
    }
  }

  const data = computeTrips(
    stations,
    snapshotsByStationId,
    request.origin,
    request.destination,
    request.maxTrips,
    now,
  )

  return {
    data,
    metaData: {
      totalCount: data.length,
      maxTrips: request.maxTrips,
      snapshotWindowMinutes: SNAPSHOT_WINDOW_MINUTES,
      minSnapshotSpanMinutes: MIN_SNAPSHOT_SPAN_MINUTES,
    },
  }
}
