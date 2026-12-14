export interface AuthUser {
  id: string
  email: string
}

export const useAuthStore = defineStore('auth', () => {
  const user = ref<AuthUser | null>(null)
  const initialized = ref(false)
  let pendingFetch: Promise<void> | null = null

  const isAuthenticated = computed(() => user.value !== null)

  function setUser(nextUser: AuthUser | null) {
    user.value = nextUser
    initialized.value = true
  }

  async function fetchSession() {
    if (pendingFetch) return pendingFetch
    const requestFetch = useRequestFetch()
    pendingFetch = (async () => {
      try {
        user.value = await requestFetch<AuthUser>('/api/auth/me')
      } catch {
        user.value = null
      } finally {
        initialized.value = true
        pendingFetch = null
      }
    })()
    return pendingFetch
  }

  async function logout() {
    try {
      await $fetch('/api/auth/logout', { method: 'POST' })
    } finally {
      user.value = null
      initialized.value = true
    }
    await navigateTo('/')
  }

  return {
    user,
    initialized,
    isAuthenticated,
    setUser,
    fetchSession,
    logout
  }
})
