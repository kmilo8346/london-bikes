import { usePrisma } from '../database/client'

// Drops snapshot history older than 24h. The risk model only needs a
// ~30-60min window; a day of retention leaves room for time-of-day features.
// Idempotent: concurrent runs across instances just find nothing to delete.
export async function pruneStationSnapshots(): Promise<number> {
  const prisma = usePrisma()
  return prisma.$executeRaw`
    DELETE FROM station_snapshot
    WHERE captured_at < now() - interval '24 hours'
  `
}
