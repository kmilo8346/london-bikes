import { describe, expect, it } from 'vitest'
import { haversineMeters, walkingMinutesFromMeters } from '#shared/distance'

describe('haversineMeters', () => {
  it('returns 0 for the same point', () => {
    expect(haversineMeters(51.5, -0.1, 51.5, -0.1)).toBe(0)
  })

  it('returns a sensible distance between two London points', () => {
    // Waterloo to Liverpool Street is roughly 3 km as the crow flies
    const d = haversineMeters(51.5045, -0.1139, 51.5178, -0.0826)
    expect(d).toBeGreaterThan(2000)
    expect(d).toBeLessThan(4000)
  })
})

describe('walkingMinutesFromMeters', () => {
  it('clamps very short distances to 1 minute', () => {
    expect(walkingMinutesFromMeters(0)).toBe(1)
    expect(walkingMinutesFromMeters(25)).toBe(1)
  })

  it('computes rounded walking minutes at 80 m/min', () => {
    expect(walkingMinutesFromMeters(80)).toBe(1)
    expect(walkingMinutesFromMeters(160)).toBe(2)
    expect(walkingMinutesFromMeters(400)).toBe(5)
    expect(walkingMinutesFromMeters(1200)).toBe(15)
  })
})
