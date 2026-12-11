// || (not ??) so an empty override in .env also falls back to the default.
const TFL_FEED_URL = process.env.TFL_FEED_URL || 'https://api.tfl.gov.uk/BikePoint'

export interface ParsedStation {
  id: number
  terminalName: string
  name: string
  lat: number
  long: number
  nbDocks: number
  installed: boolean
  temporary: boolean
  locked: boolean
  nbBikes: number
  nbStandardBikes: number
  nbEBikes: number
  nbEmptyDocks: number
  // When this station's data last changed at the source. Null if the feed
  // omits it; callers fall back to the fetch time.
  dataUpdatedAt: Date | null
}

export interface FeedResponse {
  fetchedAt: Date
  stations: ParsedStation[]
}

export async function fetchStations(): Promise<FeedResponse> {
  // Hard bound on sync duration: it must stay well under the 45s lock lease
  // so a slow or hung feed can never outlive its own lock.
  const res = await fetch(TFL_FEED_URL, { signal: AbortSignal.timeout(30_000) })
  if (!res.ok) {
    throw new Error(`TfL BikePoint responded ${res.status} ${res.statusText}`)
  }
  return { fetchedAt: new Date(), stations: parseStations(await res.text()) }
}

interface BikePointProperty {
  key: string
  value: string
  modified?: string
}

interface BikePointPlace {
  id?: string
  commonName?: string
  lat?: number
  lon?: number
  additionalProperties?: BikePointProperty[]
}

export function parseStations(body: string): ParsedStation[] {
  const places = JSON.parse(body) as BikePointPlace[]
  if (!Array.isArray(places)) return []
  return places
    .map(parsePlace)
    .filter((s): s is ParsedStation => s !== null)
}

function parsePlace(place: BikePointPlace): ParsedStation | null {
  const id = Number(place.id?.replace(/^BikePoints_/, ''))
  if (!Number.isFinite(id) || !place.commonName) return null

  const props = new Map((place.additionalProperties ?? []).map((p) => [p.key, p]))
  const get = (key: string) => props.get(key)?.value ?? ''

  // Every property carries the same per-station `modified`; max() is just a
  // defensive pick in case they ever diverge.
  const modified = [...props.values()]
    .map((p) => p.modified && Date.parse(p.modified))
    .filter((t): t is number => Number.isFinite(t))

  return {
    id,
    terminalName: get('TerminalName'),
    name: place.commonName,
    lat: Number(place.lat),
    long: Number(place.lon),
    nbDocks: Number(get('NbDocks')),
    installed: get('Installed') === 'true',
    temporary: get('Temporary') === 'true',
    locked: get('Locked') === 'true',
    nbBikes: Number(get('NbBikes')),
    nbStandardBikes: Number(get('NbStandardBikes')),
    nbEBikes: Number(get('NbEBikes')),
    nbEmptyDocks: Number(get('NbEmptyDocks')),
    dataUpdatedAt: modified.length ? new Date(Math.max(...modified)) : null,
  }
}
