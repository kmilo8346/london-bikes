import type { FavoritesEnvelope } from '#shared/types/place'
import {
  FavoriteServiceError,
  listFavorites,
  parseFavoritesListQuery,
} from '../../services/favorites'
import { requireUser } from '../../utils/auth'

export default defineEventHandler(async (event): Promise<FavoritesEnvelope> => {
  const user = await requireUser(event)

  try {
    const options = parseFavoritesListQuery(getQuery(event))
    return await listFavorites(user.userId, options)
  }
  catch (err) {
    if (err instanceof FavoriteServiceError) {
      throw createError({ statusCode: err.statusCode, message: err.message })
    }
    throw err
  }
})
