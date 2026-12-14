// Shared helpers: make sure local dev infra containers (Postgres, Mailpit)
// are up and ready before the app starts.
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

export const MAILPIT_CONTAINER = 'london-bikes-mailpit'
export const MAILPIT_UI_URL = 'http://localhost:8025'

export function ensureMailpit() {
  if (!sh('docker', ['info']).ok) {
    console.error('Docker is not running. Install/start Docker and retry.')
    process.exit(1)
  }
  const status = sh('docker', ['inspect', '--format', '{{.State.Status}}', MAILPIT_CONTAINER]).out
  if (status !== 'running') {
    console.log('Starting Mailpit container...')
    if (!sh('docker', ['compose', 'up', '-d', 'mailpit']).ok) {
      console.error('docker compose up -d mailpit failed')
      process.exit(1)
    }
  }
  for (let i = 0; i < 30; i++) {
    const res = spawnSync('curl', ['-sf', '--max-time', '2', `${MAILPIT_UI_URL}/api/v1/info`], { encoding: 'utf8' })
    if (res.status === 0) {
      console.log(`Mailpit UI → ${MAILPIT_UI_URL}`)
      return
    }
    spawnSync('sleep', ['1'])
  }
  console.error('Mailpit did not become ready in time')
  process.exit(1)
}
