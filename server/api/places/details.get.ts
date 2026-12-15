import type { ResolvedAddress } from '#shared/types/place'
import { getPlaceDetails, GooglePlacesError } from '../../services/google-places'
import { requireUser } from '../../utils/auth'

const MAX_TOKEN_LENGTH = 128
const ALLOWED_LANGUAGES = new Set(['es', 'en'])

export default defineEventHandler(async (event): Promise<ResolvedAddress> => {
  await requireUser(event)

  const query = getQuery(event)
  const placeId = typeof query.placeId === 'string' ? query.placeId.trim() : ''
  if (!placeId) {
    throw createError({ statusCode: 400, message: 'invalid_place_id' })
  }

  const rawLang = typeof query.lang === 'string' ? query.lang.trim().toLowerCase() : ''
  const languageCode = ALLOWED_LANGUAGES.has(rawLang) ? rawLang : undefined

  const rawToken = typeof query.sessionToken === 'string' ? query.sessionToken.trim() : ''
  const sessionToken = rawToken && rawToken.length <= MAX_TOKEN_LENGTH ? rawToken : undefined

  try {
    return await getPlaceDetails(placeId, { languageCode, sessionToken })
  } catch (err) {
    if (err instanceof GooglePlacesError) {
      throw createError({ statusCode: err.statusCode, message: err.message })
    }
    throw err
  }
})
