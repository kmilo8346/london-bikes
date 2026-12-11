import 'dotenv/config'
import { describe, expect, it } from 'vitest'
import { usePrisma } from '~~/server/database/client'

describe('database connection', () => {
  it('connects and runs a query', async () => {
    const prisma = usePrisma()
    const result = await prisma.$queryRaw<{ ok: number }[]>`SELECT 1 AS ok`
    expect(result[0]?.ok).toBe(1)
    await prisma.$disconnect()
  })
})
