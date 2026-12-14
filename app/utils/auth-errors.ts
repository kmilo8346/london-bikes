export type AuthErrorAction =
  | { type: 'invalidCredentials' }
  | { type: 'emailTaken' }
  | { type: 'generic' }

export type ResendErrorAction =
  | { type: 'rateLimited'; retryAfter: number }
  | { type: 'invalidEmail' }
  | { type: 'generic' }

export const DEFAULT_RESEND_COOLDOWN_SECONDS = 60

interface FetchErrorLike {
  statusCode?: number
  data?: {
    retryAfter?: unknown
    data?: { retryAfter?: unknown }
  }
}

export function resolveAuthError(kind: 'login' | 'signup', error: unknown): AuthErrorAction {
  const { statusCode } = (error ?? {}) as FetchErrorLike
  if (kind === 'login' && statusCode === 401) return { type: 'invalidCredentials' }
  if (kind === 'signup' && statusCode === 409) return { type: 'emailTaken' }
  return { type: 'generic' }
}

export function resolveResendError(error: unknown): ResendErrorAction {
  const err = (error ?? {}) as FetchErrorLike
  if (err.statusCode === 429) {
    const raw = err.data?.data?.retryAfter ?? err.data?.retryAfter
    const retryAfter = typeof raw === 'number' && Number.isFinite(raw) && raw > 0
      ? Math.ceil(raw)
      : DEFAULT_RESEND_COOLDOWN_SECONDS
    return { type: 'rateLimited', retryAfter }
  }
  if (err.statusCode === 400) return { type: 'invalidEmail' }
  return { type: 'generic' }
}
