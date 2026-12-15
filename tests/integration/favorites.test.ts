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

    it('normalizes home name to Home and allows omitting name when isHome is true', async () => {
      const res = await userA.client.post<Place>('/api/favorites', {
        address: '24 Camden High St, London',
        lat: 51.539,
        lng: -0.1426,
        isHome: true,
      })

      expect(res.status).toBe(201)
      expect(res.body).toMatchObject({
        name: 'Home',
        address: '24 Camden High St, London',
        lat: 51.539,
        lng: -0.1426,
        isHome: true,
      })
    })

    it('replaces existing home in place for the same user without affecting other users', async () => {
      const userBHome = await userB.client.post<Place>('/api/favorites', {
        name: 'Bob Home',
        address: '1 Baker St, London',
        lat: 51.5237,
        lng: -0.1585,
        isHome: true,
      })
      expect(userBHome.status).toBe(201)
      expect(userBHome.body.name).toBe('Home')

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
      expect(secondHome.status).toBe(200)
      expect(secondHome.body.id).toBe(firstHome.body.id)
      expect(secondHome.body.name).toBe('Home')
      expect(secondHome.body.address).toBe('50 Regent St, London')

      const listA = await userA.client.get<FavoritesEnvelope>('/api/favorites')
      expect(listA.status).toBe(200)
      expect(listA.body.home).toEqual(secondHome.body)
      expect(listA.body.data).toEqual([])

      const listB = await userB.client.get<FavoritesEnvelope>('/api/favorites')
      expect(listB.body.home).toMatchObject({ id: userBHome.body.id, isHome: true, name: 'Home' })
      expect(listB.body.data).toEqual([])
    })
  })

  describe('GET /api/favorites (pagination & isolation)', () => {
    it('returns an empty envelope when user has no favorites', async () => {
      const res = await userA.client.get<FavoritesEnvelope>('/api/favorites')
      expect(res.status).toBe(200)
      expect(res.body).toEqual({
        home: null,
        data: [],
        metaData: {
          limit: 10,
          hasMore: false,
          nextCursor: null,
        },
      })
    })

    it('returns home separately and paginates non-home favorites newest-first across pages', async () => {
      // Seed 1 oldest home + 12 regular favorites for userA with deterministic timestamps
      const baseTime = new Date('2026-12-01T10:00:00.000Z').getTime()
      const homeRow = await prisma.favorite.create({
        data: {
          userId: userA.userId,
          name: 'Home',
          address: '1 Oldest Home Rd, London',
          lat: 51.5,
          long: -0.1,
          isHome: true,
          createdAt: new Date(baseTime),
        },
      })

      const seededIds: string[] = []
      for (let i = 1; i <= 12; i++) {
        const row = await prisma.favorite.create({
          data: {
            userId: userA.userId,
            name: `Place ${i}`,
            address: `${i} London Rd, London`,
            lat: 51.5 + i * 0.001,
            long: -0.1 - i * 0.001,
            isHome: false,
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

      // Page 1 (limit=5) — home is always returned even though it is the oldest row
      const page1 = await userA.client.get<FavoritesEnvelope>('/api/favorites?limit=5')
      expect(page1.status).toBe(200)
      expect(page1.body.home?.id).toBe(homeRow.id)
      expect(page1.body.data.map(p => p.id)).toEqual(expectedNewestFirst.slice(0, 5))
      expect(page1.body.metaData.limit).toBe(5)
      expect(page1.body.metaData.hasMore).toBe(true)
      expect(page1.body.metaData.nextCursor).toBeTruthy()

      // Page 2 (limit=5)
      const page2 = await userA.client.get<FavoritesEnvelope>(
        `/api/favorites?limit=5&cursor=${encodeURIComponent(page1.body.metaData.nextCursor!)}`,
      )
      expect(page2.status).toBe(200)
      expect(page2.body.home?.id).toBe(homeRow.id)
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

      // Confirm userB's item never leaked and home is never duplicated inside data
      const allIds = [...page1.body.data, ...page2.body.data, ...page3.body.data].map(p => p.id)
      expect(new Set(allIds).size).toBe(12)
      expect(allIds).not.toContain(homeRow.id)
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
    it('updates a regular favorite and updates home while keeping canonical Home name', async () => {
      const home = await userA.client.post<Place>('/api/favorites', {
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

      const updatedWork = await userA.client.patch<Place>(`/api/favorites/${work.body.id}`, {
        name: 'New Office',
        address: '12 Finsbury Square, London',
        lat: 51.522,
        lng: -0.086,
        isHome: false,
      })
      expect(updatedWork.status).toBe(200)
      expect(updatedWork.body).toEqual({
        id: work.body.id,
        name: 'New Office',
        address: '12 Finsbury Square, London',
        lat: 51.522,
        lng: -0.086,
        isHome: false,
      })

      const updatedHome = await userA.client.patch<Place>(`/api/favorites/${home.body.id}`, {
        name: 'Custom Name Ignored',
        address: '50 Regent St, London',
        lat: 51.5101,
        lng: -0.1342,
        isHome: true,
      })
      expect(updatedHome.status).toBe(200)
      expect(updatedHome.body).toEqual({
        id: home.body.id,
        name: 'Home',
        address: '50 Regent St, London',
        lat: 51.5101,
        lng: -0.1342,
        isHome: true,
      })
    })

    it('rejects changing isHome status on PATCH with 400', async () => {
      const home = await userA.client.post<Place>('/api/favorites', {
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

      const promoteWork = await userA.client.patch<ErrorBody>(`/api/favorites/${work.body.id}`, {
        address: '10 Finsbury Square, London',
        lat: 51.5215,
        lng: -0.0856,
        isHome: true,
      })
      expect(promoteWork.status).toBe(400)
      expect(promoteWork.body.message).toBe('cannot_change_home_status')

      const demoteHome = await userA.client.patch<ErrorBody>(`/api/favorites/${home.body.id}`, {
        name: 'Old Home',
        address: '24 Camden High St, London',
        lat: 51.539,
        lng: -0.1426,
        isHome: false,
      })
      expect(demoteHome.status).toBe(400)
      expect(demoteHome.body.message).toBe('cannot_change_home_status')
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

    it('deletes the user home and sets home to null in the list envelope', async () => {
      const home = await userA.client.post<Place>('/api/favorites', {
        address: '24 Camden High St, London',
        lat: 51.539,
        lng: -0.1426,
        isHome: true,
      })

      const delRes = await userA.client.delete(`/api/favorites/${home.body.id}`)
      expect(delRes.status).toBe(204)

      const listRes = await userA.client.get<FavoritesEnvelope>('/api/favorites')
      expect(listRes.body.home).toBeNull()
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
        address: '24 Camden High St, London',
        lat: 51.539,
        lng: -0.1426,
        isHome: true,
      })
      expect(await findUserHome(userA.userId)).toEqual(home1.body)

      const home2 = await userA.client.post<Place>('/api/favorites', {
        address: '50 Regent St, London',
        lat: 51.5101,
        lng: -0.1342,
        isHome: true,
      })
      expect(home2.body.id).toBe(home1.body.id)
      expect(await findUserHome(userA.userId)).toEqual(home2.body)

      await userA.client.delete(`/api/favorites/${home2.body.id}`)
      expect(await findUserHome(userA.userId)).toBeNull()
    })
  })
})
