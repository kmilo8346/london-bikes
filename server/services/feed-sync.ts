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
// source timestamp, and closes the sync state — all in one transaction.
// Stations whose dataUpdatedAt didn't change are deduplicated by the
// (station_id, captured_at) PK, so snapshots only grow on real changes.
//
// Cooldown lands on the next minute boundary: cron ticks fire at :00, so
// now()+60s would land just past the tick and halve the cadence.
async function writeBatch(prisma: PrismaClient, stations: ParsedStation[], fetchedAt: Date) {
  const rows = stations.map((s) => ({ ...s, dataUpdatedAt: s.dataUpdatedAt ?? fetchedAt }))
  const results = await prisma.$transaction([
    ...rows.map((s) => prisma.station.upsert({ where: { id: s.id }, create: s, update: s })),
    prisma.stationSnapshot.createMany({
      data: rows.map((s) => ({
        stationId: s.id,
        capturedAt: s.dataUpdatedAt,
        nbBikes: s.nbBikes,
        nbEmptyDocks: s.nbEmptyDocks,
        locked: s.locked,
      })),
      skipDuplicates: true,
    }),
    prisma.$executeRaw`
      UPDATE feed_sync_state
      SET next_sync_at = date_trunc('minute', now()) + interval '1 minute',
          locked_until = NULL
      WHERE id = 1
    `,
  ])
  const snapshots = results[rows.length] as { count: number }
  return { stationsWritten: rows.length, snapshotsWritten: snapshots.count }
}
