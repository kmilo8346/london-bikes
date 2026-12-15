import {
  FAVORITE_MAX_NAME_LENGTH,
  HOME_DEFAULT_NAME,
  type FavoriteInput,
  type FavoritesEnvelope,
  type Place,
} from '#shared/types/place'
import { usePrisma } from '../database/client'
import type { Favorite } from '../database/generated/prisma/client'

export const DEFAULT_FAVORITES_LIMIT = 10
export const MAX_FAVORITES_LIMIT = 50
const MAX_NAME_LENGTH = FAVORITE_MAX_NAME_LENGTH
const MAX_ADDRESS_LENGTH = 300

export class FavoriteServiceError extends Error {
  readonly statusCode: number

  constructor(statusCode: number, message: string) {
    super(message)
    this.name = 'FavoriteServiceError'
    this.statusCode = statusCode
  }
}

function toPlace(record: Favorite): Place {
  return {
    id: record.id,
    name: record.name,
    address: record.address,
    isHome: record.isHome,
    lat: record.lat,
    lng: record.long,
  }
}

function encodeCursor(createdAt: Date, id: string): string {
  return Buffer.from(JSON.stringify({ c: createdAt.toISOString(), i: id }), 'utf8').toString('base64url')
}

function decodeCursor(raw: string): { createdAt: Date; id: string } {
  try {
    const parsed = JSON.parse(Buffer.from(raw, 'base64url').toString('utf8')) as unknown
    if (!parsed || typeof parsed !== 'object') {
      throw new Error('invalid')
    }
    const { c, i } = parsed as { c?: unknown; i?: unknown }
    if (typeof c !== 'string' || typeof i !== 'string' || !i.trim()) {
      throw new Error('invalid')
    }
    const createdAt = new Date(c)
    if (Number.isNaN(createdAt.getTime())) {
      throw new Error('invalid')
    }
    return { createdAt, id: i }
  }
  catch {
    throw new FavoriteServiceError(400, 'invalid_cursor')
  }
}

export function parseFavoriteInput(body: unknown): FavoriteInput {
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    throw new FavoriteServiceError(400, 'invalid_payload')
  }

  const raw = body as Record<string, unknown>

  let isHome = false
  if (raw.isHome !== undefined) {
    if (typeof raw.isHome !== 'boolean') {
      throw new FavoriteServiceError(400, 'invalid_is_home')
    }
    isHome = raw.isHome
  }

  let name: string
  if (isHome) {
    name = HOME_DEFAULT_NAME
  }
  else {
    name = typeof raw.name === 'string' ? raw.name.trim() : ''
    if (!name || name.length > MAX_NAME_LENGTH) {
      throw new FavoriteServiceError(400, 'invalid_name')
    }
  }

  const address = typeof raw.address === 'string' ? raw.address.trim() : ''
  if (!address || address.length > MAX_ADDRESS_LENGTH) {
    throw new FavoriteServiceError(400, 'invalid_address')
  }

  const lat = raw.lat
  const lng = raw.lng
  if (
    typeof lat !== 'number' || !Number.isFinite(lat) || lat < -90 || lat > 90
    || typeof lng !== 'number' || !Number.isFinite(lng) || lng < -180 || lng > 180
  ) {
    throw new FavoriteServiceError(400, 'invalid_coordinates')
  }

  return { name, address, lat, lng, isHome }
}

export function parseFavoritesListQuery(query: Record<string, unknown>): { cursor?: string; limit: number } {
  let limit = DEFAULT_FAVORITES_LIMIT
  if (query.limit !== undefined && query.limit !== '') {
    const rawLimit = typeof query.limit === 'string' ? query.limit.trim() : String(query.limit)
    if (!/^\d+$/.test(rawLimit)) {
      throw new FavoriteServiceError(400, 'invalid_limit')
    }
    const parsed = Number.parseInt(rawLimit, 10)
    if (!Number.isSafeInteger(parsed) || parsed < 1 || parsed > MAX_FAVORITES_LIMIT) {
      throw new FavoriteServiceError(400, 'invalid_limit')
    }
    limit = parsed
  }

  let cursor: string | undefined
  if (query.cursor !== undefined && query.cursor !== '') {
    if (typeof query.cursor !== 'string') {
      throw new FavoriteServiceError(400, 'invalid_cursor')
    }
    cursor = query.cursor.trim()
    if (!cursor) {
      cursor = undefined
    }
  }

  return { cursor, limit }
}

export async function listFavorites(
  userId: string,
  options: { cursor?: string; limit?: number } = {},
): Promise<FavoritesEnvelope> {
  const limit = options.limit ?? DEFAULT_FAVORITES_LIMIT
  const decoded = options.cursor ? decodeCursor(options.cursor) : null
  const prisma = usePrisma()

  const [homeRow, rows] = await Promise.all([
    prisma.favorite.findFirst({
      where: { userId, isHome: true },
    }),
    prisma.favorite.findMany({
      where: {
        userId,
        isHome: false,
        ...(decoded
          ? {
              OR: [
                { createdAt: { lt: decoded.createdAt } },
                { createdAt: decoded.createdAt, id: { lt: decoded.id } },
              ],
            }
          : {}),
      },
      orderBy: [
        { createdAt: 'desc' },
        { id: 'desc' },
      ],
      take: limit + 1,
    }),
  ])

  const hasMore = rows.length > limit
  const pageRows = hasMore ? rows.slice(0, limit) : rows
  const lastRow = pageRows[pageRows.length - 1]
  const nextCursor = hasMore && lastRow ? encodeCursor(lastRow.createdAt, lastRow.id) : null

  return {
    home: homeRow ? toPlace(homeRow) : null,
    data: pageRows.map(toPlace),
    metaData: {
      limit,
      hasMore,
      nextCursor,
    },
  }
}

export async function createFavorite(
  userId: string,
  input: FavoriteInput,
): Promise<{ place: Place; created: boolean }> {
  const prisma = usePrisma()

  if (!input.isHome) {
    const created = await prisma.favorite.create({
      data: {
        userId,
        name: input.name,
        address: input.address,
        lat: input.lat,
        long: input.lng,
        isHome: false,
      },
    })
    return { place: toPlace(created), created: true }
  }

  return prisma.$transaction(async (tx) => {
    const existingHome = await tx.favorite.findFirst({
      where: { userId, isHome: true },
      select: { id: true },
    })

    if (existingHome) {
      const updated = await tx.favorite.update({
        where: { id: existingHome.id },
        data: {
          name: HOME_DEFAULT_NAME,
          address: input.address,
          lat: input.lat,
          long: input.lng,
          isHome: true,
        },
      })
      return { place: toPlace(updated), created: false }
    }

    const created = await tx.favorite.create({
      data: {
        userId,
        name: HOME_DEFAULT_NAME,
        address: input.address,
        lat: input.lat,
        long: input.lng,
        isHome: true,
      },
    })
    return { place: toPlace(created), created: true }
  })
}

export async function updateFavorite(
  userId: string,
  favoriteId: string,
  input: FavoriteInput,
): Promise<Place> {
  const prisma = usePrisma()

  const updated = await prisma.$transaction(async (tx) => {
    const existing = await tx.favorite.findFirst({
      where: { id: favoriteId, userId },
      select: { id: true, isHome: true },
    })
    if (!existing) {
      throw new FavoriteServiceError(404, 'favorite_not_found')
    }

    if (input.isHome !== existing.isHome) {
      throw new FavoriteServiceError(400, 'cannot_change_home_status')
    }

    return tx.favorite.update({
      where: { id: favoriteId },
      data: {
        name: existing.isHome ? HOME_DEFAULT_NAME : input.name,
        address: input.address,
        lat: input.lat,
        long: input.lng,
        isHome: existing.isHome,
      },
    })
  })

  return toPlace(updated)
}

export async function deleteFavorite(userId: string, favoriteId: string): Promise<void> {
  const result = await usePrisma().favorite.deleteMany({
    where: { id: favoriteId, userId },
  })
  if (result.count === 0) {
    throw new FavoriteServiceError(404, 'favorite_not_found')
  }
}

// Backend-only lookup used by the Near Home view to resolve the user's home place.
export async function findUserHome(userId: string): Promise<Place | null> {
  const home = await usePrisma().favorite.findFirst({
    where: { userId, isHome: true },
  })
  return home ? toPlace(home) : null
}
