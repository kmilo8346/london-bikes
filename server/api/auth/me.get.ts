export default defineEventHandler(async (event) => {
  const user = await getSessionUser(event)
  if (!user) {
    throw createError({ statusCode: 401, message: 'not_authenticated' })
  }
  return { id: user.userId, email: user.email }
})
