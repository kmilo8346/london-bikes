import { usePrisma } from '../database/client'

export default defineEventHandler(async () => {
  const count = await usePrisma().user.count()
  return { users: count }
})
