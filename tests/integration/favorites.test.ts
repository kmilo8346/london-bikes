import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import type { FavoritesEnvelope, Place } from '#shared/types/place'
import { usePrisma } from '~~/server/database/client'
import { findUserHome } from '~~/server/services/favorites'
import { createHttpClient, type HttpClient } from './helpers/http'
import {
  clearMailpitForDomain,
  extractVerificationCode,
  getMailpitMessage,
  waitForMailpitMessages,
} from './helpers/mailpit'

interface ErrorBody {
  statusCode?: number
  message?: string
}

const VALID_PASSWORD = 'Password123!'
const TEST_DOMAIN = 'favorites-test.london-bikes.local'
const USER_A_DOMAIN = `alice.${TEST_DOMAIN}`
const USER_B_DOMAIN = `bob.${TEST_DOMAIN}`
const USER_A_EMAIL = `rider@${USER_A_DOMAIN}`
const USER_B_EMAIL = `rider@${USER_B_DOMAIN}`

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

describe('favorites API integration', () => {
  const prisma = usePrisma()
  let userA: { client: HttpClient; userId: string }
  let userB: { client: HttpClient; userId: string }

  beforeAll(async () => {
    await prisma.user.deleteMany({ where: { email: { in: [USER_A_EMAIL, USER_B_EMAIL] } } })
    await clearMailpitForDomain(USER_A_DOMAIN)
    await clearMailpitForDomain(USER_B_DOMAIN)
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
    await clearMailpitForDomain(USER_A_DOMAIN)
    await clearMailpitForDomain(USER_B_DOMAIN)
    await prisma.$disconnect()
  })

  describe('authentication', () => {
    it('rejects unauthenticated requests to all favorites endpoints with 401', async () => {
      const guest = createHttpClient()

      const listRes = await guest.get<ErrorBody>('/api/favorites')
      expect(listRes.status).toBe(401)
      expect(listRes.body.message).toBe('not_authenticated')

      const createRes = await guest.post<ErrorBody>('/api/favorites', {
        name: 'Work',
        address: '10 Finsbury Square, London',
        lat: 51.5215,
        lng: -0.0856,
        isHome: false,
      })
      expect(createRes.status).toBe(401)
      expect(createRes.body.message).toBe('not_authenticated')

      const updateRes = await guest.patch<ErrorBody>('/api/favorites/non-existent', {
        name: 'Work',
        address: '10 Finsbury Square, London',
        lat: 51.5215,
        lng: -0.0856,
        isHome: false,
      })
      expect(updateRes.status).toBe(401)
      expect(updateRes.body.message).toBe('not_authenticated')

      const deleteRes = await guest.delete<ErrorBody>('/api/favorites/non-existent')
      expect(deleteRes.status).toBe(401)
      expect(deleteRes.body.message).toBe('not_authenticated')
    })

    it('rejects tampered session cookies with 401', async () => {
      const guest = createHttpClient()
      guest.setCookie('session', 'tampered-cookie-value')
      const res = await guest.get<ErrorBody>('/api/favorites')
      expect(res.status).toBe(401)
      expect(res.body.message).toBe('not_authenticated')
    })
  })

  describe('POST /api/favorites', () => {
    it('creates a favorite and trims name and address', async () => {
      const res = await userA.client.post<Place>('/api/favorites', {
        name: '  Office  ',
        address: '  10 Finsbury Square, London  ',
        lat: 51.5215,
        lng: -0.0856,
        isHome: false,
      })

      expect(res.status).toBe(201)
      expect(res.body).toMatchObject({
        name: 'Office',
        address: '10 Finsbury Square, London',
        lat: 51.5215,
        lng: -0.0856,
        isHome: false,
      })
      expect(typeof res.body.id).toBe('string')
      expect(res.body.id.length).toBeGreaterThan(0)
    })

    it('defaults isHome to false when omitted', async () => {
      const res = await userA.client.post<Place>('/api/favorites', {
        name: 'Gym',
        address: '80 Goswell Road, London',
        lat: 51.5246,
        lng: -0.0984,
      })

      expect(res.status).toBe(201)
      expect(res.body.isHome).toBe(false)
    })

    it('validates payload fields and returns 400 on invalid inputs', async () => {
      const badName = await userA.client.post<ErrorBody>('/api/favorites', {
        name: '   ',
        address: '24 Camden High St, London',
        lat: 51.539,
        lng: -0.1426,
      })
      expect(badName.status).toBe(400)
      expect(badName.body.message).toBe('invalid_name')

      const badAddress = await userA.client.post<ErrorBody>('/api/favorites', {
        name: 'Home',
        address: '',
        lat: 51.539,
        lng: -0.1426,
      })
      expect(badAddress.status).toBe(400)
      expect(badAddress.body.message).toBe('invalid_address')

      const badCoords = await userA.client.post<ErrorBody>('/api/favorites', {
        name: 'Home',
        address: '24 Camden High St, London',
        lat: 999,
        lng: -0.1426,
      })
      expect(badCoords.status).toBe(400)
      expect(badCoords.body.message).toBe('invalid_coordinates')

      const badIsHome = await userA.client.post<ErrorBody>('/api/favorites', {
        name: 'Home',
        address: '24 Camden High St, London',
        lat: 51.539,
        lng: -0.1426,
        isHome: 'yes',
      })
      expect(badIsHome.status).toBe(400)
      expect(badIsHome.body.message).toBe('invalid_is_home')
    })

    it('unsets previous home for the same user when creating a new home without affecting other users', async () => {
      const userBHome = await userB.client.post<Place>('/api/favorites', {
        name: 'Bob Home',
        address: '1 Baker St, London',
        lat: 51.5237,
        lng: -0.1585,
        isHome: true,
      })
      expect(userBHome.status).toBe(201)

      const firstHome = await userA.client.post<Place>('/api/favorites', {
        name: 'Old Home',
        address: '24 Camden High St, London',
        lat: 51.539,
        lng: -0.1426,
        isHome: true,
      })
      expect(firstHome.status).toBe(201)

      const secondHome = await userA.client.post<Place>('/api/favorites', {
        name: 'New Home',
        address: '50 Regent St, London',
        lat: 51.5101,
        lng: -0.1342,
        isHome: true,
      })
      expect(secondHome.status).toBe(201)

      const listA = await userA.client.get<FavoritesEnvelope>('/api/favorites')
      expect(listA.status).toBe(200)
      expect(listA.body.data.map(p => ({ id: p.id, isHome: p.isHome }))).toEqual([
        { id: secondHome.body.id, isHome: true },
        { id: firstHome.body.id, isHome: false },
      ])

      const listB = await userB.client.get<FavoritesEnvelope>('/api/favorites')
      expect(listB.body.data[0]?.isHome).toBe(true)
    })
  })

  describe('GET /api/favorites (pagination & isolation)', () => {
    it('returns an empty envelope when user has no favorites', async () => {
      const res = await userA.client.get<FavoritesEnvelope>('/api/favorites')
      expect(res.status).toBe(200)
      expect(res.body).toEqual({
        data: [],
        metaData: {
          limit: 10,
          hasMore: false,
          nextCursor: null,
        },
      })
    })

    it('paginates newest-first across multiple pages with cursor envelope and isolates users', async () => {
      // Seed 12 favorites for userA with deterministic timestamps and 2 for userB
      const baseTime = new Date('2026-12-01T10:00:00.000Z').getTime()
      const seededIds: string[] = []
      for (let i = 1; i <= 12; i++) {
        const row = await prisma.favorite.create({
          data: {
            userId: userA.userId,
            name: `Place ${i}`,
            address: `${i} London Rd, London`,
            lat: 51.5 + i * 0.001,
            long: -0.1 - i * 0.001,
            isHome: i === 1,
            createdAt: new Date(baseTime + i * 1000),
          },
        })
        seededIds.push(row.id)
      }

      await prisma.favorite.create({
        data: {
          userId: userB.userId,
          name: 'Bob Secret Place',
          address: '99 Private Lane, London',
          lat: 51.51,
          long: -0.12,
          isHome: false,
        },
      })

      const expectedNewestFirst = [...seededIds].reverse()

      // Page 1 (limit=5)
      const page1 = await userA.client.get<FavoritesEnvelope>('/api/favorites?limit=5')
      expect(page1.status).toBe(200)
      expect(page1.body.data.map(p => p.id)).toEqual(expectedNewestFirst.slice(0, 5))
      expect(page1.body.metaData.limit).toBe(5)
      expect(page1.body.metaData.hasMore).toBe(true)
      expect(page1.body.metaData.nextCursor).toBeTruthy()

      // Page 2 (limit=5)
      const page2 = await userA.client.get<FavoritesEnvelope>(
        `/api/favorites?limit=5&cursor=${encodeURIComponent(page1.body.metaData.nextCursor!)}`,
      )
      expect(page2.status).toBe(200)
      expect(page2.body.data.map(p => p.id)).toEqual(expectedNewestFirst.slice(5, 10))
      expect(page2.body.metaData.hasMore).toBe(true)
      expect(page2.body.metaData.nextCursor).toBeTruthy()

      // Page 3 (remaining 2)
      const page3 = await userA.client.get<FavoritesEnvelope>(
        `/api/favorites?limit=5&cursor=${encodeURIComponent(page2.body.metaData.nextCursor!)}`,
      )
      expect(page3.status).toBe(200)
      expect(page3.body.data.map(p => p.id)).toEqual(expectedNewestFirst.slice(10, 12))
      expect(page3.body.metaData.hasMore).toBe(false)
      expect(page3.body.metaData.nextCursor).toBeNull()

      // Confirm userB's item never leaked into userA's pages
      const allIds = [...page1.body.data, ...page2.body.data, ...page3.body.data].map(p => p.id)
      expect(new Set(allIds).size).toBe(12)
    })

    it('rejects invalid limit or cursor with 400', async () => {
      const zeroLimit = await userA.client.get<ErrorBody>('/api/favorites?limit=0')
      expect(zeroLimit.status).toBe(400)
      expect(zeroLimit.body.message).toBe('invalid_limit')

      const hugeLimit = await userA.client.get<ErrorBody>('/api/favorites?limit=51')
      expect(hugeLimit.status).toBe(400)
      expect(hugeLimit.body.message).toBe('invalid_limit')

      const badLimit = await userA.client.get<ErrorBody>('/api/favorites?limit=abc')
      expect(badLimit.status).toBe(400)
      expect(badLimit.body.message).toBe('invalid_limit')

      const badCursor = await userA.client.get<ErrorBody>('/api/favorites?cursor=not-valid-base64-json')
      expect(badCursor.status).toBe(400)
      expect(badCursor.body.message).toBe('invalid_cursor')
    })
  })

  describe('PATCH /api/favorites/:id', () => {
    it('updates an existing favorite and switches isHome cleanly', async () => {
      const home = await userA.client.post<Place>('/api/favorites', {
        name: 'Home 1',
        address: '24 Camden High St, London',
        lat: 51.539,
        lng: -0.1426,
        isHome: true,
      })
      const work = await userA.client.post<Place>('/api/favorites', {
        name: 'Work',
        address: '10 Finsbury Square, London',
        lat: 51.5215,
        lng: -0.0856,
        isHome: false,
      })

      const updateRes = await userA.client.patch<Place>(`/api/favorites/${work.body.id}`, {
        name: 'New Home Studio',
        address: '12 Finsbury Square, London',
        lat: 51.522,
        lng: -0.086,
        isHome: true,
      })
      expect(updateRes.status).toBe(200)
      expect(updateRes.body).toEqual({
        id: work.body.id,
        name: 'New Home Studio',
        address: '12 Finsbury Square, London',
        lat: 51.522,
        lng: -0.086,
        isHome: true,
      })

      const listRes = await userA.client.get<FavoritesEnvelope>('/api/favorites')
      const previousHome = listRes.body.data.find(item => item.id === home.body.id)
      expect(previousHome?.isHome).toBe(false)
    })

    it('returns 404 when updating a non-existent or another user favorite', async () => {
      const userBFav = await userB.client.post<Place>('/api/favorites', {
        name: 'Bob Place',
        address: '1 Baker St, London',
        lat: 51.5237,
        lng: -0.1585,
      })

      const missingRes = await userA.client.patch<ErrorBody>('/api/favorites/does-not-exist', {
        name: 'Updated',
        address: '1 Baker St, London',
        lat: 51.5237,
        lng: -0.1585,
      })
      expect(missingRes.status).toBe(404)
      expect(missingRes.body.message).toBe('favorite_not_found')

      const foreignRes = await userA.client.patch<ErrorBody>(`/api/favorites/${userBFav.body.id}`, {
        name: 'Hijacked',
        address: '1 Baker St, London',
        lat: 51.5237,
        lng: -0.1585,
      })
      expect(foreignRes.status).toBe(404)
      expect(foreignRes.body.message).toBe('favorite_not_found')
    })
  })

  describe('DELETE /api/favorites/:id', () => {
    it('deletes the user favorite and returns 204', async () => {
      const created = await userA.client.post<Place>('/api/favorites', {
        name: 'Gym',
        address: '80 Goswell Road, London',
        lat: 51.5246,
        lng: -0.0984,
      })

      const delRes = await userA.client.delete(`/api/favorites/${created.body.id}`)
      expect(delRes.status).toBe(204)

      const listRes = await userA.client.get<FavoritesEnvelope>('/api/favorites')
      expect(listRes.body.data).toEqual([])
    })

    it('returns 404 when deleting a non-existent or another user favorite', async () => {
      const userBFav = await userB.client.post<Place>('/api/favorites', {
        name: 'Bob Place',
        address: '1 Baker St, London',
        lat: 51.5237,
        lng: -0.1585,
      })

      const missingRes = await userA.client.delete<ErrorBody>('/api/favorites/does-not-exist')
      expect(missingRes.status).toBe(404)
      expect(missingRes.body.message).toBe('favorite_not_found')

      const foreignRes = await userA.client.delete<ErrorBody>(`/api/favorites/${userBFav.body.id}`)
      expect(foreignRes.status).toBe(404)
      expect(foreignRes.body.message).toBe('favorite_not_found')

      const listB = await userB.client.get<FavoritesEnvelope>('/api/favorites')
      expect(listB.body.data).toHaveLength(1)
    })
  })

  describe('findUserHome backend helper', () => {
    it('resolves the user home favorite or null when unset/deleted', async () => {
      expect(await findUserHome(userA.userId)).toBeNull()

      const home1 = await userA.client.post<Place>('/api/favorites', {
        name: 'Casa Camden',
        address: '24 Camden High St, London',
        lat: 51.539,
        lng: -0.1426,
        isHome: true,
      })
      expect(await findUserHome(userA.userId)).toEqual(home1.body)

      const home2 = await userA.client.post<Place>('/api/favorites', {
        name: 'Casa Soho',
        address: '50 Regent St, London',
        lat: 51.5101,
        lng: -0.1342,
        isHome: true,
      })
      expect(await findUserHome(userA.userId)).toEqual(home2.body)

      await userA.client.patch(`/api/favorites/${home2.body.id}`, {
        name: 'Soho Flat',
        address: '50 Regent St, London',
        lat: 51.5101,
        lng: -0.1342,
        isHome: false,
      })
      expect(await findUserHome(userA.userId)).toBeNull()

      await userA.client.patch(`/api/favorites/${home1.body.id}`, {
        name: 'Casa Camden',
        address: '24 Camden High St, London',
        lat: 51.539,
        lng: -0.1426,
        isHome: true,
      })
      expect((await findUserHome(userA.userId))?.id).toBe(home1.body.id)

      await userA.client.delete(`/api/favorites/${home1.body.id}`)
      expect(await findUserHome(userA.userId)).toBeNull()
    })
  })
})
