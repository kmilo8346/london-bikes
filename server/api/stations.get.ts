import { haversineMeters, walkingMinutesFromMeters } from '#shared/distance'
import type { Station, StationsEnvelope } from '#shared/types/station'
import { usePrisma } from '../database/client'
import { findUserHome } from '../services/favorites'
import { getSessionUser } from '../utils/auth'

// Public endpoint with optional auth: returns every station with its latest
// availability. When the caller is signed in and has a saved Home place, each
// station includes straight-line distance and walking time from Home and the
// list is sorted nearest-first.
export default defineEventHandler(async (event): Promise<StationsEnvelope> => {
  const user = await getSessionUser(event)

  const [rows, home] = await Promise.all([
    usePrisma().station.findMany({ orderBy: { name: 'asc' } }),
    user ? findUserHome(user.userId) : Promise.resolve(null),
  ])

  const data: Station[] = rows.map((s) => {
    const distanceMeters = home
      ? Math.round(haversineMeters(home.lat, home.lng, s.lat, s.long))
      : null
    const walkingMinutes = distanceMeters !== null
      ? walkingMinutesFromMeters(distanceMeters)
      : null

    return {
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
      distanceMeters,
      walkingMinutes,
    }
  })

  if (home) {
    data.sort((a, b) => (a.distanceMeters! - b.distanceMeters!) || a.name.localeCompare(b.name))
  }

  return {
    data,
    home,
    metaData: { totalCount: data.length },
  }
})
