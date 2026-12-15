import { usePrisma } from '../../database/client'

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

export default defineEventHandler(async (event) => {
  const { email, locale } = (await readBody<{ email?: string; locale?: unknown }>(event)) ?? {}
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

  const result = await issueVerificationCodeWithCooldown(user.id)
  if (!result.issued) {
    setResponseHeader(event, 'Retry-After', result.retryAfter)
    throw createError({
      statusCode: 429,
      message: 'too_many_requests',
      data: { retryAfter: result.retryAfter },
    })
  }

  const emailLocale = resolveEmailLocale(locale, getRequestHeader(event, 'accept-language'))
  await sendVerificationEmail(user.email, result.code, emailLocale)

  return { ok: true }
})
