import { describe, expect, it } from 'vitest'
import { resolveAuthError } from '~~/app/utils/auth-errors'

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
