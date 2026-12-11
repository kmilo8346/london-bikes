import { pruneStationSnapshots } from '../../services/station-snapshots'

export default defineTask({
  meta: {
    name: 'snapshots:prune',
    description: 'Delete station snapshots older than 24h',
  },
  async run() {
    // Errors propagate to Nitro's task logger.
    const deleted = await pruneStationSnapshots()
    console.log(`[snapshots:prune] deleted ${deleted} rows`)
    return { result: deleted }
  },
})
