import type { Place } from '#shared/types/place'
import {
  createFavorite,
  FavoriteServiceError,
  parseFavoriteInput,
} from '../../services/favorites'
import { requireUser } from '../../utils/auth'

export default defineEventHandler(async (event): Promise<Place> => {
  const user = await requireUser(event)
  const body = await readBody(event)

  try {
    const input = parseFavoriteInput(body)
    const { place, created } = await createFavorite(user.userId, input)
    setResponseStatus(event, created ? 201 : 200)
    return place
  }
  catch (err) {
    if (err instanceof FavoriteServiceError) {
      throw createError({ statusCode: err.statusCode, message: err.message })
    }
    throw err
  }
})
