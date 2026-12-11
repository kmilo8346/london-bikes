// Starts the local Postgres (docker compose) if needed, then runs `nuxt dev`.
// If DATABASE_URL is not set (e.g. no .env), points to the local container.
import { spawn, spawnSync } from 'node:child_process'
import 'dotenv/config'

const CONTAINER = 'london-bikes-db'
const LOCAL_URL = 'postgresql://london:london@localhost:5432/london_bikes?schema=public'

function run(cmd, args) {
  const r = spawnSync(cmd, args, { encoding: 'utf8' })
  return { ok: r.status === 0, out: (r.stdout ?? '').trim() }
}

function dockerAvailable() {
  return run('docker', ['info']).ok
}

function dbHealth() {
  return run('docker', ['inspect', '--format', '{{.State.Health.Status}}', CONTAINER]).out
}

function waitHealthy() {
  for (let i = 0; i < 60; i++) {
    if (dbHealth() === 'healthy') return true
    spawnSync('sleep', ['1'])
  }
  return false
}

if (!dockerAvailable()) {
  console.error('Docker is not running. Install/start Docker and retry.')
  process.exit(1)
}

if (dbHealth() === '') {
  console.log('Starting Postgres container...')
  const r = run('docker', ['compose', 'up', '-d'])
  if (!r.ok) {
    console.error('docker compose up -d failed')
    process.exit(1)
  }
}

if (!waitHealthy()) {
  console.error('Postgres did not become healthy in time')
  process.exit(1)
}

process.env.DATABASE_URL ??= LOCAL_URL

spawn('pnpm', ['nuxt', 'dev'], { stdio: 'inherit', shell: false })
