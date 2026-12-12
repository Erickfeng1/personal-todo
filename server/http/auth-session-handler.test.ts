import { afterEach, describe, expect, it, vi } from 'vitest'
import { hashPassword } from '../auth/password-hash'
import { createAuthSessionHandler } from './auth-session-handler'

afterEach(() => vi.unstubAllEnvs())

async function configure() {
  vi.stubEnv(
    'SINGLE_USER_PASSWORD_HASH',
    await hashPassword('correct horse battery staple')
  )
  vi.stubEnv(
    'SINGLE_USER_SESSION_SECRET',
    'a-session-secret-that-is-long-enough'
  )
  vi.stubEnv('SINGLE_USER_ID', 'single-user')
  vi.stubEnv('APP_ORIGINS', 'https://todo.example')
}

describe('auth session handler', () => {
  it('rejects wrong origins before password verification', async () => {
    await configure()
    const rateLimiter = {
      isLocked: vi.fn(),
      recordFailure: vi.fn(),
      reset: vi.fn()
    }
    const handler = createAuthSessionHandler(rateLimiter)
    const response = await handler(
      new Request('https://todo.example/api/auth/session', {
        method: 'POST',
        headers: {
          origin: 'https://evil.example',
          'content-type': 'application/json'
        },
        body: JSON.stringify({ password: 'correct horse battery staple' })
      })
    )
    expect(response.status).toBe(403)
    expect(rateLimiter.isLocked).not.toHaveBeenCalled()
  })

  it('sets a session only for the correct password', async () => {
    await configure()
    const rateLimiter = {
      isLocked: vi.fn().mockResolvedValue(false),
      recordFailure: vi.fn().mockResolvedValue(undefined),
      reset: vi.fn().mockResolvedValue(undefined)
    }
    const handler = createAuthSessionHandler(rateLimiter)
    const response = await handler(
      new Request('https://todo.example/api/auth/session', {
        method: 'POST',
        headers: {
          origin: 'https://todo.example',
          'content-type': 'application/json'
        },
        body: JSON.stringify({ password: 'correct horse battery staple' })
      })
    )
    expect(response.status).toBe(200)
    expect(response.headers.get('set-cookie')).toContain('HttpOnly')
    expect(rateLimiter.reset).toHaveBeenCalledOnce()
  })

  it('returns 429 while the fingerprint is locked', async () => {
    await configure()
    const handler = createAuthSessionHandler({
      isLocked: vi.fn().mockResolvedValue(true),
      recordFailure: vi.fn(),
      reset: vi.fn()
    })
    const response = await handler(
      new Request('https://todo.example/api/auth/session', {
        method: 'POST',
        headers: {
          origin: 'https://todo.example',
          'content-type': 'application/json'
        },
        body: JSON.stringify({ password: 'anything' })
      })
    )
    expect(response.status).toBe(429)
  })
})

it('requires a session and permits only one concurrent password replacement', async () => {
  await configure()
  let storedHash: string | null = null
  const replace = vi.fn(
    async (_owner: string, expected: string | null, next: string) => {
      await Promise.resolve()
      if (storedHash !== expected) return false
      storedHash = next
      return true
    }
  )
  const handler = createAuthSessionHandler(
    {
      isLocked: vi.fn().mockResolvedValue(false),
      recordFailure: vi.fn(),
      reset: vi.fn()
    },
    { read: () => Promise.resolve(storedHash), replace }
  )
  const request = (method: string, body: object, cookie = '') =>
    new Request('https://todo.example/api/auth/session', {
      method,
      headers: { origin: 'https://todo.example', cookie },
      body: JSON.stringify(body)
    })
  const password = 'correct horse battery staple'
  const change = { password, newPassword: 'Testpass12' }
  expect((await handler(request('PATCH', change))).status).toBe(401)
  const login = await handler(request('POST', { password }))
  const cookie = login.headers.get('set-cookie')?.split(';')[0] ?? ''
  for (const newPassword of ['Testpass1', 'abcdefghij', '1234567890']) {
    expect(
      (await handler(request('PATCH', { password, newPassword }, cookie)))
        .status
    ).toBe(400)
  }
  expect(replace).not.toHaveBeenCalled()
  const responses = await Promise.all([
    handler(request('PATCH', change, cookie)),
    handler(request('PATCH', change, cookie))
  ])
  expect(responses.map(({ status }) => status).sort()).toEqual([200, 409])
  expect((await handler(request('POST', { password }))).status).toBe(401)
})
