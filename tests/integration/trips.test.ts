import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import type { Place, ResolvedAddress } from '#shared/types/place'
import type { TripPlanResponse } from '#shared/types/trip'
import { usePrisma } from '~~/server/database/client'
import { createHttpClient, type HttpClient } from './helpers/http'
import {
  clearMailpitForDomain,
  extractVerificationCode,
  getMailpitMessage,
  waitForMailpitMessages,
} from './helpers/mailpit'

const VALID_PASSWORD = 'Password123!'
const TEST_DOMAIN = 'trips-test.london-bikes.local'
const USER_EMAIL = `planner@${TEST_DOMAIN}`

const ORIGIN = { lat: 51.5353, lng: -0.1390 }
const DESTINATION = { lat: 51.5045, lng: -0.1139 }

const SEED_STATIONS = [
  // Nearest pickup candidates around ORIGIN (Camden)
  {
    id: 910001,
    terminalName: '910001',
    name: 'Camden Locked Station',
    lat: 51.53535,
    long: -0.1390,
    nbDocks: 20,
    installed: true,
    temporary: false,
    locked: true,
    nbBikes: 10,
    nbStandardBikes: 8,
    nbEBikes: 2,
    nbEmptyDocks: 10,
  },
  {
    id: 910002,
    terminalName: '910002',
    name: 'Camden Empty Station',
    lat: 51.5354,
    long: -0.1390,
    nbDocks: 20,
    installed: true,
    temporary: false,
    locked: false,
    nbBikes: 0,
    nbStandardBikes: 0,
    nbEBikes: 0,
    nbEmptyDocks: 20,
  },
  {
    id: 910003,
    terminalName: '910003',
    name: 'Camden High Street North',
    lat: 51.5356,
    long: -0.1390,
    nbDocks: 20,
    installed: true,
    temporary: false,
    locked: false,
    nbBikes: 9,
    nbStandardBikes: 6,
    nbEBikes: 3,
    nbEmptyDocks: 11,
  },
  {
    id: 910004,
    terminalName: '910004',
    name: 'Camden Town East',
    lat: 51.5372,
    long: -0.1375,
    nbDocks: 22,
    installed: true,
    temporary: false,
    locked: false,
    nbBikes: 6,
    nbStandardBikes: 5,
    nbEBikes: 1,
    nbEmptyDocks: 16,
  },
  {
    id: 910005,
    terminalName: '910005',
    name: 'Mornington Crescent',
    lat: 51.5340,
    long: -0.1355,
    nbDocks: 18,
    installed: true,
    temporary: false,
    locked: false,
    nbBikes: 5,
    nbStandardBikes: 3,
    nbEBikes: 2,
    nbEmptyDocks: 13,
  },
  {
    id: 910006,
    terminalName: '910006',
    name: 'Regent Park Fringe',
    lat: 51.5320,
    long: -0.1450,
    nbDocks: 18,
    installed: true,
    temporary: false,
    locked: false,
    nbBikes: 7,
    nbStandardBikes: 5,
    nbEBikes: 2,
    nbEmptyDocks: 11,
  },
  // Dropoff candidates around DESTINATION (Waterloo)
  {
    id: 910010,
    terminalName: '910010',
    name: 'Waterloo Full Station',
    lat: 51.5045,
    long: -0.1139,
    nbDocks: 20,
    installed: true,
    temporary: false,
    locked: false,
    nbBikes: 20,
    nbStandardBikes: 15,
    nbEBikes: 5,
    nbEmptyDocks: 0,
  },
  {
    id: 910011,
    terminalName: '910011',
    name: 'Waterloo Fast Filling',
    lat: 51.5046,
    long: -0.1138,
    nbDocks: 20,
    installed: true,
    temporary: false,
    locked: false,
    nbBikes: 16,
    nbStandardBikes: 12,
    nbEBikes: 4,
    nbEmptyDocks: 4,
  },
  {
    id: 910012,
    terminalName: '910012',
    name: 'Waterloo Stable Docks',
    lat: 51.5065,
    long: -0.1135,
    nbDocks: 20,
    installed: true,
    temporary: false,
    locked: false,
    nbBikes: 8,
    nbStandardBikes: 6,
    nbEBikes: 2,
    nbEmptyDocks: 12,
  },
  {
    id: 910013,
    terminalName: '910013',
    name: 'South Bank No History',
    lat: 51.5050,
    long: -0.1155,
    nbDocks: 20,
    installed: true,
    temporary: false,
    locked: false,
    nbBikes: 14,
    nbStandardBikes: 10,
    nbEBikes: 4,
    nbEmptyDocks: 6,
  },
] as const

async function createAuthenticatedUser(): Promise<{ client: HttpClient; userId: string }> {
  const client = createHttpClient()
  const signupRes = await client.post<{ email: string }>('/api/auth/signup', {
    email: USER_EMAIL,
    password: VALID_PASSWORD,
  })
  expect(signupRes.status).toBe(201)

  const messages = await waitForMailpitMessages(1, TEST_DOMAIN)
  const full = await getMailpitMessage(messages[0]!.ID)
  const code = extractVerificationCode(full.Text)

  const verifyRes = await client.post('/api/auth/verify-email', { email: USER_EMAIL, code })
  expect(verifyRes.status).toBe(200)

  const user = await usePrisma().user.findUniqueOrThrow({
    where: { email: USER_EMAIL },
    select: { id: true },
  })
  return { client, userId: user.id }
}

async function seedStationsAndSnapshots() {
  const prisma = usePrisma()
  const now = new Date()

  await prisma.stationSnapshot.deleteMany()
  await prisma.station.deleteMany()

  await prisma.station.createMany({
    data: SEED_STATIONS.map(s => ({ ...s, dataUpdatedAt: now })),
  })

  // Snapshots for #910011 (Waterloo Fast Filling): 14 -> 4 empty docks over 20 min => filling fast (high risk)
  // Snapshots for #910012 (Waterloo Stable Docks): 12 -> 12 empty docks over 20 min => stable (low risk, high certainty)
  // Snapshots for #910013 (South Bank No History): only 5 min apart => insufficient span (low certainty fallback)
  await prisma.stationSnapshot.createMany({
    data: [
      { stationId: 910011, capturedAt: new Date(now.getTime() - 20 * 60_000), nbBikes: 6, nbEmptyDocks: 14, locked: false },
      { stationId: 910011, capturedAt: new Date(now.getTime() - 2 * 60_000), nbBikes: 16, nbEmptyDocks: 4, locked: false },
      { stationId: 910012, capturedAt: new Date(now.getTime() - 20 * 60_000), nbBikes: 8, nbEmptyDocks: 12, locked: false },
      { stationId: 910012, capturedAt: new Date(now.getTime() - 2 * 60_000), nbBikes: 8, nbEmptyDocks: 12, locked: false },
      { stationId: 910013, capturedAt: new Date(now.getTime() - 5 * 60_000), nbBikes: 14, nbEmptyDocks: 6, locked: false },
      { stationId: 910013, capturedAt: new Date(now.getTime() - 1 * 60_000), nbBikes: 14, nbEmptyDocks: 6, locked: false },
    ],
  })
}

describe('POST /api/trips/plan integration', () => {
  const prisma = usePrisma()
  let user: { client: HttpClient; userId: string }

  beforeAll(async () => {
    await prisma.user.deleteMany({ where: { email: USER_EMAIL } })
    await clearMailpitForDomain(TEST_DOMAIN)
    user = await createAuthenticatedUser()
  })

  beforeEach(async () => {
    await prisma.favorite.deleteMany({ where: { userId: user.userId } })
    await seedStationsAndSnapshots()
  })

  afterAll(async () => {
    await prisma.stationSnapshot.deleteMany()
    await prisma.station.deleteMany()
    await prisma.user.deleteMany({ where: { email: USER_EMAIL } })
    await clearMailpitForDomain(TEST_DOMAIN)
    await prisma.$disconnect()
  })

  it('rejects unauthenticated and tampered-cookie requests with 401', async () => {
    const guest = createHttpClient()
    const res = await guest.post('/api/trips/plan', { origin: ORIGIN, destination: DESTINATION })
    expect(res.status).toBe(401)

    guest.setCookie('session', 'tampered-session')
    const resTampered = await guest.post('/api/trips/plan', { origin: ORIGIN, destination: DESTINATION })
    expect(resTampered.status).toBe(401)
  })

  it('validates origin, destination and maxTrips with 400', async () => {
    const missingOrigin = await user.client.post('/api/trips/plan', { destination: DESTINATION })
    expect(missingOrigin.status).toBe(400)

    const badCoords = await user.client.post('/api/trips/plan', {
      origin: { lat: 999, lng: -0.1 },
      destination: DESTINATION,
    })
    expect(badCoords.status).toBe(400)

    const badMax = await user.client.post('/api/trips/plan', {
      origin: ORIGIN,
      destination: DESTINATION,
      maxTrips: 10,
    })
    expect(badMax.status).toBe(400)

    const samePlace = await user.client.post<{ message?: string }>('/api/trips/plan', {
      origin: ORIGIN,
      destination: ORIGIN,
    })
    expect(samePlace.status).toBe(400)
    expect(samePlace.body.message).toBe('same_origin_destination')
  })

  it('returns 503 no_sync_data when no stations have been synced yet', async () => {
    await prisma.stationSnapshot.deleteMany()
    await prisma.station.deleteMany()

    const res = await user.client.post<{ message?: string }>('/api/trips/plan', {
      origin: ORIGIN,
      destination: DESTINATION,
    })

    expect(res.status).toBe(503)
    expect(res.body.message).toBe('no_sync_data')
  })

  it('returns up to n ranked trips using 30-min snapshot projection and prioritizing lower risk then total time', async () => {
    const res = await user.client.post<TripPlanResponse>('/api/trips/plan', {
      origin: ORIGIN,
      destination: DESTINATION,
    })

    expect(res.status).toBe(200)
    expect(res.body.data).toHaveLength(3)
    expect(res.body.metaData.totalCount).toBe(3)
    expect(res.body.metaData.maxTrips).toBe(3)

    // Locked (#910001) and 0-bike (#910002) stations must be excluded;
    // the 3 nearest operational pickups are #910003, #910004 and #910005.
    const pickupIds = res.body.data.map(t => t.pickup.id)
    expect(pickupIds).not.toContain(910001)
    expect(pickupIds).not.toContain(910002)
    expect([...pickupIds].sort((a, b) => a - b)).toEqual([910003, 910004, 910005])
    // #910005 lies south toward Waterloo so its total trip time is shorter than #910004
    expect(pickupIds).toEqual([910003, 910005, 910004])

    // Every pickup should choose low-risk #910012 (projected from 20-min snapshots)
    // instead of closer #910010 (full), #910011 (high risk), or #910013 (medium risk).
    for (const trip of res.body.data) {
      expect(trip.dropoff.id).toBe(910012)
      expect(trip.risk).toBe('low')
      expect(trip.riskCertainty).toBe('high')
      expect(trip.riskSource).toBe('snapshot_projection')
      expect(trip.estimatedFreeDocks).toBe(12)
      expect(trip.totalMinutes).toBe(
        trip.walkToPickupMinutes + trip.bikeMinutes + trip.walkToDestinationMinutes,
      )
      expect(trip.walkToPickupPath.length).toBeGreaterThanOrEqual(2)
      expect(trip.bikePath.length).toBeGreaterThanOrEqual(2)
      expect(trip.walkToDestinationPath.length).toBeGreaterThanOrEqual(2)
    }

    // Sorted by totalMinutes ascending when risk is tied
    for (let i = 1; i < res.body.data.length; i++) {
      expect(res.body.data[i]!.totalMinutes).toBeGreaterThanOrEqual(res.body.data[i - 1]!.totalMinutes)
    }
  })

  it('falls back to current occupancy with low certainty when snapshot history is missing or < 10 min', async () => {
    // Remove #910011 and #910012 so only #910013 (5-min snapshot span, 70% occupancy) is available
    await prisma.stationSnapshot.deleteMany({ where: { stationId: { in: [910011, 910012] } } })
    await prisma.station.deleteMany({ where: { id: { in: [910011, 910012] } } })

    const res = await user.client.post<TripPlanResponse>('/api/trips/plan', {
      origin: ORIGIN,
      destination: DESTINATION,
      maxTrips: 2,
    })

    expect(res.status).toBe(200)
    expect(res.body.data).toHaveLength(2)
    for (const trip of res.body.data) {
      expect(trip.dropoff.id).toBe(910013)
      expect(trip.risk).toBe('medium')
      expect(trip.riskCertainty).toBe('low')
      expect(trip.riskSource).toBe('current_occupancy')
      expect(trip.occupancyPercent).toBe(70)
      expect(trip.estimatedFreeDocks).toBe(6)
    }
  })

  it('supports planning between a saved favorite and a Google Place details result', async () => {
    // 1. Create a favorite near Waterloo (destination)
    const favRes = await user.client.post<Place>('/api/favorites', {
      name: 'Office',
      address: 'Waterloo Road, London',
      lat: DESTINATION.lat,
      lng: DESTINATION.lng,
      isHome: false,
    })
    expect(favRes.status).toBe(201)

    // 2. Resolve origin via Google Places details (mock returns 51.535353, -0.1389629 in Camden)
    const detailsRes = await user.client.get<ResolvedAddress>(
      '/api/places/details?placeId=ChIJ72FBJSAbdkgRRPnMMmU609o&lang=es',
    )
    expect(detailsRes.status).toBe(200)

    // 3. Plan trip with maxTrips = 4
    const planRes = await user.client.post<TripPlanResponse>('/api/trips/plan', {
      origin: { lat: detailsRes.body.lat, lng: detailsRes.body.lng },
      destination: { lat: favRes.body.lat, lng: favRes.body.lng },
      maxTrips: 4,
    })

    expect(planRes.status).toBe(200)
    expect(planRes.body.data).toHaveLength(4)
    expect(planRes.body.data[0]!.pickup.id).toBe(910003)
    expect(planRes.body.data[0]!.dropoff.id).toBe(910012)
  })

  it('returns empty data when no stations are within walking distance', async () => {
    const res = await user.client.post<TripPlanResponse>('/api/trips/plan', {
      origin: { lat: 51.4000, lng: -0.4000 },
      destination: DESTINATION,
    })

    expect(res.status).toBe(200)
    expect(res.body.data).toEqual([])
    expect(res.body.metaData.totalCount).toBe(0)
  })
})
