export type AuthErrorAction =
  | { type: 'invalidCredentials' }
  | { type: 'emailTaken' }
  | { type: 'generic' }

interface FetchErrorLike {
  statusCode?: number
}

export function resolveAuthError(kind: 'login' | 'signup', error: unknown): AuthErrorAction {
  const { statusCode } = (error ?? {}) as FetchErrorLike
  if (kind === 'login' && statusCode === 401) return { type: 'invalidCredentials' }
  if (kind === 'signup' && statusCode === 409) return { type: 'emailTaken' }
  return { type: 'generic' }
}
