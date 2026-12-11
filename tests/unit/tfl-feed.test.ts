import { describe, expect, it } from 'vitest'
import { parseStations } from '~~/server/services/tfl-feed'

const MODIFIED = '2026-12-11T17:05:44.6Z'

const PLACE = {
  id: 'BikePoints_1',
  commonName: 'River Street , Clerkenwell',
  lat: 51.529163,
  lon: -0.10997,
  additionalProperties: [
    { key: 'TerminalName', value: '001023', modified: MODIFIED },
    { key: 'Installed', value: 'true', modified: MODIFIED },
    { key: 'Locked', value: 'false', modified: MODIFIED },
    { key: 'Temporary', value: 'false', modified: MODIFIED },
    { key: 'NbBikes', value: '6', modified: MODIFIED },
    { key: 'NbStandardBikes', value: '0', modified: MODIFIED },
    { key: 'NbEBikes', value: '6', modified: MODIFIED },
    { key: 'NbEmptyDocks', value: '8', modified: MODIFIED },
    { key: 'NbDocks', value: '19', modified: MODIFIED },
  ],
}

describe('parseStations', () => {
  it('maps a BikePoint place to a station, coercing types', () => {
    expect(parseStations(JSON.stringify([PLACE]))).toEqual([
      {
        id: 1,
        terminalName: '001023',
        name: 'River Street , Clerkenwell',
        lat: 51.529163,
        long: -0.10997,
        nbDocks: 19,
        installed: true,
        temporary: false,
        locked: false,
        nbBikes: 6,
        nbStandardBikes: 0,
        nbEBikes: 6,
        nbEmptyDocks: 8,
        dataUpdatedAt: new Date('2026-12-11T17:05:44.6Z'),
      },
    ])
  })

  it('takes the latest modified when properties diverge', () => {
    const place = {
      ...PLACE,
      additionalProperties: PLACE.additionalProperties.map((p) =>
        p.key === 'NbBikes' ? { ...p, modified: '2026-12-11T18:00:00Z' } : p,
      ),
    }
    expect(parseStations(JSON.stringify([place]))[0]?.dataUpdatedAt).toEqual(
      new Date('2026-12-11T18:00:00Z'),
    )
  })

  it('returns null dataUpdatedAt when no property has modified', () => {
    const place = {
      ...PLACE,
      additionalProperties: PLACE.additionalProperties.map(({ key, value }) => ({ key, value })),
    }
    expect(parseStations(JSON.stringify([place]))[0]?.dataUpdatedAt).toBeNull()
  })

  it('skips places without a numeric BikePoints id', () => {
    const bad = { ...PLACE, id: 'BikePoints_abc' }
    const noid = { ...PLACE, id: undefined }
    expect(parseStations(JSON.stringify([bad, noid, PLACE]))).toHaveLength(1)
  })

  it('returns an empty array for an empty or non-array payload', () => {
    expect(parseStations('[]')).toEqual([])
    expect(parseStations('{"error": "nope"}')).toEqual([])
  })
})
