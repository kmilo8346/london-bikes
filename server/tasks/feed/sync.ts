import { runFeedSync } from '../../services/feed-sync'

export default defineTask({
  meta: {
    name: 'feed:sync',
    description: 'Fetch the TfL cycle hire feed and update sync state',
  },
  async run() {
    try {
      const result = await runFeedSync()
      if (!result.synced) {
        return { result: 'skipped (locked or cooldown)' }
      }
      console.log(
        `[feed:sync] ${result.stationsWritten} stations, ${result.snapshotsWritten} new snapshots`,
      )
      return { result: 'ok' }
    } catch (error) {
      console.error('[feed:sync] failed', error)
      return { result: 'error' }
    }
  },
})
