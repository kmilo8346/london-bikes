import { usePrisma } from '../../database/client'

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

export default defineEventHandler(async (event) => {
  const { email } = (await readBody<{ email?: string }>(event)) ?? {}
  if (typeof email !== 'string') {
    throw createError({ statusCode: 400, message: 'invalid_email' })
  }

  const normalizedEmail = email.trim().toLowerCase()
  if (!EMAIL_RE.test(normalizedEmail)) {
    throw createError({ statusCode: 400, message: 'invalid_email' })
  }

  const user = await usePrisma().user.findUnique({ where: { email: normalizedEmail } })
  if (!user || user.emailVerifiedAt) {
    return { ok: true }
  }

  const retryAfter = await getResendRetryAfterSeconds(user.id)
  if (retryAfter > 0) {
    setResponseHeader(event, 'Retry-After', retryAfter)
    throw createError({
      statusCode: 429,
      message: 'too_many_requests',
      data: { retryAfter },
    })
  }

  const code = await issueVerificationCode(user.id)
  await sendVerificationEmail(user.email, code)

  return { ok: true }
})
