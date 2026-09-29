import type { ServerConfig } from './config.js'
import type { AuthService } from './auth/service.js'
import { handleAuthRoute } from './routes/auth.js'
import { jsonResponse } from './http/json.js'

export type ApiApp = (request: Request) => Promise<Response>

export interface AppDependencies {
  readonly config: ServerConfig
  readonly auth: AuthService
}

export const createApiApp = (dependencies?: AppDependencies): ApiApp => async (request) => {
  const url = new URL(request.url)

  if (request.method === 'GET' && url.pathname === '/api/health') {
    return jsonResponse({ ok: true, service: 'sql-buddy-api' }, 200)
  }

  if (dependencies !== undefined) {
    const authResponse = await handleAuthRoute(request, dependencies)
    if (authResponse !== null) return authResponse
  }

  return jsonResponse({
    error: {
      code: 'not_found',
      message: '接口不存在',
    },
  }, 404)
}
