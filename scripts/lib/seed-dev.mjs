// Seeds a verified demo user in the local dev database (idempotent).
// Only runs when DATABASE_URL points to localhost to avoid touching remote DBs.
import { randomBytes, randomUUID, scrypt } from 'node:crypto'
import { promisify } from 'node:util'
import { PrismaPg } from '@prisma/adapter-pg'

const scryptAsync = promisify(scrypt)

export const DEMO_EMAIL = 'demo@londonbikes.test'
export const DEMO_PASSWORD = 'demo1234'

export function isLocalDatabaseUrl(url) {
  if (!url) return false
  try {
    const { hostname } = new URL(url)
    return hostname === 'localhost' || hostname === '127.0.0.1' || hostname === '[::1]'
  } catch {
    return false
  }
}

async function hashPassword(password) {
  const salt = randomBytes(16).toString('hex')
  const derived = await scryptAsync(password, salt, 64)
  return `${salt}:${derived.toString('hex')}`
}

export async function ensureDemoUser(connectionString) {
  if (!isLocalDatabaseUrl(connectionString)) return false

  const adapter = new PrismaPg({ connectionString })
  const conn = await adapter.connect()
  try {
    const passwordHash = await hashPassword(DEMO_PASSWORD)
    await conn.underlyingDriver().query(
      `INSERT INTO "users" ("id", "email", "password_hash", "email_verified_at", "updated_at")
       VALUES ($1, $2, $3, NOW(), NOW())
       ON CONFLICT ("email") DO NOTHING`,
      [randomUUID(), DEMO_EMAIL, passwordHash],
    )
    console.log(`Demo account → ${DEMO_EMAIL} / ${DEMO_PASSWORD}`)
    return true
  } finally {
    await conn.dispose()
  }
}
