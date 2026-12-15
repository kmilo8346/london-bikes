import { describe, expect, it } from 'vitest'
import type { Station } from '#shared/types/station'
import {
  assessDropoffRisk,
  computeTrips,
  DEFAULT_MAX_TRIPS,
  parseTripPlanRequest,
  type SnapshotPoint,
  TripPlannerError,
} from '~~/server/services/trip-planner'

function makeStation(overrides: Partial<Station> & { id: number; lat: number; long: number }): Station {
  return {
    name: `Station ${overrides.id}`,
    installed: true,
    locked: false,
    temporary: false,
    nbBikes: 8,
    nbStandardBikes: 6,
    nbEBikes: 2,
    nbEmptyDocks: 12,
    nbDocks: 20,
    distanceMeters: null,
    walkingMinutes: null,
    ...overrides,
  }
}

function makeSnapshots(baseTime: Date, points: Array<{ minutesAgo: number; nbEmptyDocks: number }>): SnapshotPoint[] {
  return points
    .map(p => ({
      capturedAt: new Date(baseTime.getTime() - p.minutesAgo * 60_000),
      nbEmptyDocks: p.nbEmptyDocks,
    }))
    .sort((a, b) => a.capturedAt.getTime() - b.capturedAt.getTime())
}

describe('parseTripPlanRequest', () => {
  it('parses valid coordinates and defaults maxTrips', () => {
    const parsed = parseTripPlanRequest({
      origin: { lat: 51.535, lng: -0.139 },
      destination: { lat: 51.505, lng: -0.114 },
    })

    expect(parsed).toEqual({
      origin: { lat: 51.535, lng: -0.139 },
      destination: { lat: 51.505, lng: -0.114 },
      maxTrips: DEFAULT_MAX_TRIPS,
    })
  })

  it('accepts custom maxTrips within allowed range', () => {
    const parsed = parseTripPlanRequest({
      origin: { lat: 51.535, lng: -0.139 },
      destination: { lat: 51.505, lng: -0.114 },
      maxTrips: 5,
    })
    expect(parsed.maxTrips).toBe(5)
  })

  it('rejects missing or invalid coordinates and maxTrips', () => {
    expect(() => parseTripPlanRequest(null)).toThrow(TripPlannerError)
    expect(() => parseTripPlanRequest({ origin: { lat: 95, lng: 0 }, destination: { lat: 51.5, lng: -0.1 } })).toThrow('invalid_origin')
    expect(() => parseTripPlanRequest({ origin: { lat: 51.5, lng: -0.1 }, destination: { lat: 51.5, lng: -181 } })).toThrow('invalid_destination')
    expect(() => parseTripPlanRequest({
      origin: { lat: 51.5, lng: -0.1 },
      destination: { lat: 51.51, lng: -0.11 },
      maxTrips: 0,
    })).toThrow('invalid_max_trips')
    expect(() => parseTripPlanRequest({
      origin: { lat: 51.5, lng: -0.1 },
      destination: { lat: 51.51, lng: -0.11 },
      maxTrips: 6,
    })).toThrow('invalid_max_trips')
  })

  it('rejects when origin and destination are the same place', () => {
    expect(() => parseTripPlanRequest({
      origin: { lat: 51.535, lng: -0.139 },
      destination: { lat: 51.535, lng: -0.139 },
    })).toThrow('same_origin_destination')

    expect(() => parseTripPlanRequest({
      origin: { lat: 51.535, lng: -0.139 },
      destination: { lat: 51.5352, lng: -0.139 },
    })).toThrow('same_origin_destination')
  })
})

describe('assessDropoffRisk', () => {
  const now = new Date('2026-12-15T12:00:00.000Z')

  it('projects free docks at arrival with high certainty when snapshots span >= 10 minutes', () => {
    // Lost 5 docks in 20 minutes => -0.25 docks/min.
    // Currently 5 free docks, ETA 16 min => projected 5 - 4 = 1 free dock => high risk.
    const snapshots = makeSnapshots(now, [
      { minutesAgo: 20, nbEmptyDocks: 10 },
      { minutesAgo: 10, nbEmptyDocks: 7 },
      { minutesAgo: 0, nbEmptyDocks: 5 },
    ])

    const result = assessDropoffRisk({ nbDocks: 20, nbEmptyDocks: 5 }, snapshots, 16, now)

    expect(result).toEqual({
      risk: 'high',
      riskCertainty: 'high',
      riskSource: 'snapshot_projection',
      estimatedFreeDocks: 1,
      occupancyPercent: 75,
    })
  })

  it('accounts for quiet periods since the last snapshot when projecting', () => {
    // Changed 0 -> 2 between -28m and -18m, then flat at 2 for 18 minutes.
    // Over 28m the rate is +0.071/min => +1 dock in 15m => 3 free docks (medium),
    // NOT +0.20/min => +3 docks => 5 free docks (low).
    const snapshots = makeSnapshots(now, [
      { minutesAgo: 28, nbEmptyDocks: 0 },
      { minutesAgo: 18, nbEmptyDocks: 2 },
    ])

    const result = assessDropoffRisk({ nbDocks: 20, nbEmptyDocks: 2 }, snapshots, 15, now)
    expect(result).toMatchObject({
      risk: 'medium',
      riskCertainty: 'high',
      riskSource: 'snapshot_projection',
      estimatedFreeDocks: 3,
    })
  })

  it('clamps projected free docks to [0, nbDocks]', () => {
    const filling = makeSnapshots(now, [
      { minutesAgo: 15, nbEmptyDocks: 12 },
      { minutesAgo: 0, nbEmptyDocks: 2 },
    ])
    const emptying = makeSnapshots(now, [
      { minutesAgo: 15, nbEmptyDocks: 5 },
      { minutesAgo: 0, nbEmptyDocks: 18 },
    ])

    expect(assessDropoffRisk({ nbDocks: 20, nbEmptyDocks: 2 }, filling, 20, now).estimatedFreeDocks).toBe(0)
    expect(assessDropoffRisk({ nbDocks: 20, nbEmptyDocks: 18 }, emptying, 20, now).estimatedFreeDocks).toBe(20)
  })

  it('falls back to current occupancy with low certainty when snapshot span < 10 minutes', () => {
    const shortHistory = makeSnapshots(now, [
      { minutesAgo: 9, nbEmptyDocks: 10 },
      { minutesAgo: 0, nbEmptyDocks: 4 },
    ])

    // 4 free out of 20 => 80% occupied => medium risk, low certainty
    const result = assessDropoffRisk({ nbDocks: 20, nbEmptyDocks: 4 }, shortHistory, 15)

    expect(result).toEqual({
      risk: 'medium',
      riskCertainty: 'low',
      riskSource: 'current_occupancy',
      estimatedFreeDocks: 4,
      occupancyPercent: 80,
    })
  })

  it('uses current occupancy thresholds when there are no snapshots', () => {
    expect(assessDropoffRisk({ nbDocks: 20, nbEmptyDocks: 10 }, [], 10)).toMatchObject({
      risk: 'low',
      riskCertainty: 'low',
      occupancyPercent: 50,
    })
    expect(assessDropoffRisk({ nbDocks: 20, nbEmptyDocks: 6 }, [], 10)).toMatchObject({
      risk: 'medium',
      riskCertainty: 'low',
      occupancyPercent: 70,
    })
    expect(assessDropoffRisk({ nbDocks: 20, nbEmptyDocks: 2 }, [], 10)).toMatchObject({
      risk: 'high',
      riskCertainty: 'low',
      occupancyPercent: 90,
    })
  })
})

describe('computeTrips', () => {
  const now = new Date('2026-12-15T12:00:00.000Z')
  const origin = { lat: 51.539, lng: -0.1426 }
  const destination = { lat: 51.5045, lng: -0.1139 }

  it('filters out locked, uninstalled, empty pickups and full dropoffs', () => {
    const stations: Station[] = [
      makeStation({ id: 1, lat: 51.5391, long: -0.1425, locked: true, nbBikes: 10 }),
      makeStation({ id: 2, lat: 51.5392, long: -0.1425, installed: false, nbBikes: 10 }),
      makeStation({ id: 3, lat: 51.5393, long: -0.1425, nbBikes: 0 }),
      makeStation({ id: 4, lat: 51.5394, long: -0.1425, nbBikes: 6 }),
      makeStation({ id: 5, lat: 51.5046, long: -0.1138, nbEmptyDocks: 0 }),
      makeStation({ id: 6, lat: 51.5047, long: -0.1138, nbEmptyDocks: 10 }),
    ]

    const trips = computeTrips(stations, new Map(), origin, destination, 3)

    expect(trips).toHaveLength(1)
    expect(trips[0]!.pickup.id).toBe(4)
    expect(trips[0]!.dropoff.id).toBe(6)
    expect(trips[0]!.walkToPickupPath[0]).toEqual([origin.lng, origin.lat])
    expect(trips[0]!.walkToPickupPath.at(-1)).toEqual([-0.1425, 51.5394])
    expect(trips[0]!.bikePath[0]).toEqual([-0.1425, 51.5394])
    expect(trips[0]!.bikePath.at(-1)).toEqual([-0.1138, 51.5047])
    expect(trips[0]!.walkToDestinationPath[0]).toEqual([-0.1138, 51.5047])
    expect(trips[0]!.walkToDestinationPath.at(-1)).toEqual([destination.lng, destination.lat])
  })

  it('prioritizes lower risk over shorter travel time when choosing dropoff and ordering trips', () => {
    const stations: Station[] = [
      // Two pickups near origin: #10 is closer, #11 is slightly farther
      makeStation({ id: 10, lat: 51.5391, long: -0.1426, nbBikes: 8 }),
      makeStation({ id: 11, lat: 51.5415, long: -0.1426, nbBikes: 8 }),
      // Dropoff #20 is right at destination, but filling fast -> high risk
      makeStation({ id: 20, lat: 51.5045, long: -0.1139, nbDocks: 20, nbEmptyDocks: 4 }),
      // Dropoff #21 is 300m further, but stable -> low risk
      makeStation({ id: 21, lat: 51.5072, long: -0.1139, nbDocks: 20, nbEmptyDocks: 12 }),
    ]

    const snapshots = new Map<number, SnapshotPoint[]>([
      [20, makeSnapshots(now, [{ minutesAgo: 15, nbEmptyDocks: 14 }, { minutesAgo: 0, nbEmptyDocks: 4 }])],
      [21, makeSnapshots(now, [{ minutesAgo: 15, nbEmptyDocks: 12 }, { minutesAgo: 0, nbEmptyDocks: 12 }])],
    ])

    const trips = computeTrips(stations, snapshots, origin, destination, 3, now)

    expect(trips).toHaveLength(2)
    // Both pickups choose low-risk #21 over closer high-risk #20
    expect(trips.every(t => t.dropoff.id === 21)).toBe(true)
    expect(trips.every(t => t.risk === 'low' && t.riskCertainty === 'high')).toBe(true)
    // Between equal risk, faster trip (#10) comes first
    expect(trips[0]!.pickup.id).toBe(10)
    expect(trips[1]!.pickup.id).toBe(11)
    expect(trips[0]!.totalMinutes).toBeLessThanOrEqual(trips[1]!.totalMinutes)
  })
})
