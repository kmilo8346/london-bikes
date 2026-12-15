const EARTH_RADIUS_METERS = 6371000
export const WALKING_SPEED_METERS_PER_MIN = 80

export function haversineMeters(aLat: number, aLong: number, bLat: number, bLong: number): number {
  const toRad = (deg: number) => (deg * Math.PI) / 180
  const dLat = toRad(bLat - aLat)
  const dLong = toRad(bLong - aLong)
  const h =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(aLat)) * Math.cos(toRad(bLat)) * Math.sin(dLong / 2) ** 2
  return 2 * EARTH_RADIUS_METERS * Math.asin(Math.sqrt(h))
}

export function walkingMinutesFromMeters(meters: number): number {
  return Math.max(1, Math.round(meters / WALKING_SPEED_METERS_PER_MIN))
}
