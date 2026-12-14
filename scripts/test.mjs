// Runs tests against an isolated test database.
// CI (DATABASE_URL set): uses that ephemeral DB as-is.
// Local: ensures the Postgres container, creates london_bikes_test if missing,
// forces DATABASE_URL to it (never touches dev data), migrates, then vitest.
import { spawn } from 'node:child_process'
import { ensurePostgres, sh, TEST_URL } from './lib/infra.mjs'

if (!process.env.DATABASE_URL) {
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

const migrate = spawn('pnpm', ['migrate'], { stdio: 'inherit' })
migrate.on('exit', (code) => {
  if (code !== 0) process.exit(code ?? 1)
  spawn('pnpm', ['vitest', 'run'], { stdio: 'inherit' }).on('exit', (c) => process.exit(c ?? 1))
})
