import { usePrisma } from '../database/client'
import type { PrismaClient } from '../database/generated/prisma/client'
import { fetchStations } from './tfl-feed'
import type { ParsedStation } from './tfl-feed'

export type FeedSyncResult =
  | { synced: true; stationsWritten: number; snapshotsWritten: number }
  | { synced: false; reason: 'busy-or-cooldown' }

export async function runFeedSync(): Promise<FeedSyncResult> {
  const prisma = usePrisma()

  // Single atomic UPDATE = lock lease (45s) + cooldown (next_sync_at) check.
  // No row returned means another instance holds the lock or we synced recently.
  const acquired = await prisma.$queryRaw<{ id: number }[]>`
    UPDATE feed_sync_state
    SET locked_until = now() + interval '45 seconds'
    WHERE id = 1
      AND next_sync_at <= now()
      AND (locked_until IS NULL OR locked_until < now())
    RETURNING id
  `
  if (acquired.length === 0) {
    return { synced: false, reason: 'busy-or-cooldown' }
  }

  try {
    const { fetchedAt, stations } = await fetchStations()
    if (stations.length === 0) {
      throw new Error('TfL BikePoint returned 0 stations')
    }
    const written = await writeBatch(prisma, stations, fetchedAt)
    return { synced: true, ...written }
  } catch (error) {
    // Free the lock and keep the 1/min rate limit even on failure. If this
    // also fails (DB down), the 45s lease still guarantees recovery.
    await prisma.$executeRaw`
      UPDATE feed_sync_state
      SET next_sync_at = date_trunc('minute', now()) + interval '1 minute',
          locked_until = NULL
      WHERE id = 1
    `.catch(() => {})
    throw error
  }
}

// Upserts all stations, appends one snapshot per station keyed by its own
// source timestamp, and closes the sync state — in ONE statement. A single
// statement is atomic by itself and takes one round-trip; a $transaction of
// ~800 client queries blows the 5s interactive timeout on a slow network and,
// worse, Prisma 7 caches the whole compiled batch plan per distinct args —
// ~20MB retained per sync until the process OOMs.
//
// Stations whose dataUpdatedAt didn't change are deduplicated by the
// (station_id, captured_at) PK, so snapshots only grow on real changes.
// Cooldown lands on the next minute boundary: cron ticks fire at :00, so
// now()+60s would land just past the tick and halve the cadence.
async function writeBatch(prisma: PrismaClient, stations: ParsedStation[], fetchedAt: Date) {
  const payload = stations.map((s) => ({
    id: s.id,
    terminal_name: s.terminalName,
    name: s.name,
    lat: s.lat,
    long: s.long,
    nb_docks: s.nbDocks,
    installed: s.installed,
    temporary: s.temporary,
    locked: s.locked,
    nb_bikes: s.nbBikes,
    nb_standard_bikes: s.nbStandardBikes,
    nb_e_bikes: s.nbEBikes,
    nb_empty_docks: s.nbEmptyDocks,
    data_updated_at: (s.dataUpdatedAt ?? fetchedAt).toISOString(),
  }))
  const [result] = await prisma.$queryRaw<{ stations: bigint; snapshots: bigint }[]>`
    WITH src AS (
      SELECT * FROM jsonb_to_recordset(${JSON.stringify(payload)}::jsonb) AS x(
        id int, terminal_name text, name text, lat float8, long float8,
        nb_docks int, installed bool, temporary bool, locked bool,
        nb_bikes int, nb_standard_bikes int, nb_e_bikes int, nb_empty_docks int,
        data_updated_at timestamptz
      )
    ),
    upserted AS (
      INSERT INTO station (id, terminal_name, name, lat, long, nb_docks,
        installed, temporary, locked, nb_bikes, nb_standard_bikes, nb_e_bikes,
        nb_empty_docks, data_updated_at)
      SELECT * FROM src
      ON CONFLICT (id) DO UPDATE SET
        terminal_name = EXCLUDED.terminal_name,
        name = EXCLUDED.name,
        lat = EXCLUDED.lat,
        long = EXCLUDED.long,
        nb_docks = EXCLUDED.nb_docks,
        installed = EXCLUDED.installed,
        temporary = EXCLUDED.temporary,
        locked = EXCLUDED.locked,
        nb_bikes = EXCLUDED.nb_bikes,
        nb_standard_bikes = EXCLUDED.nb_standard_bikes,
        nb_e_bikes = EXCLUDED.nb_e_bikes,
        nb_empty_docks = EXCLUDED.nb_empty_docks,
        data_updated_at = EXCLUDED.data_updated_at
      RETURNING id
    ),
    snapped AS (
      INSERT INTO station_snapshot (station_id, captured_at, nb_bikes, nb_empty_docks, locked)
      SELECT id, data_updated_at, nb_bikes, nb_empty_docks, locked FROM src
      ON CONFLICT (station_id, captured_at) DO NOTHING
      RETURNING station_id
    ),
    closed AS (
      UPDATE feed_sync_state
      SET next_sync_at = date_trunc('minute', now()) + interval '1 minute',
          locked_until = NULL
      WHERE id = 1
      RETURNING id
    )
    SELECT (SELECT count(*) FROM upserted) AS stations,
           (SELECT count(*) FROM snapped) AS snapshots
  `
  return {
    stationsWritten: Number(result?.stations ?? 0),
    snapshotsWritten: Number(result?.snapshots ?? 0),
  }
}
