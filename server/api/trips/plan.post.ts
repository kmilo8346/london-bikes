import type { TripPlanResponse } from '#shared/types/trip'
import {
  parseTripPlanRequest,
  planTripsFromDatabase,
  TripPlannerError,
} from '../../services/trip-planner'
import { requireUser } from '../../utils/auth'

export default defineEventHandler(async (event): Promise<TripPlanResponse> => {
  await requireUser(event)
  const body = await readBody(event)

  try {
    const request = parseTripPlanRequest(body)
    return await planTripsFromDatabase(request)
  }
  catch (err) {
    if (err instanceof TripPlannerError) {
      throw createError({ statusCode: err.statusCode, message: err.message })
    }
    throw err
  }
})
