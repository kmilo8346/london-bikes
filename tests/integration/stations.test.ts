import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { haversineMeters, walkingMinutesFromMeters } from '#shared/distance'
import type { Place } from '#shared/types/place'
import type { StationsEnvelope } from '#shared/types/station'
import { usePrisma } from '~~/server/database/client'
import { createHttpClient, type HttpClient } from './helpers/http'
import {
  clearMailpitForDomain,
  extractVerificationCode,
  getMailpitMessage,
  waitForMailpitMessages,
} from './helpers/mailpit'

const VALID_PASSWORD = 'Password123!'
const TEST_DOMAIN = 'stations-test.london-bikes.local'
const USER_A_DOMAIN = `alice.${TEST_DOMAIN}`
const USER_B_DOMAIN = `bob.${TEST_DOMAIN}`
const USER_A_EMAIL = `rider@${USER_A_DOMAIN}`
const USER_B_EMAIL = `rider@${USER_B_DOMAIN}`

const SEED_STATIONS = [
  {
    id: 900001,
    terminalName: '900001',
    name: 'Zebra Station, Camden',
    lat: 51.539,
    long: -0.1426,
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
    id: 900002,
    terminalName: '900002',
    name: 'Alpha Station, Clerkenwell',
    lat: 51.524,
    long: -0.106,
    nbDocks: 18,
    installed: true,
    temporary: false,
    locked: false,
    nbBikes: 5,
    nbStandardBikes: 4,
    nbEBikes: 1,
    nbEmptyDocks: 13,
  },
  {
    id: 900003,
    terminalName: '900003',
    name: 'Middle Station, Waterloo',
    lat: 51.5045,
    long: -0.1139,
    nbDocks: 24,
    installed: true,
    temporary: false,
    locked: false,
    nbBikes: 10,
    nbStandardBikes: 7,
    nbEBikes: 3,
    nbEmptyDocks: 14,
  },
] as const

const SEED_IDS = SEED_STATIONS.map(s => s.id)

async function createAuthenticatedUser(email: string, domain: string): Promise<{ client: HttpClient; userId: string }> {
  const client = createHttpClient()
  const signupRes = await client.post<{ email: string }>('/api/auth/signup', {
    email,
    password: VALID_PASSWORD,
  })
  expect(signupRes.status).toBe(201)

  const messages = await waitForMailpitMessages(1, domain)
  const full = await getMailpitMessage(messages[0]!.ID)
  const code = extractVerificationCode(full.Text)

  const verifyRes = await client.post('/api/auth/verify-email', { email, code })
  expect(verifyRes.status).toBe(200)

  const user = await usePrisma().user.findUniqueOrThrow({
    where: { email },
    select: { id: true },
  })
  return { client, userId: user.id }
}

describe('GET /api/stations integration', () => {
  const prisma = usePrisma()
  let userA: { client: HttpClient; userId: string }
  let userB: { client: HttpClient; userId: string }

  beforeAll(async () => {
    await prisma.user.deleteMany({ where: { email: { in: [USER_A_EMAIL, USER_B_EMAIL] } } })
    await prisma.station.deleteMany({ where: { id: { in: SEED_IDS } } })
    await clearMailpitForDomain(USER_A_DOMAIN)
    await clearMailpitForDomain(USER_B_DOMAIN)

    const now = new Date()
    await prisma.station.createMany({
      data: SEED_STATIONS.map(s => ({ ...s, dataUpdatedAt: now })),
    })

    userA = await createAuthenticatedUser(USER_A_EMAIL, USER_A_DOMAIN)
    userB = await createAuthenticatedUser(USER_B_EMAIL, USER_B_DOMAIN)
  })

  beforeEach(async () => {
    await prisma.favorite.deleteMany({
      where: { userId: { in: [userA.userId, userB.userId] } },
    })
  })

  afterAll(async () => {
    await prisma.user.deleteMany({ where: { email: { in: [USER_A_EMAIL, USER_B_EMAIL] } } })
    await prisma.station.deleteMany({ where: { id: { in: SEED_IDS } } })
    await clearMailpitForDomain(USER_A_DOMAIN)
    await clearMailpitForDomain(USER_B_DOMAIN)
    await prisma.$disconnect()
  })

  it('returns stations sorted by name with null home and distances for unauthenticated requests', async () => {
    const guest = createHttpClient()
    const res = await guest.get<StationsEnvelope>('/api/stations')

    expect(res.status).toBe(200)
    expect(res.body.home).toBeNull()
    expect(res.body.metaData.totalCount).toBe(res.body.data.length)

    const seeded = res.body.data.filter(s => SEED_IDS.includes(s.id))
    expect(seeded.map(s => s.id)).toEqual([900002, 900003, 900001])
    for (const s of seeded) {
      expect(s.distanceMeters).toBeNull()
      expect(s.walkingMinutes).toBeNull()
    }
  })

  it('treats tampered session cookies as unauthenticated', async () => {
    const guest = createHttpClient()
    guest.setCookie('session', 'tampered-cookie-value')
    const res = await guest.get<StationsEnvelope>('/api/stations')

    expect(res.status).toBe(200)
    expect(res.body.home).toBeNull()
    for (const s of res.body.data.filter(st => SEED_IDS.includes(st.id))) {
      expect(s.distanceMeters).toBeNull()
      expect(s.walkingMinutes).toBeNull()
    }
  })

  it('returns null home and null distances for an authenticated user without a home favorite', async () => {
    const createRes = await userA.client.post<Place>('/api/favorites', {
      name: 'Office',
      address: '10 Finsbury Square, London',
      lat: 51.5215,
      lng: -0.0856,
      isHome: false,
    })
    expect(createRes.status).toBe(201)

    const res = await userA.client.get<StationsEnvelope>('/api/stations')
    expect(res.status).toBe(200)
    expect(res.body.home).toBeNull()

    const seeded = res.body.data.filter(s => SEED_IDS.includes(s.id))
    expect(seeded.map(s => s.id)).toEqual([900002, 900003, 900001])
    for (const s of seeded) {
      expect(s.distanceMeters).toBeNull()
      expect(s.walkingMinutes).toBeNull()
    }
  })

  it('returns home, distances, walking minutes and nearest-first sorting when home is configured', async () => {
    // Home right next to Zebra Station (Camden)
    const homeLat = 51.5392
    const homeLng = -0.1424
    const createRes = await userA.client.post<Place>('/api/favorites', {
      name: 'Home',
      address: '24 Camden High Street, London',
      lat: homeLat,
      lng: homeLng,
      isHome: true,
    })
    expect(createRes.status).toBe(201)

    const res = await userA.client.get<StationsEnvelope>('/api/stations')
    expect(res.status).toBe(200)
    expect(res.body.home).toEqual(createRes.body)

    const seeded = res.body.data.filter(s => SEED_IDS.includes(s.id))
    // Nearest to Camden -> Clerkenwell -> Waterloo
    expect(seeded.map(s => s.id)).toEqual([900001, 900002, 900003])

    for (const station of seeded) {
      const expectedMeters = Math.round(haversineMeters(homeLat, homeLng, station.lat, station.long))
      expect(station.distanceMeters).toBe(expectedMeters)
      expect(station.walkingMinutes).toBe(walkingMinutesFromMeters(expectedMeters))
    }

    // Verify full response is sorted ascending by distanceMeters
    for (let i = 1; i < res.body.data.length; i++) {
      expect(res.body.data[i]!.distanceMeters!).toBeGreaterThanOrEqual(res.body.data[i - 1]!.distanceMeters!)
    }

    // User B does not see User A's home
    const resB = await userB.client.get<StationsEnvelope>('/api/stations')
    expect(resB.status).toBe(200)
    expect(resB.body.home).toBeNull()
    expect(resB.body.data.every(s => s.distanceMeters === null && s.walkingMinutes === null)).toBe(true)
  })

  it('recalculates distances and sorting after updating or deleting home via favorites API', async () => {
    const createRes = await userA.client.post<Place>('/api/favorites', {
      name: 'Home',
      address: '24 Camden High Street, London',
      lat: 51.5392,
      lng: -0.1424,
      isHome: true,
    })
    expect(createRes.status).toBe(201)

    // Move Home right next to Middle Station (Waterloo)
    const patchRes = await userA.client.patch<Place>(`/api/favorites/${createRes.body.id}`, {
      name: 'New Home',
      address: 'Waterloo Road, London',
      lat: 51.5046,
      lng: -0.1138,
      isHome: true,
    })
    expect(patchRes.status).toBe(200)

    const afterPatch = await userA.client.get<StationsEnvelope>('/api/stations')
    expect(afterPatch.status).toBe(200)
    expect(afterPatch.body.home).toEqual(patchRes.body)

    const seededAfterPatch = afterPatch.body.data.filter(s => SEED_IDS.includes(s.id))
    // Nearest to Waterloo -> Clerkenwell -> Camden
    expect(seededAfterPatch.map(s => s.id)).toEqual([900003, 900002, 900001])
    expect(seededAfterPatch[0]!.distanceMeters).toBeLessThan(50)
    expect(seededAfterPatch[0]!.walkingMinutes).toBe(1)

    // Delete Home -> back to null home and alphabetical order
    const delRes = await userA.client.delete(`/api/favorites/${createRes.body.id}`)
    expect(delRes.status).toBe(204)

    const afterDelete = await userA.client.get<StationsEnvelope>('/api/stations')
    expect(afterDelete.status).toBe(200)
    expect(afterDelete.body.home).toBeNull()
    expect(afterDelete.body.data.filter(s => SEED_IDS.includes(s.id)).map(s => s.id)).toEqual([900002, 900003, 900001])
  })
})
