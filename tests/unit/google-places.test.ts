import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  autocompletePlaces,
  getPlaceDetails,
  GooglePlacesError,
} from '~~/server/services/google-places'

const ORIGINAL_API_KEY = process.env.GOOGLE_MAPS_API_KEY
const ORIGINAL_API_BASE = process.env.GOOGLE_PLACES_API_BASE
const ORIGINAL_FETCH = globalThis.fetch

beforeEach(() => {
  process.env.GOOGLE_MAPS_API_KEY = 'test-google-key'
  delete process.env.GOOGLE_PLACES_API_BASE
})

afterEach(() => {
  if (ORIGINAL_API_KEY === undefined) {
    delete process.env.GOOGLE_MAPS_API_KEY
  } else {
    process.env.GOOGLE_MAPS_API_KEY = ORIGINAL_API_KEY
  }
  if (ORIGINAL_API_BASE === undefined) {
    delete process.env.GOOGLE_PLACES_API_BASE
  } else {
    process.env.GOOGLE_PLACES_API_BASE = ORIGINAL_API_BASE
  }
  globalThis.fetch = ORIGINAL_FETCH
  vi.restoreAllMocks()
})

describe('autocompletePlaces', () => {
  it('calls Places API (New) with London bias and maps suggestions', async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      new Response(
        JSON.stringify({
          suggestions: [
            {
              placePrediction: {
                placeId: 'ChIJ72FBJSAbdkgRRPnMMmU609o',
                text: { text: '24 Camden High Street, Londres, Reino Unido' },
                structuredFormat: {
                  mainText: { text: '24 Camden High Street' },
                  secondaryText: { text: 'Londres, Reino Unido' },
                },
              },
            },
            {
              queryPrediction: { text: { text: 'ignored query prediction' } },
            },
          ],
        }),
        { status: 200 },
      ),
    )
    globalThis.fetch = fetchMock as typeof fetch

    const results = await autocompletePlaces('24 Camden High Street', {
      sessionToken: 'tok-123',
      languageCode: 'es',
    })

    expect(results).toEqual([
      {
        placeId: 'ChIJ72FBJSAbdkgRRPnMMmU609o',
        mainText: '24 Camden High Street',
        secondaryText: 'Londres, Reino Unido',
        description: '24 Camden High Street, Londres, Reino Unido',
      },
    ])

    expect(fetchMock).toHaveBeenCalledTimes(1)
    const [url, init] = fetchMock.mock.calls[0]!
    expect(url).toBe('https://places.googleapis.com/v1/places:autocomplete')
    expect(init.method).toBe('POST')
    expect(init.headers['X-Goog-Api-Key']).toBe('test-google-key')
    expect(JSON.parse(init.body)).toMatchObject({
      input: '24 Camden High Street',
      includedRegionCodes: ['gb'],
      languageCode: 'es',
      sessionToken: 'tok-123',
      locationBias: {
        circle: {
          center: { latitude: 51.5074, longitude: -0.1278 },
          radius: 30_000,
        },
      },
    })
  })

  it('returns an empty array when suggestions are missing', async () => {
    globalThis.fetch = vi.fn().mockResolvedValue(new Response('{}', { status: 200 })) as typeof fetch
    expect(await autocompletePlaces('zzzzzz')).toEqual([])
  })

  it('throws 503 when GOOGLE_MAPS_API_KEY is not configured', async () => {
    delete process.env.GOOGLE_MAPS_API_KEY
    await expect(autocompletePlaces('Camden')).rejects.toMatchObject({
      name: 'GooglePlacesError',
      statusCode: 503,
      message: 'google_places_not_configured',
    })
  })

  it('throws 502 when Google responds with an error status', async () => {
    globalThis.fetch = vi.fn().mockResolvedValue(new Response('forbidden', { status: 403 })) as typeof fetch
    await expect(autocompletePlaces('Camden')).rejects.toMatchObject({
      name: 'GooglePlacesError',
      statusCode: 502,
      message: 'google_places_upstream_error',
    })
  })
})

describe('getPlaceDetails', () => {
  it('fetches formattedAddress and coordinates with field mask', async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      new Response(
        JSON.stringify({
          id: 'ChIJ72FBJSAbdkgRRPnMMmU609o',
          formattedAddress: '24 Camden High St, London NW1 0JH, UK',
          location: { latitude: 51.535353, longitude: -0.1389629 },
        }),
        { status: 200 },
      ),
    )
    globalThis.fetch = fetchMock as typeof fetch

    const resolved = await getPlaceDetails('ChIJ72FBJSAbdkgRRPnMMmU609o', {
      sessionToken: 'tok-123',
      languageCode: 'en',
    })

    expect(resolved).toEqual({
      placeId: 'ChIJ72FBJSAbdkgRRPnMMmU609o',
      address: '24 Camden High St, London NW1 0JH, UK',
      lat: 51.535353,
      lng: -0.1389629,
    })

    const [url, init] = fetchMock.mock.calls[0]!
    expect(url).toBe(
      'https://places.googleapis.com/v1/places/ChIJ72FBJSAbdkgRRPnMMmU609o?languageCode=en&sessionToken=tok-123',
    )
    expect(init.method).toBe('GET')
    expect(init.headers['X-Goog-Api-Key']).toBe('test-google-key')
    expect(init.headers['X-Goog-FieldMask']).toBe('id,formattedAddress,location')
  })

  it('rejects malformed place IDs with 400 before calling Google', async () => {
    const fetchMock = vi.fn()
    globalThis.fetch = fetchMock as typeof fetch

    await expect(getPlaceDetails('../secret')).rejects.toBeInstanceOf(GooglePlacesError)
    await expect(getPlaceDetails('../secret')).rejects.toMatchObject({
      statusCode: 400,
      message: 'invalid_place_id',
    })
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('throws 404 when Google returns 404', async () => {
    globalThis.fetch = vi.fn().mockResolvedValue(new Response('not found', { status: 404 })) as typeof fetch
    await expect(getPlaceDetails('ChIJMissing')).rejects.toMatchObject({
      statusCode: 404,
      message: 'place_not_found',
    })
  })
})
