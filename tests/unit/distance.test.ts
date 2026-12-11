import { describe, expect, it } from 'vitest'
import { haversineMeters } from '#shared/distance'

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
