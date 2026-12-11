import { execSync } from 'node:child_process'

// Resolved once at module load: Railway injects RAILWAY_GIT_COMMIT_SHA in
// deployed environments; locally we read it from git.
const commit = (() => {
  const sha = process.env.RAILWAY_GIT_COMMIT_SHA
  if (sha) return sha.slice(0, 7)
  try {
    return execSync('git rev-parse --short HEAD').toString().trim()
  } catch {
    return 'unknown'
  }
})()

export default defineEventHandler(() => ({ status: 'ok', commit }))
