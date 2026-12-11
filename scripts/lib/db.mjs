// Shared helpers: make sure the local Postgres container is up and healthy.
import { spawnSync } from 'node:child_process'

export const CONTAINER = 'london-bikes-db'
export const LOCAL_URL = 'postgresql://london:london@localhost:5432/london_bikes?schema=public'
export const TEST_URL = 'postgresql://london:london@localhost:5432/london_bikes_test?schema=public'

export function sh(cmd, args) {
  const r = spawnSync(cmd, args, { encoding: 'utf8' })
  return { ok: r.status === 0, out: (r.stdout ?? '').trim() }
}

function dbHealth() {
  return sh('docker', ['inspect', '--format', '{{.State.Health.Status}}', CONTAINER]).out
}

export function ensurePostgres() {
  if (!sh('docker', ['info']).ok) {
    console.error('Docker is not running. Install/start Docker and retry.')
    process.exit(1)
  }
  if (dbHealth() === '') {
    console.log('Starting Postgres container...')
    if (!sh('docker', ['compose', 'up', '-d']).ok) {
      console.error('docker compose up -d failed')
      process.exit(1)
    }
  }
  for (let i = 0; i < 60; i++) {
    if (dbHealth() === 'healthy') return
    spawnSync('sleep', ['1'])
  }
  console.error('Postgres did not become healthy in time')
  process.exit(1)
}
