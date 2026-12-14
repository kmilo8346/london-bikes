import { describe, expect, it } from 'vitest'
import { DEFAULT_RESEND_COOLDOWN_SECONDS, resolveAuthError, resolveResendError } from '~~/app/utils/auth-errors'

describe('resolveAuthError', () => {
  it('maps login 401 to invalid credentials', () => {
    expect(resolveAuthError('login', { statusCode: 401 })).toEqual({ type: 'invalidCredentials' })
  })

  it('maps signup 409 to email taken', () => {
    expect(resolveAuthError('signup', { statusCode: 409 })).toEqual({ type: 'emailTaken' })
  })

  it('falls back to generic for other statuses, network errors and non-errors', () => {
    expect(resolveAuthError('login', { statusCode: 500 })).toEqual({ type: 'generic' })
    expect(resolveAuthError('signup', { statusCode: 400 })).toEqual({ type: 'generic' })
    expect(resolveAuthError('signup', { statusCode: 401 })).toEqual({ type: 'generic' })
    expect(resolveAuthError('login', new TypeError('fetch failed'))).toEqual({ type: 'generic' })
    expect(resolveAuthError('login', undefined)).toEqual({ type: 'generic' })
  })
})

describe('resolveResendError', () => {
  it('maps 429 with nested H3 data.retryAfter to rateLimited', () => {
    expect(resolveResendError({ statusCode: 429, data: { data: { retryAfter: 42 } } }))
      .toEqual({ type: 'rateLimited', retryAfter: 42 })
  })

  it('maps 429 with top-level data.retryAfter and falls back to default when missing or invalid', () => {
    expect(resolveResendError({ statusCode: 429, data: { retryAfter: 17.2 } }))
      .toEqual({ type: 'rateLimited', retryAfter: 18 })
    expect(resolveResendError({ statusCode: 429 }))
      .toEqual({ type: 'rateLimited', retryAfter: DEFAULT_RESEND_COOLDOWN_SECONDS })
    expect(resolveResendError({ statusCode: 429, data: { data: { retryAfter: 0 } } }))
      .toEqual({ type: 'rateLimited', retryAfter: DEFAULT_RESEND_COOLDOWN_SECONDS })
  })

  it('maps 400 to invalidEmail', () => {
    expect(resolveResendError({ statusCode: 400 })).toEqual({ type: 'invalidEmail' })
  })

  it('falls back to generic for 500, network errors and non-errors', () => {
    expect(resolveResendError({ statusCode: 500 })).toEqual({ type: 'generic' })
    expect(resolveResendError(new TypeError('fetch failed'))).toEqual({ type: 'generic' })
    expect(resolveResendError(undefined)).toEqual({ type: 'generic' })
  })
})
