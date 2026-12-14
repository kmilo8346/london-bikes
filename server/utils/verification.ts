import { createHash, randomInt, timingSafeEqual } from 'node:crypto'
import { usePrisma } from '../database/client'

const CODE_TTL_MS = 10 * 60 * 1000
const MAX_ATTEMPTS = 5
export const RESEND_COOLDOWN_MS = 60 * 1000

function hashCode(code: string): string {
  return createHash('sha256').update(code).digest('hex')
}

export type ResendIssueResult =
  | { issued: true; code: string }
  | { issued: false; retryAfter: number }

export async function issueVerificationCodeWithCooldown(userId: string): Promise<ResendIssueResult> {
  const prisma = usePrisma()
  return prisma.$transaction(async (tx) => {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`resend:${userId}`}))`

    const latest = await tx.emailVerificationCode.findFirst({
      where: { userId },
      orderBy: { createdAt: 'desc' },
      select: { createdAt: true },
    })
    if (latest) {
      const remainingMs = RESEND_COOLDOWN_MS - (Date.now() - latest.createdAt.getTime())
      if (remainingMs > 0) {
        return { issued: false, retryAfter: Math.ceil(remainingMs / 1000) }
      }
    }

    const code = randomInt(0, 1_000_000).toString().padStart(6, '0')
    await tx.emailVerificationCode.updateMany({
      where: { userId, consumedAt: null },
      data: { consumedAt: new Date() },
    })
    await tx.emailVerificationCode.create({
      data: { userId, codeHash: hashCode(code), expiresAt: new Date(Date.now() + CODE_TTL_MS) },
    })
    return { issued: true, code }
  })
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
