import { usePrisma } from '../../database/client'

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/
const MIN_PASSWORD_LENGTH = 8

export default defineEventHandler(async (event) => {
  const { email, password } = (await readBody<{ email?: string; password?: string }>(event)) ?? {}
  if (typeof email !== 'string' || typeof password !== 'string') {
    throw createError({ statusCode: 400, message: 'email and password are required' })
  }

  const normalizedEmail = email.trim().toLowerCase()
  if (!EMAIL_RE.test(normalizedEmail)) {
    throw createError({ statusCode: 400, message: 'invalid email' })
  }
  if (password.length < MIN_PASSWORD_LENGTH) {
    throw createError({ statusCode: 400, message: 'password too short' })
  }

  const prisma = usePrisma()
  const existing = await prisma.user.findUnique({ where: { email: normalizedEmail } })
  if (existing?.emailVerifiedAt) {
    throw createError({ statusCode: 409, message: 'email_already_registered' })
  }

  const passwordHash = await hashPassword(password)
  const user = existing
    ? await prisma.user.update({ where: { id: existing.id }, data: { passwordHash } })
    : await prisma.user.create({ data: { email: normalizedEmail, passwordHash } })

  const code = await issueVerificationCode(user.id)
  await sendVerificationEmail(user.email, code)

  setResponseStatus(event, 201)
  return { email: user.email }
})
