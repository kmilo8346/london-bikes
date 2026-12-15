import type { AddressSuggestion, ResolvedAddress } from '#shared/types/place'

const DEFAULT_PLACES_API_BASE = 'https://places.googleapis.com/v1'
const LONDON_CENTER = { latitude: 51.5074, longitude: -0.1278 }
const LONDON_BIAS_RADIUS_METERS = 30_000
const REQUEST_TIMEOUT_MS = 10_000
const PLACE_ID_PATTERN = /^[A-Za-z0-9_-]{1,256}$/

function getPlacesApiBase(): string {
  return (process.env.GOOGLE_PLACES_API_BASE?.trim() || DEFAULT_PLACES_API_BASE).replace(/\/+$/, '')
}

export class GooglePlacesError extends Error {
  statusCode: number

  constructor(statusCode: number, message: string) {
    super(message)
    this.name = 'GooglePlacesError'
    this.statusCode = statusCode
  }
}

export interface PlacesRequestOptions {
  sessionToken?: string
  languageCode?: string
}

interface GoogleAutocompleteResponse {
  suggestions?: Array<{
    placePrediction?: {
      placeId?: string
      text?: { text?: string }
      structuredFormat?: {
        mainText?: { text?: string }
        secondaryText?: { text?: string }
      }
    }
  }>
}

interface GooglePlaceDetailsResponse {
  id?: string
  formattedAddress?: string
  location?: {
    latitude?: number
    longitude?: number
  }
}

function getApiKey(): string {
  const apiKey = process.env.GOOGLE_MAPS_API_KEY?.trim()
  if (!apiKey) {
    throw new GooglePlacesError(503, 'google_places_not_configured')
  }
  return apiKey
}

export async function autocompletePlaces(
  input: string,
  options: PlacesRequestOptions = {},
): Promise<AddressSuggestion[]> {
  const apiKey = getApiKey()

  const body: Record<string, unknown> = {
    input,
    includedRegionCodes: ['gb'],
    locationBias: {
      circle: {
        center: LONDON_CENTER,
        radius: LONDON_BIAS_RADIUS_METERS,
      },
    },
  }

  if (options.languageCode) {
    body.languageCode = options.languageCode
  }
  if (options.sessionToken) {
    body.sessionToken = options.sessionToken
  }

  let res: Response
  try {
    res = await fetch(`${getPlacesApiBase()}/places:autocomplete`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Goog-Api-Key': apiKey,
      },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    })
  } catch {
    throw new GooglePlacesError(502, 'google_places_unreachable')
  }

  if (!res.ok) {
    throw new GooglePlacesError(502, 'google_places_upstream_error')
  }

  const data = (await res.json()) as GoogleAutocompleteResponse
  if (!Array.isArray(data.suggestions)) return []

  const results: AddressSuggestion[] = []
  for (const item of data.suggestions) {
    const prediction = item.placePrediction
    if (!prediction?.placeId) continue

    const description = prediction.text?.text?.trim() ?? ''
    const mainText = prediction.structuredFormat?.mainText?.text?.trim() || description
    if (!mainText) continue

    results.push({
      placeId: prediction.placeId,
      mainText,
      secondaryText: prediction.structuredFormat?.secondaryText?.text?.trim() ?? '',
      description: description || mainText,
    })
  }

  return results
}

export async function getPlaceDetails(
  placeId: string,
  options: PlacesRequestOptions = {},
): Promise<ResolvedAddress> {
  if (!PLACE_ID_PATTERN.test(placeId)) {
    throw new GooglePlacesError(400, 'invalid_place_id')
  }

  const apiKey = getApiKey()

  const params = new URLSearchParams()
  if (options.languageCode) {
    params.set('languageCode', options.languageCode)
  }
  if (options.sessionToken) {
    params.set('sessionToken', options.sessionToken)
  }

  const query = params.toString()
  const url = `${getPlacesApiBase()}/places/${encodeURIComponent(placeId)}${query ? `?${query}` : ''}`

  let res: Response
  try {
    res = await fetch(url, {
      method: 'GET',
      headers: {
        'X-Goog-Api-Key': apiKey,
        'X-Goog-FieldMask': 'id,formattedAddress,location',
      },
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    })
  } catch {
    throw new GooglePlacesError(502, 'google_places_unreachable')
  }

  if (res.status === 404) {
    throw new GooglePlacesError(404, 'place_not_found')
  }
  if (!res.ok) {
    throw new GooglePlacesError(502, 'google_places_upstream_error')
  }

  const data = (await res.json()) as GooglePlaceDetailsResponse
  const address = data.formattedAddress?.trim()
  const lat = data.location?.latitude
  const lng = data.location?.longitude

  if (!address || typeof lat !== 'number' || typeof lng !== 'number' || !Number.isFinite(lat) || !Number.isFinite(lng)) {
    throw new GooglePlacesError(502, 'google_places_invalid_response')
  }

  return {
    placeId: data.id || placeId,
    address,
    lat,
    lng,
  }
}
