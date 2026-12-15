import type { AddressSuggestion } from '#shared/types/place'
import { autocompletePlaces, GooglePlacesError } from '../../services/google-places'
import { requireUser } from '../../utils/auth'

const MIN_QUERY_LENGTH = 3
const MAX_QUERY_LENGTH = 200
const MAX_TOKEN_LENGTH = 128
const ALLOWED_LANGUAGES = new Set(['es', 'en'])

export default defineEventHandler(async (event): Promise<{ suggestions: AddressSuggestion[] }> => {
  await requireUser(event)

  const query = getQuery(event)
  const rawInput = typeof query.q === 'string' ? query.q.trim() : ''

  if (rawInput.length < MIN_QUERY_LENGTH) {
    return { suggestions: [] }
  }
  if (rawInput.length > MAX_QUERY_LENGTH) {
    throw createError({ statusCode: 400, message: 'invalid_query' })
  }

  const rawLang = typeof query.lang === 'string' ? query.lang.trim().toLowerCase() : ''
  const languageCode = ALLOWED_LANGUAGES.has(rawLang) ? rawLang : undefined

  const rawToken = typeof query.sessionToken === 'string' ? query.sessionToken.trim() : ''
  const sessionToken = rawToken && rawToken.length <= MAX_TOKEN_LENGTH ? rawToken : undefined

  try {
    const suggestions = await autocompletePlaces(rawInput, { languageCode, sessionToken })
    return { suggestions }
  } catch (err) {
    if (err instanceof GooglePlacesError) {
      throw createError({ statusCode: err.statusCode, message: err.message })
    }
    throw err
  }
})
