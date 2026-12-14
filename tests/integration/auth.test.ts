import { afterAll, beforeEach, describe, expect, it } from 'vitest'
import { usePrisma } from '~~/server/database/client'
import { createHttpClient, type HttpClient } from './helpers/http'
import {
  clearMailpitForDomain,
  extractVerificationCode,
  getMailpitMessage,
  listMailpitMessages,
  waitForMailpitMessages,
} from './helpers/mailpit'

interface AuthUser {
  id: string
  email: string
}

interface ErrorBody {
  statusCode?: number
  message?: string
}

const VALID_PASSWORD = 'Password123!'
const TEST_DOMAIN = 'auth-test.london-bikes.local'
const testEmail = (local: string) => `${local}@${TEST_DOMAIN}`

async function signupAndGetCode(client: HttpClient, email: string, password = VALID_PASSWORD) {
  const before = (await listMailpitMessages(TEST_DOMAIN)).length
  const res = await client.post<{ email: string }>('/api/auth/signup', { email, password })
  expect(res.status).toBe(201)
  const messages = await waitForMailpitMessages(before + 1, TEST_DOMAIN)
  const newest = messages[0]!
  const full = await getMailpitMessage(newest.ID)
  const code = extractVerificationCode(full.Text)
  return { res, message: full, code }
}

async function createVerifiedUser(email: string, password = VALID_PASSWORD) {
  const client = createHttpClient()
  const { code } = await signupAndGetCode(client, email, password)
  const verifyRes = await client.post<AuthUser>('/api/auth/verify-email', { email, code })
  expect(verifyRes.status).toBe(200)
  return { client, user: verifyRes.body, code }
}

describe('auth API integration', () => {
  const prisma = usePrisma()

  beforeEach(async () => {
    await prisma.user.deleteMany()
    await clearMailpitForDomain(TEST_DOMAIN)
  })

  afterAll(async () => {
    await prisma.user.deleteMany()
    await clearMailpitForDomain(TEST_DOMAIN)
    await prisma.$disconnect()
  })

  describe('end-to-end auth flow & Mailpit delivery', () => {
    it('completes signup → Mailpit code → verify-email → me → logout → login → me', async () => {
      const client = createHttpClient()
      const email = testEmail('rider')

      // 1. Signup sends verification email and does NOT set a session cookie
      const signupRes = await client.post<{ email: string }>('/api/auth/signup', {
        email,
        password: VALID_PASSWORD,
      })
      expect(signupRes.status).toBe(201)
      expect(signupRes.body).toEqual({ email })
      expect(client.getCookie('session')).toBeUndefined()

      // 2. Mailpit receives exactly 1 email with matching 6-digit code in text and HTML
      const messages = await waitForMailpitMessages(1, TEST_DOMAIN)
      expect(messages).toHaveLength(1)
      const mail = await getMailpitMessage(messages[0]!.ID)
      expect(mail.From.Address).toBe('no-reply@london-bikes.local')
      expect(mail.To.map(t => t.Address)).toEqual([email])
      expect(mail.Subject).toBe('Tu código de verificación')

      const textCode = extractVerificationCode(mail.Text)
      const htmlCode = extractVerificationCode(mail.HTML)
      expect(textCode).toBe(htmlCode)

      // 3. Verify email with the real code from Mailpit → sets HttpOnly SameSite=Lax session cookie
      const verifyRes = await client.post<AuthUser>('/api/auth/verify-email', {
        email,
        code: textCode,
      })
      expect(verifyRes.status).toBe(200)
      expect(verifyRes.body.email).toBe(email)
      expect(verifyRes.body.id).toBeTruthy()
      expect(client.getCookie('session')).toBeTruthy()

      const verifyCookieHeader = verifyRes.setCookies.find(c => c.startsWith('session='))
      expect(verifyCookieHeader).toBeDefined()
      expect(verifyCookieHeader!.toLowerCase()).toContain('httponly')
      expect(verifyCookieHeader!.toLowerCase()).toContain('samesite=lax')

      // 4. GET /api/auth/me works with the session from verify-email
      const meAfterVerify = await client.get<AuthUser>('/api/auth/me')
      expect(meAfterVerify.status).toBe(200)
      expect(meAfterVerify.body).toEqual(verifyRes.body)

      // 5. POST /api/auth/logout clears the session
      const logoutRes = await client.post<{ ok: boolean }>('/api/auth/logout')
      expect(logoutRes.status).toBe(200)
      expect(logoutRes.body).toEqual({ ok: true })
      expect(client.getCookie('session')).toBeUndefined()

      const meAfterLogout = await client.get<ErrorBody>('/api/auth/me')
      expect(meAfterLogout.status).toBe(401)

      // 6. POST /api/auth/login re-authenticates the verified user
      const loginRes = await client.post<AuthUser>('/api/auth/login', {
        email,
        password: VALID_PASSWORD,
      })
      expect(loginRes.status).toBe(200)
      expect(loginRes.body).toEqual(verifyRes.body)
      expect(client.getCookie('session')).toBeTruthy()

      const loginCookieHeader = loginRes.setCookies.find(c => c.startsWith('session='))
      expect(loginCookieHeader).toBeDefined()
      expect(loginCookieHeader!.toLowerCase()).toContain('httponly')
      expect(loginCookieHeader!.toLowerCase()).toContain('samesite=lax')

      // 7. GET /api/auth/me works with the session from login
      const meAfterLogin = await client.get<AuthUser>('/api/auth/me')
      expect(meAfterLogin.status).toBe(200)
      expect(meAfterLogin.body).toEqual(verifyRes.body)
    })
  })

  describe('POST /api/auth/signup', () => {
    it('rejects missing, empty, or wrong-type payloads with 400 and sends no email', async () => {
      const client = createHttpClient()
      const invalidPayloads: unknown[] = [
        {},
        { email: 'a@b.com' },
        { password: VALID_PASSWORD },
        { email: 123, password: VALID_PASSWORD },
        { email: 'a@b.com', password: null },
        { email: ['a@b.com'], password: VALID_PASSWORD },
      ]

      for (const payload of invalidPayloads) {
        const res = await client.post<ErrorBody>('/api/auth/signup', payload)
        expect(res.status).toBe(400)
      }

      expect(await listMailpitMessages(TEST_DOMAIN)).toHaveLength(0)
    })

    it('rejects malformed email addresses with 400 and sends no email', async () => {
      const client = createHttpClient()
      const badEmails = ['', '   ', 'not-an-email', '@auth-test.london-bikes.local', 'user@', 'user@domain', 'a b@auth-test.london-bikes.local']

      for (const email of badEmails) {
        const res = await client.post<ErrorBody>('/api/auth/signup', {
          email,
          password: VALID_PASSWORD,
        })
        expect(res.status).toBe(400)
      }

      expect(await listMailpitMessages(TEST_DOMAIN)).toHaveLength(0)
    })

    it('rejects passwords shorter than 8 characters with 400 and sends no email', async () => {
      const client = createHttpClient()
      const res = await client.post<ErrorBody>('/api/auth/signup', {
        email: testEmail('short'),
        password: '1234567',
      })
      expect(res.status).toBe(400)
      expect(await listMailpitMessages(TEST_DOMAIN)).toHaveLength(0)
    })

    it('rejects a password consisting only of spaces with 400', async () => {
      const client = createHttpClient()
      const res = await client.post<ErrorBody>('/api/auth/signup', {
        email: testEmail('spaces'),
        password: '        ',
      })
      expect(res.status).toBe(400)
      expect(await listMailpitMessages(TEST_DOMAIN)).toHaveLength(0)
    })

    it('rejects overly long passwords (> 128 chars) with 400', async () => {
      const client = createHttpClient()
      const res = await client.post<ErrorBody>('/api/auth/signup', {
        email: testEmail('huge'),
        password: 'a'.repeat(500),
      })
      expect(res.status).toBe(400)
      expect(await listMailpitMessages(TEST_DOMAIN)).toHaveLength(0)
    })

    it('normalizes email (trim + lowercase) in DB response and Mailpit recipient', async () => {
      const client = createHttpClient()
      const { res, message } = await signupAndGetCode(client, `  Mixed.User@${TEST_DOMAIN.toUpperCase()}  `)

      expect(res.body).toEqual({ email: testEmail('mixed.user') })
      expect(message.To.map(t => t.Address)).toEqual([testEmail('mixed.user')])
    })

    it('returns 409 email_already_registered for an already-verified email and sends no new email', async () => {
      await createVerifiedUser(testEmail('taken'))
      await clearMailpitForDomain(TEST_DOMAIN)

      const client = createHttpClient()
      const res = await client.post<ErrorBody>('/api/auth/signup', {
        email: `TAKEN@${TEST_DOMAIN}`,
        password: 'AnotherPassword1!',
      })

      expect(res.status).toBe(409)
      expect(res.body.message).toBe('email_already_registered')
      expect(await listMailpitMessages(TEST_DOMAIN)).toHaveLength(0)
    })

    it('allows re-signup for an unverified email, invalidates old code, and updates password', async () => {
      const client = createHttpClient()
      const email = 'retry@auth-test.london-bikes.local'
      const firstPassword = 'FirstPassword1!'
      const secondPassword = 'SecondPassword2!'

      const first = await signupAndGetCode(client, email, firstPassword)
      const second = await signupAndGetCode(client, email, secondPassword)

      // Old verification code must no longer work
      const oldCodeRes = await client.post<ErrorBody>('/api/auth/verify-email', {
        email,
        code: first.code,
      })
      expect(oldCodeRes.status).toBe(400)

      // New verification code succeeds
      const newCodeRes = await client.post<AuthUser>('/api/auth/verify-email', {
        email,
        code: second.code,
      })
      expect(newCodeRes.status).toBe(200)

      // Old password fails, new password succeeds
      const fresh = createHttpClient()
      const oldPassLogin = await fresh.post<ErrorBody>('/api/auth/login', {
        email,
        password: firstPassword,
      })
      expect(oldPassLogin.status).toBe(401)

      const newPassLogin = await fresh.post<AuthUser>('/api/auth/login', {
        email,
        password: secondPassword,
      })
      expect(newPassLogin.status).toBe(200)
    })

    it('handles concurrent signups for the same new email with 409 instead of 500', async () => {
      const email = 'race@auth-test.london-bikes.local'
      const responses = await Promise.all(
        Array.from({ length: 5 }, () =>
          createHttpClient().post('/api/auth/signup', { email, password: VALID_PASSWORD }),
        ),
      )

      const statuses = responses.map(r => r.status)
      expect(statuses).not.toContain(500)
      expect(statuses.every(s => s === 201 || s === 409)).toBe(true)
      expect(statuses).toContain(201)
    })
  })

  describe('POST /api/auth/verify-email', () => {
    it('rejects missing or empty email/code with 400', async () => {
      const client = createHttpClient()
      const payloads: unknown[] = [
        {},
        { email: 'a@b.com' },
        { code: '123456' },
        { email: '', code: '123456' },
        { email: 'a@b.com', code: '' },
        { email: 'a@b.com', code: 123456 },
      ]

      for (const payload of payloads) {
        const res = await client.post<ErrorBody>('/api/auth/verify-email', payload)
        expect(res.status).toBe(400)
      }
    })

    it('returns 400 invalid_or_expired_code for a non-existent user', async () => {
      const client = createHttpClient()
      const res = await client.post<ErrorBody>('/api/auth/verify-email', {
        email: 'ghost@auth-test.london-bikes.local',
        code: '123456',
      })
      expect(res.status).toBe(400)
      expect(res.body.message).toBe('invalid_or_expired_code')
      expect(client.getCookie('session')).toBeUndefined()
    })

    it('rejects a wrong code and does not set a session cookie', async () => {
      const client = createHttpClient()
      const email = 'wrongcode@auth-test.london-bikes.local'
      const { code } = await signupAndGetCode(client, email)
      const wrongCode = code === '000000' ? '999999' : '000000'

      const res = await client.post<ErrorBody>('/api/auth/verify-email', {
        email,
        code: wrongCode,
      })
      expect(res.status).toBe(400)
      expect(res.body.message).toBe('invalid_or_expired_code')
      expect(client.getCookie('session')).toBeUndefined()
    })

    it('trims surrounding whitespace on a valid code', async () => {
      const client = createHttpClient()
      const email = 'trimcode@auth-test.london-bikes.local'
      const { code } = await signupAndGetCode(client, email)

      const res = await client.post<AuthUser>('/api/auth/verify-email', {
        email: '  TRIMCODE@auth-test.london-bikes.local  ',
        code: `  ${code}  `,
      })
      expect(res.status).toBe(200)
      expect(res.body.email).toBe(email)
    })

    it('locks out the code after 5 failed attempts even if the 6th attempt is correct', async () => {
      const client = createHttpClient()
      const email = 'bruteforce@auth-test.london-bikes.local'
      const { code } = await signupAndGetCode(client, email)
      const wrongCode = code === '111111' ? '222222' : '111111'

      for (let i = 0; i < 5; i++) {
        const failRes = await client.post<ErrorBody>('/api/auth/verify-email', {
          email,
          code: wrongCode,
        })
        expect(failRes.status).toBe(400)
      }

      // 6th attempt with the real code must still fail
      const lockedRes = await client.post<ErrorBody>('/api/auth/verify-email', {
        email,
        code,
      })
      expect(lockedRes.status).toBe(400)
      expect(lockedRes.body.message).toBe('invalid_or_expired_code')
      expect(client.getCookie('session')).toBeUndefined()
    })

    it('rejects an expired verification code', async () => {
      const client = createHttpClient()
      const email = 'expired@auth-test.london-bikes.local'
      const { code } = await signupAndGetCode(client, email)

      await prisma.emailVerificationCode.updateMany({
        where: { user: { email } },
        data: { expiresAt: new Date(Date.now() - 60_000) },
      })

      const res = await client.post<ErrorBody>('/api/auth/verify-email', { email, code })
      expect(res.status).toBe(400)
      expect(res.body.message).toBe('invalid_or_expired_code')
    })

    it('rejects a valid code belonging to another user', async () => {
      const clientA = createHttpClient()
      const clientB = createHttpClient()
      const { code: codeA } = await signupAndGetCode(clientA, 'user-a@auth-test.london-bikes.local')
      await signupAndGetCode(clientB, 'user-b@auth-test.london-bikes.local')

      const res = await clientB.post<ErrorBody>('/api/auth/verify-email', {
        email: 'user-b@auth-test.london-bikes.local',
        code: codeA,
      })
      expect(res.status).toBe(400)
      expect(res.body.message).toBe('invalid_or_expired_code')
    })

    it('rejects fake or reused codes on an already-verified account with 400 (no user enumeration)', async () => {
      const { user, code } = await createVerifiedUser('verified@auth-test.london-bikes.local')

      const attacker = createHttpClient()
      const fakeRes = await attacker.post<ErrorBody>('/api/auth/verify-email', {
        email: user.email,
        code: '000000',
      })
      expect(fakeRes.status).toBe(400)
      expect(fakeRes.body.message).toBe('invalid_or_expired_code')

      const replayRes = await attacker.post<ErrorBody>('/api/auth/verify-email', {
        email: user.email,
        code,
      })
      expect(replayRes.status).toBe(400)
      expect(replayRes.body.message).toBe('invalid_or_expired_code')
    })
  })

  describe('POST /api/auth/login', () => {
    it('rejects missing or empty credentials with 400', async () => {
      const client = createHttpClient()
      const payloads: unknown[] = [
        {},
        { email: 'a@b.com' },
        { password: VALID_PASSWORD },
        { email: '', password: VALID_PASSWORD },
        { email: 'a@b.com', password: '' },
        { email: 42, password: VALID_PASSWORD },
      ]

      for (const payload of payloads) {
        const res = await client.post<ErrorBody>('/api/auth/login', payload)
        expect(res.status).toBe(400)
      }
    })

    it('returns 401 invalid credentials for a non-existent user', async () => {
      const client = createHttpClient()
      const res = await client.post<ErrorBody>('/api/auth/login', {
        email: 'nobody@auth-test.london-bikes.local',
        password: VALID_PASSWORD,
      })
      expect(res.status).toBe(401)
      expect(res.body.message).toBe('invalid credentials')
      expect(client.getCookie('session')).toBeUndefined()
    })

    it('returns verificationRequired, sends a new code via Mailpit, invalidates old code, and sets no cookie for an unverified user with the correct password', async () => {
      const client = createHttpClient()
      const email = testEmail('unverified')
      const { code: firstCode } = await signupAndGetCode(client, email, VALID_PASSWORD)
      await clearMailpitForDomain(TEST_DOMAIN)

      const res = await client.post<{ email: string, verificationRequired: boolean }>('/api/auth/login', {
        email,
        password: VALID_PASSWORD,
      })
      expect(res.status).toBe(200)
      expect(res.body).toEqual({ email, verificationRequired: true })
      expect(client.getCookie('session')).toBeUndefined()

      // A new verification email was sent via Mailpit
      const messages = await waitForMailpitMessages(1, TEST_DOMAIN)
      expect(messages).toHaveLength(1)
      const mail = await getMailpitMessage(messages[0]!.ID)
      const secondCode = extractVerificationCode(mail.Text)

      // Previous code is invalidated; new code completes verification
      const oldCodeRes = await client.post<ErrorBody>('/api/auth/verify-email', {
        email,
        code: firstCode,
      })
      expect(oldCodeRes.status).toBe(400)

      const newCodeRes = await client.post<AuthUser>('/api/auth/verify-email', {
        email,
        code: secondCode,
      })
      expect(newCodeRes.status).toBe(200)
      expect(client.getCookie('session')).toBeTruthy()
    })

    it('returns 401 and sends no email for an unverified user with the wrong password', async () => {
      const client = createHttpClient()
      const email = testEmail('unverified-wrongpass')
      await signupAndGetCode(client, email, VALID_PASSWORD)
      await clearMailpitForDomain(TEST_DOMAIN)

      const res = await client.post<ErrorBody>('/api/auth/login', {
        email,
        password: 'WrongPassword99!',
      })
      expect(res.status).toBe(401)
      expect(res.body.message).toBe('invalid credentials')
      expect(client.getCookie('session')).toBeUndefined()
      expect(await listMailpitMessages(TEST_DOMAIN)).toHaveLength(0)
    })

    it('returns 401 for a verified user with the wrong password or trailing space', async () => {
      await createVerifiedUser('checked@auth-test.london-bikes.local', VALID_PASSWORD)
      const client = createHttpClient()

      const wrong = await client.post<ErrorBody>('/api/auth/login', {
        email: 'checked@auth-test.london-bikes.local',
        password: 'WrongPassword99!',
      })
      expect(wrong.status).toBe(401)

      const trailingSpace = await client.post<ErrorBody>('/api/auth/login', {
        email: 'checked@auth-test.london-bikes.local',
        password: `${VALID_PASSWORD} `,
      })
      expect(trailingSpace.status).toBe(401)
      expect(client.getCookie('session')).toBeUndefined()
    })

    it('accepts login with uppercase/padded email for a verified user', async () => {
      const { user } = await createVerifiedUser('case@auth-test.london-bikes.local', VALID_PASSWORD)
      const client = createHttpClient()

      const res = await client.post<AuthUser>('/api/auth/login', {
        email: '  CASE@Auth-Test.London-Bikes.LOCAL  ',
        password: VALID_PASSWORD,
      })
      expect(res.status).toBe(200)
      expect(res.body).toEqual(user)
      expect(client.getCookie('session')).toBeTruthy()
    })
  })

  describe('GET /api/auth/me & POST /api/auth/logout', () => {
    it('returns 401 not_authenticated without a session cookie', async () => {
      const client = createHttpClient()
      const res = await client.get<ErrorBody>('/api/auth/me')
      expect(res.status).toBe(401)
      expect(res.body.message).toBe('not_authenticated')
    })

    it('returns 401 (never 500) when the session cookie is tampered or garbage', async () => {
      const client = createHttpClient()
      for (const badCookie of ['garbage-value', 'Fe26.2**tampered**payload', '']) {
        client.setCookie('session', badCookie)
        const res = await client.get<ErrorBody>('/api/auth/me')
        expect(res.status).toBe(401)
      }
    })

    it('allows POST /api/auth/logout idempotently even without a session', async () => {
      const client = createHttpClient()
      const res = await client.post<{ ok: boolean }>('/api/auth/logout')
      expect(res.status).toBe(200)
      expect(res.body).toEqual({ ok: true })
    })

    it('returns 401 from /api/auth/me if the user was deleted from the database', async () => {
      const { client, user } = await createVerifiedUser('deleted@auth-test.london-bikes.local')

      const beforeDelete = await client.get<AuthUser>('/api/auth/me')
      expect(beforeDelete.status).toBe(200)

      await prisma.user.delete({ where: { id: user.id } })

      const afterDelete = await client.get<ErrorBody>('/api/auth/me')
      expect(afterDelete.status).toBe(401)
      expect(afterDelete.body.message).toBe('not_authenticated')
    })
  })

  describe('POST /api/auth/resend-verification', () => {
    it('rejects missing, non-string, or invalid email payloads with 400 and sends no email', async () => {
      const client = createHttpClient()
      const invalidPayloads: unknown[] = [
        {},
        { email: '' },
        { email: '   ' },
        { email: 'not-an-email' },
        { email: 123 },
        { email: null },
      ]

      for (const payload of invalidPayloads) {
        const res = await client.post<ErrorBody>('/api/auth/resend-verification', payload)
        expect(res.status).toBe(400)
        expect(res.body.message).toBe('invalid_email')
      }
      expect(await listMailpitMessages(TEST_DOMAIN)).toHaveLength(0)
    })

    it('returns 200 and sends no email for unknown or already-verified accounts (no user enumeration)', async () => {
      const { user } = await createVerifiedUser(testEmail('resend-verified'))
      await clearMailpitForDomain(TEST_DOMAIN)

      const client = createHttpClient()
      const unknownRes = await client.post<{ ok: boolean }>('/api/auth/resend-verification', {
        email: testEmail('resend-nobody'),
      })
      expect(unknownRes.status).toBe(200)
      expect(unknownRes.body).toEqual({ ok: true })

      const verifiedRes = await client.post<{ ok: boolean }>('/api/auth/resend-verification', {
        email: user.email,
      })
      expect(verifiedRes.status).toBe(200)
      expect(verifiedRes.body).toEqual({ ok: true })

      expect(await listMailpitMessages(TEST_DOMAIN)).toHaveLength(0)
    })

    it('returns 429 with retryAfter when called during the 60s cooldown and sends no email', async () => {
      const client = createHttpClient()
      const email = testEmail('resend-cooldown')
      await signupAndGetCode(client, email)
      await clearMailpitForDomain(TEST_DOMAIN)

      const res = await client.post<ErrorBody & { data?: { retryAfter?: number } }>('/api/auth/resend-verification', {
        email,
      })
      expect(res.status).toBe(429)
      expect(res.body.message).toBe('too_many_requests')
      expect(res.body.data?.retryAfter).toBeGreaterThan(0)
      expect(res.body.data?.retryAfter).toBeLessThanOrEqual(60)
      expect(await listMailpitMessages(TEST_DOMAIN)).toHaveLength(0)
    })

    it('sends a new code after cooldown, invalidates old code, allows verification, and re-enforces cooldown', async () => {
      const client = createHttpClient()
      const email = testEmail('resend-ok')
      const { code: firstCode } = await signupAndGetCode(client, email)
      await clearMailpitForDomain(TEST_DOMAIN)

      // Backdate previous code past the 60s cooldown
      await prisma.emailVerificationCode.updateMany({
        where: { user: { email } },
        data: { createdAt: new Date(Date.now() - 61_000) },
      })

      const resendRes = await client.post<{ ok: boolean }>('/api/auth/resend-verification', {
        email: `  ${email.toUpperCase()}  `,
      })
      expect(resendRes.status).toBe(200)
      expect(resendRes.body).toEqual({ ok: true })
      expect(client.getCookie('session')).toBeUndefined()

      // Immediately calling resend again hits 429
      const secondResend = await client.post<ErrorBody>('/api/auth/resend-verification', { email })
      expect(secondResend.status).toBe(429)
      expect(secondResend.body.message).toBe('too_many_requests')

      // Mailpit received exactly one new code
      const messages = await waitForMailpitMessages(1, TEST_DOMAIN)
      expect(messages).toHaveLength(1)
      const mail = await getMailpitMessage(messages[0]!.ID)
      const secondCode = extractVerificationCode(mail.Text)

      // Old code is invalidated; new code verifies and sets session
      const oldVerify = await client.post<ErrorBody>('/api/auth/verify-email', { email, code: firstCode })
      expect(oldVerify.status).toBe(400)

      const newVerify = await client.post<AuthUser>('/api/auth/verify-email', { email, code: secondCode })
      expect(newVerify.status).toBe(200)
      expect(newVerify.body.email).toBe(email)
      expect(client.getCookie('session')).toBeTruthy()
    })

    it('serializes concurrent resend requests so only one succeeds and the rest get 429', async () => {
      const client = createHttpClient()
      const email = testEmail('resend-concurrent')
      await signupAndGetCode(client, email)
      await clearMailpitForDomain(TEST_DOMAIN)

      await prisma.emailVerificationCode.updateMany({
        where: { user: { email } },
        data: { createdAt: new Date(Date.now() - 61_000) },
      })

      const responses = await Promise.all([
        createHttpClient().post('/api/auth/resend-verification', { email }),
        createHttpClient().post('/api/auth/resend-verification', { email }),
        createHttpClient().post('/api/auth/resend-verification', { email }),
      ])

      const statuses = responses.map(r => r.status).sort((a, b) => a - b)
      expect(statuses).toEqual([200, 429, 429])

      const messages = await waitForMailpitMessages(1, TEST_DOMAIN)
      expect(messages).toHaveLength(1)
    })
  })
})
