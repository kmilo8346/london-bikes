// Starts the local Postgres + Mailpit (docker compose) if needed, then runs
// `nuxt dev`. If DATABASE_URL is not set (e.g. no .env), points to the local
// container.
import { spawn } from 'node:child_process'
import 'dotenv/config'
import { ensureMailpit, ensurePostgres, LOCAL_URL } from './lib/infra.mjs'

ensurePostgres()
ensureMailpit()
process.env.DATABASE_URL ??= LOCAL_URL

spawn('pnpm', ['nuxt', 'dev'], { stdio: 'inherit', shell: false })
