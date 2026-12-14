import { randomBytes, scrypt, timingSafeEqual } from 'node:crypto'
import { promisify } from 'node:util'
import type { H3Event } from 'h3'

const scryptAsync = promisify(scrypt)

const SESSION_MAX_AGE = 60 * 60 * 24 * 7

export interface SessionUser {
  userId: string
  email: string
}

export async function hashPassword(password: string): Promise<string> {
  const salt = randomBytes(16).toString('hex')
  const derived = (await scryptAsync(password, salt, 64)) as Buffer
  return `${salt}:${derived.toString('hex')}`
}

export async function verifyPassword(password: string, stored: string): Promise<boolean> {
  const [salt, hash] = stored.split(':')
  if (!salt || !hash) return false
  const derived = (await scryptAsync(password, salt, 64)) as Buffer
  const expected = Buffer.from(hash, 'hex')
  return derived.length === expected.length && timingSafeEqual(derived, expected)
}

function sessionConfig() {
  const password = process.env.SESSION_SECRET
  if (!password || password.length < 32) {
    throw createError({ statusCode: 500, message: 'SESSION_SECRET is missing or too short' })
  }
  return {
    name: 'session',
    password,
    maxAge: SESSION_MAX_AGE,
    cookie: {
      httpOnly: true,
      sameSite: 'lax' as const,
      secure: process.env.NODE_ENV === 'production',
    },
  }
}

export async function setSessionUser(event: H3Event, user: SessionUser) {
  const session = await useSession<SessionUser>(event, sessionConfig())
  await session.update(user)
}

export async function getSessionUser(event: H3Event): Promise<SessionUser | null> {
  const session = await useSession<SessionUser>(event, sessionConfig())
  return session.data.userId ? { userId: session.data.userId, email: session.data.email } : null
}

export async function clearSessionUser(event: H3Event) {
  const session = await useSession<SessionUser>(event, sessionConfig())
  await session.clear()
}

export async function requireUser(event: H3Event): Promise<SessionUser> {
  const user = await getSessionUser(event)
  if (!user) throw createError({ statusCode: 401, message: 'not_authenticated' })
  return user
}
