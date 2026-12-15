import { usePrisma } from '../../database/client'

const DUMMY_HASH = `${'0'.repeat(32)}:${'0'.repeat(128)}`

export default defineEventHandler(async (event) => {
  const { email, password, locale } = (await readBody<{ email?: string; password?: string; locale?: unknown }>(event)) ?? {}
  if (typeof email !== 'string' || typeof password !== 'string' || !email || !password) {
    throw createError({ statusCode: 400, message: 'email and password are required' })
  }

  const user = await usePrisma().user.findUnique({ where: { email: email.trim().toLowerCase() } })
  const passwordOk = await verifyPassword(password, user?.passwordHash ?? DUMMY_HASH)
  if (!user || !passwordOk) {
    throw createError({ statusCode: 401, message: 'invalid credentials' })
  }
  if (!user.emailVerifiedAt) {
    const code = await issueVerificationCode(user.id)
    const emailLocale = resolveEmailLocale(locale, getRequestHeader(event, 'accept-language'))
    await sendVerificationEmail(user.email, code, emailLocale)
    return { email: user.email, verificationRequired: true }
  }

  await setSessionUser(event, { userId: user.id, email: user.email })
  return { id: user.id, email: user.email }
})
