export default defineNuxtRouteMiddleware(async (to) => {
  const auth = useAuthStore()
  if (!auth.initialized) {
    await auth.fetchSession()
  }
  if (auth.isAuthenticated) {
    return navigateTo(resolveAuthRedirect(to.query.redirect))
  }
})
