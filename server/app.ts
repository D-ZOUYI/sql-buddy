import { randomUUID } from 'node:crypto'
import type { ServerConfig } from './config.js'
import type { AuthService } from './auth/service.js'
import type { AdminService } from './admin/service.js'
import { handleAuthRoute } from './routes/auth.js'
import { handleAdminRoute } from './routes/admin.js'
import type { ProgressService } from './progress/service.js'
import { handleProgressRoute } from './routes/progress.js'
import { jsonResponse } from './http/json.js'
import { createRequestLimiter, type RequestLimiter } from './http/rate-limit.js'
import {
  ensureRequestContext,
  markRequestLogged,
  requestIsTransportManaged,
  type RequestIdFactory,
  type RequestLogger,
} from './http/request-context.js'

export type ApiApp = (request: Request) => Promise<Response>

export interface AppDependencies {
  readonly config: ServerConfig
  readonly auth: AuthService
  readonly admin: AdminService
  readonly progress: ProgressService
  readonly limiter?: RequestLimiter
  readonly logger?: RequestLogger
  readonly requestIdFactory?: RequestIdFactory
}

const DEFAULT_CONFIG: ServerConfig = {
  host: '127.0.0.1',
  port: 8787,
  databasePath: ':memory:',
  allowedOrigin: 'http://127.0.0.1:5173',
  production: false,
}

const DEFAULT_LOGGER: RequestLogger = (entry) => {
  try {
    console.log(JSON.stringify(entry))
  } catch {
    // Logging must never affect delivery.
  }
}

const internalError = (): Response => jsonResponse({
  error: { code: 'internal_error', message: '服务器暂时不可用' },
}, 500)

const originForbidden = (): Response => jsonResponse({
  error: { code: 'origin_forbidden', message: '请求来源不被允许' },
}, 403)

const attachRequestId = (response: Response, requestId: string): Response => {
  try {
    response.headers.set('x-request-id', requestId)
    return response
  } catch {
    const headers = new Headers(response.headers)
    headers.set('x-request-id', requestId)
    return new Response(response.body, {
      status: response.status,
      statusText: response.statusText,
      headers,
    })
  }
}

const pathnameOf = (request: Request): string => {
  try {
    return new URL(request.url).pathname
  } catch {
    return '/'
  }
}

const isMutation = (method: string): boolean => method === 'POST' || method === 'PUT' || method === 'PATCH'

const logResponse = (
  request: Request,
  response: Response,
  requestId: string,
  logger: RequestLogger,
): void => {
  if (requestIsTransportManaged(request)) return
  try {
    logger({
      method: request.method,
      pathname: pathnameOf(request),
      status: response.status,
      requestId,
    })
  } catch {
    // Logging must never change the response.
  }
  markRequestLogged(request)
}

export const createApiApp = (dependencies?: AppDependencies): ApiApp => {
  const config = dependencies?.config ?? DEFAULT_CONFIG
  const limiter = dependencies?.limiter ?? createRequestLimiter(10, 15 * 60 * 1000)
  const logger = dependencies?.logger ?? DEFAULT_LOGGER
  const requestIdFactory = dependencies?.requestIdFactory ?? randomUUID

  return async (request) => {
    const context = ensureRequestContext(request, requestIdFactory)
    const requestId = context.requestId as string
    let response: Response
    try {
      // Origin is checked before URL route matching and before anything that can
      // parse or mutate the request body.
      if (isMutation(request.method) && request.headers.get('origin') !== config.allowedOrigin) {
        response = originForbidden()
      } else {
        const url = new URL(request.url)

        if ((request.method === 'GET' || request.method === 'HEAD') && url.pathname === '/api/health') {
          response = jsonResponse({ ok: true, service: 'sql-buddy-api' }, 200)
        } else if (dependencies !== undefined) {
          const routeDependencies = {
            ...dependencies,
            limiter,
            clientIp: context.clientIp,
          }
          const authResponse = await handleAuthRoute(request, routeDependencies)
          if (authResponse !== null) response = authResponse
          else {
            const adminResponse = await handleAdminRoute(request, routeDependencies)
            if (adminResponse !== null) response = adminResponse
            else {
              const progressResponse = await handleProgressRoute(request, routeDependencies)
              if (progressResponse !== null) response = progressResponse
              else response = jsonResponse({
                error: { code: 'not_found', message: '接口不存在' },
              }, 404)
            }
          }
        } else {
          response = jsonResponse({
            error: { code: 'not_found', message: '接口不存在' },
          }, 404)
        }
      }
    } catch {
      response = internalError()
    }

    const withId = attachRequestId(response, requestId)
    logResponse(request, withId, requestId, logger)
    return withId
  }
}
