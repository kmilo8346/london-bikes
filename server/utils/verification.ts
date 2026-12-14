import { createHash, randomInt, timingSafeEqual } from 'node:crypto'
import { usePrisma } from '../database/client'

const CODE_TTL_MS = 10 * 60 * 1000
const MAX_ATTEMPTS = 5
export const RESEND_COOLDOWN_MS = 60 * 1000

function hashCode(code: string): string {
  return createHash('sha256').update(code).digest('hex')
}

export async function getResendRetryAfterSeconds(userId: string): Promise<number> {
  const latest = await usePrisma().emailVerificationCode.findFirst({
    where: { userId },
    orderBy: { createdAt: 'desc' },
    select: { createdAt: true },
  })
  if (!latest) return 0
  const remainingMs = RESEND_COOLDOWN_MS - (Date.now() - latest.createdAt.getTime())
  return remainingMs > 0 ? Math.ceil(remainingMs / 1000) : 0
}

export async function issueVerificationCode(userId: string): Promise<string> {
  const code = randomInt(0, 1_000_000).toString().padStart(6, '0')
  const prisma = usePrisma()
  await prisma.$transaction([
    prisma.emailVerificationCode.updateMany({
      where: { userId, consumedAt: null },
      data: { consumedAt: new Date() },
    }),
    prisma.emailVerificationCode.create({
      data: { userId, codeHash: hashCode(code), expiresAt: new Date(Date.now() + CODE_TTL_MS) },
    }),
  ])
  return code
}

export async function consumeVerificationCode(userId: string, code: string): Promise<boolean> {
  const prisma = usePrisma()
  const record = await prisma.emailVerificationCode.findFirst({
    where: { userId, consumedAt: null },
    orderBy: { createdAt: 'desc' },
  })
  if (!record || record.expiresAt < new Date() || record.attempts >= MAX_ATTEMPTS) {
    return false
  }

  const expected = Buffer.from(record.codeHash, 'hex')
  const actual = Buffer.from(hashCode(code), 'hex')
  if (expected.length !== actual.length || !timingSafeEqual(expected, actual)) {
    await prisma.emailVerificationCode.update({
      where: { id: record.id },
      data: { attempts: { increment: 1 } },
    })
    return false
  }

  await prisma.$transaction([
    prisma.emailVerificationCode.update({ where: { id: record.id }, data: { consumedAt: new Date() } }),
    prisma.user.update({ where: { id: userId }, data: { emailVerifiedAt: new Date() } }),
  ])
  return true
}
