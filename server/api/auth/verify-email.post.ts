import { usePrisma } from '../../database/client'

export default defineEventHandler(async (event) => {
  const { email, code } = (await readBody<{ email?: string; code?: string }>(event)) ?? {}
  if (typeof email !== 'string' || typeof code !== 'string' || !email || !code) {
    throw createError({ statusCode: 400, message: 'email and code are required' })
  }

  const user = await usePrisma().user.findUnique({ where: { email: email.trim().toLowerCase() } })
  if (!user) {
    throw createError({ statusCode: 400, message: 'invalid_or_expired_code' })
  }
  if (user.emailVerifiedAt) {
    return { id: user.id, email: user.email }
  }

  const ok = await consumeVerificationCode(user.id, code.trim())
  if (!ok) {
    throw createError({ statusCode: 400, message: 'invalid_or_expired_code' })
  }

  await setSessionUser(event, { userId: user.id, email: user.email })
  return { id: user.id, email: user.email }
})
