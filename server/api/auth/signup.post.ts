import { usePrisma } from '../../database/client'

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/
const MIN_PASSWORD_LENGTH = 8
const MAX_PASSWORD_LENGTH = 128

function isUniqueViolation(err: unknown): boolean {
  return typeof err === 'object' && err !== null && 'code' in err && err.code === 'P2002'
}

export default defineEventHandler(async (event) => {
  const { email, password, locale } = (await readBody<{ email?: string; password?: string; locale?: unknown }>(event)) ?? {}
  if (typeof email !== 'string' || typeof password !== 'string') {
    throw createError({ statusCode: 400, message: 'email and password are required' })
  }

  const normalizedEmail = email.trim().toLowerCase()
  if (!EMAIL_RE.test(normalizedEmail)) {
    throw createError({ statusCode: 400, message: 'invalid email' })
  }
  if (password.length < MIN_PASSWORD_LENGTH || password.trim().length === 0) {
    throw createError({ statusCode: 400, message: 'password too short' })
  }
  if (password.length > MAX_PASSWORD_LENGTH) {
    throw createError({ statusCode: 400, message: 'password too long' })
  }

  const prisma = usePrisma()
  const existing = await prisma.user.findUnique({ where: { email: normalizedEmail } })
  if (existing?.emailVerifiedAt) {
    throw createError({ statusCode: 409, message: 'email_already_registered' })
  }

  const passwordHash = await hashPassword(password)
  let user
  try {
    user = existing
      ? await prisma.user.update({ where: { id: existing.id }, data: { passwordHash } })
      : await prisma.user.create({ data: { email: normalizedEmail, passwordHash } })
  }
  catch (err) {
    if (isUniqueViolation(err)) {
      throw createError({ statusCode: 409, message: 'email_already_registered' })
    }
    throw err
  }

  const code = await issueVerificationCode(user.id)
  const emailLocale = resolveEmailLocale(locale, getRequestHeader(event, 'accept-language'))
  await sendVerificationEmail(user.email, code, emailLocale)

  setResponseStatus(event, 201)
  return { email: user.email }
})
