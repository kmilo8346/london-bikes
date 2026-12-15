import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import type { AddressSuggestion, ResolvedAddress } from '#shared/types/place'
import { usePrisma } from '~~/server/database/client'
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
const TEST_DOMAIN = 'places-test.london-bikes.local'
const TEST_EMAIL = `rider@${TEST_DOMAIN}`

async function createAuthenticatedClient(): Promise<HttpClient> {
  const client = createHttpClient()
  const signupRes = await client.post<{ email: string }>('/api/auth/signup', {
    email: TEST_EMAIL,
    password: VALID_PASSWORD,
  })
  expect(signupRes.status).toBe(201)

  const messages = await waitForMailpitMessages(1, TEST_DOMAIN)
  const full = await getMailpitMessage(messages[0]!.ID)
  const code = extractVerificationCode(full.Text)

  const verifyRes = await client.post('/api/auth/verify-email', { email: TEST_EMAIL, code })
  expect(verifyRes.status).toBe(200)
  return client
}

describe('places API integration', () => {
  const prisma = usePrisma()
  let authClient: HttpClient

  beforeAll(async () => {
    await prisma.user.deleteMany({ where: { email: TEST_EMAIL } })
    await clearMailpitForDomain(TEST_DOMAIN)
    authClient = await createAuthenticatedClient()
  })

  afterAll(async () => {
    await prisma.user.deleteMany({ where: { email: TEST_EMAIL } })
    await clearMailpitForDomain(TEST_DOMAIN)
    await prisma.$disconnect()
  })

  describe('GET /api/places/autocomplete', () => {
    it('rejects unauthenticated requests with 401', async () => {
      const guest = createHttpClient()
      const res = await guest.get<ErrorBody>('/api/places/autocomplete?q=Camden')
      expect(res.status).toBe(401)
      expect(res.body.message).toBe('not_authenticated')
    })

    it('rejects tampered session cookies with 401', async () => {
      const guest = createHttpClient()
      guest.setCookie('session', 'not-a-valid-sealed-cookie')
      const res = await guest.get<ErrorBody>('/api/places/autocomplete?q=Camden')
      expect(res.status).toBe(401)
      expect(res.body.message).toBe('not_authenticated')
    })

    it('returns an empty list when query is shorter than 3 characters', async () => {
      const res = await authClient.get<{ suggestions: AddressSuggestion[] }>('/api/places/autocomplete?q=ab')
      expect(res.status).toBe(200)
      expect(res.body).toEqual({ suggestions: [] })
    })

    it('returns 400 when query exceeds maximum length', async () => {
      const longQuery = 'a'.repeat(201)
      const res = await authClient.get<ErrorBody>(`/api/places/autocomplete?q=${longQuery}`)
      expect(res.status).toBe(400)
      expect(res.body.message).toBe('invalid_query')
    })

    it('returns mapped suggestions for authenticated requests without leaking the API key', async () => {
      const res = await authClient.get<{ suggestions: AddressSuggestion[] }>(
        '/api/places/autocomplete?q=24+Camden+High+Street&lang=es&sessionToken=tok-123',
      )
      expect(res.status).toBe(200)
      expect(res.body).toEqual({
        suggestions: [
          {
            placeId: 'ChIJ72FBJSAbdkgRRPnMMmU609o',
            mainText: '24 Camden High Street',
            secondaryText: 'Londres, Reino Unido',
            description: '24 Camden High Street, Londres, Reino Unido',
          },
        ],
      })
      expect(res.rawText).not.toContain('test-google-places-key')
    })

    it('passes language parameter through to Google Places', async () => {
      const res = await authClient.get<{ suggestions: AddressSuggestion[] }>(
        '/api/places/autocomplete?q=24+Camden+High+Street&lang=en',
      )
      expect(res.status).toBe(200)
      expect(res.body.suggestions[0]?.secondaryText).toBe('London, UK')
    })

    it('returns an empty list when Google returns no suggestions', async () => {
      const res = await authClient.get<{ suggestions: AddressSuggestion[] }>(
        '/api/places/autocomplete?q=no-results',
      )
      expect(res.status).toBe(200)
      expect(res.body).toEqual({ suggestions: [] })
    })

    it('maps upstream Google errors to 502', async () => {
      const res = await authClient.get<ErrorBody>('/api/places/autocomplete?q=upstream-error')
      expect(res.status).toBe(502)
      expect(res.body.message).toBe('google_places_upstream_error')
    })
  })

  describe('GET /api/places/details', () => {
    it('rejects unauthenticated requests with 401', async () => {
      const guest = createHttpClient()
      const res = await guest.get<ErrorBody>('/api/places/details?placeId=ChIJ72FBJSAbdkgRRPnMMmU609o')
      expect(res.status).toBe(401)
      expect(res.body.message).toBe('not_authenticated')
    })

    it('returns 400 when placeId is missing or malformed', async () => {
      const missing = await authClient.get<ErrorBody>('/api/places/details')
      expect(missing.status).toBe(400)
      expect(missing.body.message).toBe('invalid_place_id')

      const traversal = await authClient.get<ErrorBody>('/api/places/details?placeId=../secret')
      expect(traversal.status).toBe(400)
      expect(traversal.body.message).toBe('invalid_place_id')
    })

    it('returns formatted address and coordinates for a valid placeId', async () => {
      const res = await authClient.get<ResolvedAddress>(
        '/api/places/details?placeId=ChIJ72FBJSAbdkgRRPnMMmU609o&lang=en&sessionToken=tok-123',
      )
      expect(res.status).toBe(200)
      expect(res.body).toEqual({
        placeId: 'ChIJ72FBJSAbdkgRRPnMMmU609o',
        address: '24 Camden High St, London NW1 0JH, UK',
        lat: 51.535353,
        lng: -0.1389629,
      })
      expect(res.rawText).not.toContain('test-google-places-key')
    })

    it('maps Google 404 to 404 place_not_found', async () => {
      const res = await authClient.get<ErrorBody>('/api/places/details?placeId=ChIJNotFound')
      expect(res.status).toBe(404)
      expect(res.body.message).toBe('place_not_found')
    })

    it('maps upstream errors and invalid payloads to 502', async () => {
      const upstream = await authClient.get<ErrorBody>('/api/places/details?placeId=ChIJUpstreamError')
      expect(upstream.status).toBe(502)
      expect(upstream.body.message).toBe('google_places_upstream_error')

      const invalid = await authClient.get<ErrorBody>('/api/places/details?placeId=ChIJInvalidPayload')
      expect(invalid.status).toBe(502)
      expect(invalid.body.message).toBe('google_places_invalid_response')
    })
  })
})
