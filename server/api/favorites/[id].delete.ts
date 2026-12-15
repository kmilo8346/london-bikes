import { deleteFavorite, FavoriteServiceError } from '../../services/favorites'
import { requireUser } from '../../utils/auth'

export default defineEventHandler(async (event) => {
  const user = await requireUser(event)
  const id = getRouterParam(event, 'id')?.trim()
  if (!id) {
    throw createError({ statusCode: 400, message: 'invalid_favorite_id' })
  }

  try {
    await deleteFavorite(user.userId, id)
    setResponseStatus(event, 204)
    return null
  }
  catch (err) {
    if (err instanceof FavoriteServiceError) {
      throw createError({ statusCode: err.statusCode, message: err.message })
    }
    throw err
  }
})
