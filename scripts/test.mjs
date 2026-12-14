// Runs tests against an isolated test database, Mailpit, and a live Nitro server.
// CI (DATABASE_URL set): uses that ephemeral DB + CI Mailpit service.
// Local: ensures Postgres + Mailpit containers, creates london_bikes_test if missing,
// forces DATABASE_URL to it (never touches dev data), forces SMTP to Mailpit,
// migrates, starts Nuxt on a free port, runs vitest, then tears down the server.
import { spawn } from 'node:child_process'
import net from 'node:net'
import { ensureMailpit, ensurePostgres, LOCAL_URL, MAILPIT_UI_URL, sh, TEST_URL } from './lib/infra.mjs'

function getFreePort() {
  return new Promise((resolve, reject) => {
    const server = net.createServer()
    server.unref()
    server.on('error', reject)
    server.listen(0, '127.0.0.1', () => {
      const addr = server.address()
      const port = typeof addr === 'object' && addr ? addr.port : 0
      server.close(() => resolve(port))
    })
  })
}

async function isReachable(url) {
  try {
    const res = await fetch(url, { signal: AbortSignal.timeout(2000) })
    return res.ok
  } catch {
    return false
  }
}

async function waitForUrl(url, label, timeoutMs = 60_000) {
  const deadline = Date.now() + timeoutMs
  while (Date.now() < deadline) {
    if (await isReachable(url)) return
    await new Promise(r => setTimeout(r, 500))
  }
  throw new Error(`${label} did not become ready at ${url} within ${timeoutMs}ms`)
}

function runCommand(cmd, args, env) {
  return new Promise((resolve) => {
    const child = spawn(cmd, args, { stdio: 'inherit', env })
    child.on('exit', code => resolve(code ?? 1))
  })
}

const isLocalDevDb = process.env.DATABASE_URL === LOCAL_URL
  || /^postgresql:\/\/london:london@(?:localhost|127\.0\.0\.1):5432\/london_bikes(?:\?|$)/.test(process.env.DATABASE_URL ?? '')

if (!process.env.DATABASE_URL || (!process.env.CI && isLocalDevDb)) {
  ensurePostgres()
  const exists = sh('docker', ['exec', 'london-bikes-db', 'psql', '-U', 'london', '-d', 'postgres', '-tAc',
    "SELECT 1 FROM pg_database WHERE datname='london_bikes_test'"]).out === '1'
  if (!exists) {
    console.log('Creating test database london_bikes_test...')
    if (!sh('docker', ['exec', 'london-bikes-db', 'createdb', '-U', 'london', 'london_bikes_test']).ok) {
      console.error('Could not create test database')
      process.exit(1)
    }
  }
  process.env.DATABASE_URL = TEST_URL
}

const mailpitUrl = process.env.MAILPIT_URL || MAILPIT_UI_URL
if (!(await isReachable(`${mailpitUrl}/api/v1/info`))) {
  ensureMailpit()
}

// Force test email delivery to local Mailpit (never SendGrid) and ensure a valid session secret.
const testEnv = {
  ...process.env,
  NODE_ENV: 'test',
  SENDGRID_API_KEY: '',
  SMTP_HOST: process.env.SMTP_HOST || 'localhost',
  SMTP_PORT: process.env.SMTP_PORT || '1025',
  SMTP_SECURE: 'false',
  SMTP_USER: '',
  SMTP_PASS: '',
  SMTP_FROM: 'London Bikes <no-reply@london-bikes.local>',
  MAILPIT_URL: mailpitUrl,
  SESSION_SECRET: process.env.SESSION_SECRET && process.env.SESSION_SECRET.length >= 32
    ? process.env.SESSION_SECRET
    : 'test-session-secret-minimum-32-characters-long',
}

const migrateCode = await runCommand('pnpm', ['migrate'], testEnv)
if (migrateCode !== 0) process.exit(migrateCode)

const port = await getFreePort()
const baseUrl = `http://127.0.0.1:${port}`
testEnv.TEST_BASE_URL = baseUrl

console.log(`Starting test server at ${baseUrl}...`)
const nuxt = spawn('pnpm', ['nuxt', 'dev', '--host', '127.0.0.1', '--port', String(port)], {
  env: testEnv,
  stdio: ['ignore', 'pipe', 'pipe'],
  detached: true,
})

let serverLogs = ''
nuxt.stdout?.on('data', (chunk) => { serverLogs += chunk.toString() })
nuxt.stderr?.on('data', (chunk) => { serverLogs += chunk.toString() })

function stopServer() {
  if (nuxt.exitCode !== null || !nuxt.pid) return
  try {
    process.kill(-nuxt.pid, 'SIGTERM')
  } catch {
    try { nuxt.kill('SIGTERM') } catch { /* ignore */ }
  }
}

process.on('SIGINT', () => { stopServer(); process.exit(130) })
process.on('SIGTERM', () => { stopServer(); process.exit(143) })

let exitCode
try {
  await waitForUrl(`${baseUrl}/api/health`, 'Nuxt test server', 90_000)
  const extraArgs = process.argv.slice(2)
  exitCode = await runCommand('pnpm', ['vitest', 'run', ...extraArgs], testEnv)
} catch (err) {
  console.error(err instanceof Error ? err.message : err)
  if (serverLogs) {
    console.error('--- Test server output ---\n' + serverLogs.slice(-4000))
  }
  exitCode = 1
} finally {
  stopServer()
}

process.exit(exitCode)
