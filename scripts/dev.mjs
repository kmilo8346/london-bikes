// Starts the local Postgres + Mailpit (docker compose) if needed, applies
// pending migrations and ensures the local demo account, then runs `nuxt dev`.
// If DATABASE_URL is not set (e.g. no .env), points to the local container.
import { spawn, spawnSync } from 'node:child_process'
import { randomBytes } from 'node:crypto'
import 'dotenv/config'
import { ensureMailpit, ensurePostgres, LOCAL_URL } from './lib/infra.mjs'
import { ensureDemoUser, isLocalDatabaseUrl } from './lib/seed-dev.mjs'

ensurePostgres()
ensureMailpit()
process.env.DATABASE_URL ??= LOCAL_URL

if (isLocalDatabaseUrl(process.env.DATABASE_URL)) {
  if (!process.env.SESSION_SECRET || process.env.SESSION_SECRET.length < 32) {
    process.env.SESSION_SECRET = randomBytes(32).toString('hex')
  }
  const migrate = spawnSync('pnpm', ['migrate'], { stdio: 'inherit', env: process.env })
  if (migrate.status !== 0) process.exit(migrate.status ?? 1)
  await ensureDemoUser(process.env.DATABASE_URL)
}

spawn('pnpm', ['nuxt', 'dev'], { stdio: 'inherit', shell: false })
