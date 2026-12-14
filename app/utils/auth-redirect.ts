export const DEFAULT_AUTH_REDIRECT = '/near-home'

export function resolveAuthRedirect(redirect: unknown): string {
  if (typeof redirect !== 'string') return DEFAULT_AUTH_REDIRECT
  const value = redirect.trim()
  if (!value.startsWith('/') || value.startsWith('//')) return DEFAULT_AUTH_REDIRECT
  if (value.startsWith('/auth') || value.startsWith('/verify')) return DEFAULT_AUTH_REDIRECT
  return value
}
