// Starts the local Postgres (docker compose) if needed, then runs `nuxt dev`.
// If DATABASE_URL is not set (e.g. no .env), points to the local container.
import { spawn } from 'node:child_process'
import 'dotenv/config'
import { ensurePostgres, LOCAL_URL } from './lib/db.mjs'

ensurePostgres()
process.env.DATABASE_URL ??= LOCAL_URL

spawn('pnpm', ['nuxt', 'dev'], { stdio: 'inherit', shell: false })
