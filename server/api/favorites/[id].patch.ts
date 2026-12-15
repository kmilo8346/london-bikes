import type { Place } from '#shared/types/place'
import {
  FavoriteServiceError,
  parseFavoriteInput,
  updateFavorite,
} from '../../services/favorites'
import { requireUser } from '../../utils/auth'

export default defineEventHandler(async (event): Promise<Place> => {
  const user = await requireUser(event)
  const id = getRouterParam(event, 'id')?.trim()
  if (!id) {
    throw createError({ statusCode: 400, message: 'invalid_favorite_id' })
  }

  const body = await readBody(event)

  try {
    const input = parseFavoriteInput(body)
    return await updateFavorite(user.userId, id, input)
  }
  catch (err) {
    if (err instanceof FavoriteServiceError) {
      throw createError({ statusCode: err.statusCode, message: err.message })
    }
    throw err
  }
})
