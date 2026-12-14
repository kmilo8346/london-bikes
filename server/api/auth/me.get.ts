import { usePrisma } from '../../database/client'

export default defineEventHandler(async (event) => {
  const sessionUser = await getSessionUser(event)
  if (!sessionUser) {
    throw createError({ statusCode: 401, message: 'not_authenticated' })
  }
  const user = await usePrisma().user.findUnique({
    where: { id: sessionUser.userId },
    select: { id: true, email: true },
  })
  if (!user) {
    await clearSessionUser(event)
    throw createError({ statusCode: 401, message: 'not_authenticated' })
  }
  return { id: user.id, email: user.email }
})
