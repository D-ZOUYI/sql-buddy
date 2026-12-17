import type { ServerConfig } from '../config.js'
import type { AuthService } from '../auth/service.js'
import { AuthDomainError, isAuthDomainError } from '../auth/service.js'
import { normalizeUsername } from '../auth/username.js'
import { clearSessionCookie, parseSessionCookie, serializeSessionCookie } from '../http/cookies.js'
import {
  JsonRequestError,
  jsonResponse,
  noContentResponse,
  parseJsonObject,
} from '../http/json.js'
import type { RequestLimiter } from '../http/rate-limit.js'
import { checkAccountIdentity } from '../http/account-identity.js'

export interface AuthRouteDependencies {
  readonly config: ServerConfig
  readonly auth: AuthService
  readonly limiter?: RequestLimiter
  readonly clientIp?: string
}

const internalError = (): Response => jsonResponse({
  error: { code: 'internal_error', message: '服务器暂时不可用' },
}, 500)

const domainStatus = (code: AuthDomainError['code']): number => {
  switch (code) {
    case 'invalid_credentials':
      return 401
    case 'username_taken':
      return 409
    case 'application_not_rejected':
      return 403
    case 'invalid_input':
    case 'invalid_username':
    case 'invalid_password':
    case 'password_mismatch':
    case 'invalid_application_reason':
      return 422
    case 'user_not_found':
      return 404
    case 'internal_error':
      return 500
  }
}

const errorResponse = (error: unknown): Response => {
  if (error instanceof JsonRequestError) {
    return jsonResponse({ error: { code: error.code, message: error.message } }, error.status)
  }
  if (isAuthDomainError(error)) {
    return jsonResponse({ error: { code: error.code, message: error.message } }, domainStatus(error.code))
  }
  return internalError()
}

const sessionCookieHeaders = (config: ServerConfig, token: string): Headers => {
  const headers = new Headers()
  headers.append('set-cookie', serializeSessionCookie(token, config))
  return headers
}

const usernameKeyForLimit = (value: unknown): string => {
  try {
    return normalizeUsername(value as string).key
  } catch {
    return '__invalid_username__'
  }
}

const rateLimited = (): Response => jsonResponse({
  error: { code: 'rate_limited', message: '请求过于频繁，请稍后再试' },
}, 429)

export const handleAuthRoute = async (
  request: Request,
  dependencies: AuthRouteDependencies,
): Promise<Response | null> => {
  const path = new URL(request.url).pathname
  const token = parseSessionCookie(request.headers.get('cookie'))

  try {
    if (request.method === 'POST' && path === '/api/auth/register') {
      const body = await parseJsonObject(request)
      if (dependencies.limiter !== undefined && !dependencies.limiter.consume(
        'register',
        dependencies.clientIp ?? 'unknown',
        usernameKeyForLimit(body.username),
      )) return rateLimited()
      const result = await dependencies.auth.register({
        username: body.username as string,
        password: body.password as string,
        confirmPassword: body.confirmPassword as string,
        reason: body.reason as string,
      })
      return jsonResponse({ user: result.user, expiresAt: result.expiresAt }, 201, sessionCookieHeaders(dependencies.config, result.token))
    }

    if (request.method === 'POST' && path === '/api/auth/login') {
      const body = await parseJsonObject(request)
      if (dependencies.limiter !== undefined && !dependencies.limiter.consume(
        'login',
        dependencies.clientIp ?? 'unknown',
        usernameKeyForLimit(body.username),
      )) return rateLimited()
      const result = await dependencies.auth.login({
        username: body.username as string,
        password: body.password as string,
      })
      return jsonResponse({ user: result.user, expiresAt: result.expiresAt }, 200, sessionCookieHeaders(dependencies.config, result.token))
    }

    if (request.method === 'POST' && path === '/api/auth/logout') {
      const authenticated = dependencies.auth.authenticate(token)
      if (authenticated !== null) {
        const identityError = checkAccountIdentity(request, authenticated.user.id)
        if (identityError !== null) return identityError
      }
      dependencies.auth.logout(token)
      return noContentResponse({ 'set-cookie': clearSessionCookie(dependencies.config) })
    }

    if (request.method === 'GET' && path === '/api/auth/session') {
      const authenticated = dependencies.auth.authenticate(token)
      return jsonResponse({
        user: authenticated?.user ?? null,
        expiresAt: authenticated?.expiresAt ?? null,
      })
    }

    if (request.method === 'PATCH' && path === '/api/auth/application') {
      const authenticated = dependencies.auth.authenticate(token)
      if (authenticated === null) {
        return jsonResponse({ error: { code: 'unauthenticated', message: '请先登录' } }, 401)
      }
      const identityError = checkAccountIdentity(request, authenticated.user.id)
      if (identityError !== null) return identityError
      const body = await parseJsonObject(request)
      const user = dependencies.auth.resubmit(authenticated.user.id, body.reason as string)
      return jsonResponse({ user })
    }
  } catch (error) {
    return errorResponse(error)
  }

  return null
}

export const authRoutes = handleAuthRoute
