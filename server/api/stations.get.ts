import { usePrisma } from '../database/client'
import type { Station, StationsEnvelope } from '#shared/types/station'

// Public endpoint: every station with its latest known availability, no
// pagination — the client filters locally by map bounds and search text.
export default defineEventHandler(async (): Promise<StationsEnvelope> => {
  const rows = await usePrisma().station.findMany({ orderBy: { name: 'asc' } })
  const data: Station[] = rows.map((s) => ({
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
  }))
  return { data, metaData: { totalCount: data.length } }
})
