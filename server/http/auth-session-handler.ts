import {
  ACCESS_PASSWORD_MIN_LENGTH,
  hasRequiredPasswordCharacters
} from '../../src/domain/shared/access-password.js'
import { z } from 'zod'
import type { LoginRateLimiter } from '../db/login-rate-limit.js'
import { parseAuthEnv } from '../env.js'
import { errorResponse, jsonResponse } from './responses.js'
import { hasAuthorizedOrigin, requestFingerprint } from './request-security.js'
import type { SingleUserPasswordStore } from '../db/single-user-password.js'
import { hashPassword, verifyPassword } from '../auth/password-hash.js'
import {
  clearSessionCookie,
  createSessionCookie,
  createSessionToken,
  passwordSessionSecret,
  createSingleUserAuthVerifier
} from '../auth/single-user-session.js'

const loginSchema = z.object({ password: z.string().min(1).max(1024) }).strict()

const changeSchema = loginSchema.extend({
  newPassword: z
    .string()
    .min(ACCESS_PASSWORD_MIN_LENGTH)
    .max(1024)
    .refine(hasRequiredPasswordCharacters)
})

export function createAuthSessionHandler(
  rateLimiter: LoginRateLimiter,
  passwords?: SingleUserPasswordStore
) {
  return async function handle(request: Request): Promise<Response> {
    const environment = parseAuthEnv()
    const secureCookie =
      environment.VERCEL_ENV !== undefined &&
      environment.VERCEL_ENV !== 'development'
    const auth = createSingleUserAuthVerifier(passwords)

    if (request.method === 'GET') {
      return jsonResponse({
        authenticated: (await auth.authenticate(request)) !== null
      })
    }

    if (!hasAuthorizedOrigin(request, environment)) {
      return errorResponse(403, 'ORIGIN_NOT_ALLOWED')
    }

    if (request.method === 'DELETE') {
      return jsonResponse(
        { authenticated: false },
        { headers: { 'set-cookie': clearSessionCookie(secureCookie) } }
      )
    }

    const changing = request.method === 'PATCH' && passwords
    if (changing && !(await auth.authenticate(request))) {
      return errorResponse(401, 'UNAUTHORIZED')
    }
    if (request.method !== 'POST' && !changing)
      return errorResponse(405, 'METHOD_NOT_ALLOWED')

    const fingerprint = requestFingerprint(
      request,
      environment.SINGLE_USER_SESSION_SECRET
    )
    if (await rateLimiter.isLocked(fingerprint)) {
      return errorResponse(429, 'LOGIN_RATE_LIMITED')
    }

    let input: z.infer<typeof loginSchema>
    let newPassword: string | undefined
    try {
      const body: unknown = await request.json()
      if (changing) {
        const change = changeSchema.parse(body)
        input = change
        newPassword = change.newPassword
        if (input.password === newPassword)
          return errorResponse(400, 'PASSWORD_UNCHANGED')
      } else {
        input = loginSchema.parse(body)
      }
    } catch {
      return errorResponse(400, 'INVALID_REQUEST')
    }

    let storedHash = (await passwords?.read(environment.SINGLE_USER_ID)) ?? null
    const valid = await verifyPassword(
      input.password,
      storedHash ?? environment.SINGLE_USER_PASSWORD_HASH
    )
    if (!valid) {
      await rateLimiter.recordFailure(fingerprint)
      return errorResponse(401, 'INVALID_PASSWORD')
    }

    await rateLimiter.reset(fingerprint)
    if (changing && newPassword !== undefined) {
      const nextHash = await hashPassword(newPassword)
      if (
        !(await changing.replace(
          environment.SINGLE_USER_ID,
          storedHash,
          nextHash
        ))
      ) {
        return errorResponse(409, 'PASSWORD_CHANGED')
      }
      storedHash = nextHash
    }
    const token = createSessionToken(
      environment.SINGLE_USER_ID,
      passwordSessionSecret(environment.SINGLE_USER_SESSION_SECRET, storedHash)
    )
    return jsonResponse(
      { authenticated: true },
      { headers: { 'set-cookie': createSessionCookie(token, secureCookie) } }
    )
  }
}
