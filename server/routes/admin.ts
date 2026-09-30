import type { AuthService } from '../auth/service.js'
import { parseSessionCookie } from '../http/cookies.js'
import { JsonRequestError, jsonResponse, parseJsonObject } from '../http/json.js'
import { checkAccountIdentity } from '../http/account-identity.js'
import {
  AdminDomainError,
  isAdminDomainError,
  type AdminService,
} from '../admin/service.js'
import type { UserStatus } from '../db/types.js'
import { isUserStatus } from '../db/types.js'

export interface AdminRouteDependencies {
  readonly auth: AuthService
  readonly admin: AdminService
}

type AdminPath =
  | { readonly kind: 'list' }
  | { readonly kind: 'detail'; readonly id: string }
  | { readonly kind: 'action'; readonly id: string; readonly action: 'approve' | 'reject' | 'suspend' | 'restore' }

const isAdminNamespace = (pathname: string): boolean => (
  pathname === '/api/admin' || pathname.startsWith('/api/admin/')
)

const internalError = (): Response => jsonResponse({
  error: { code: 'internal_error', message: '服务器暂时不可用' },
}, 500)

const domainStatus = (code: AdminDomainError['code']): number => {
  switch (code) {
    case 'admin_forbidden':
      return 403
    case 'user_not_found':
      return 404
    case 'invalid_status_transition':
      return 409
    case 'reason_required':
    case 'invalid_reason':
    case 'invalid_status':
      return 422
    case 'internal_error':
      return 500
  }
}

const errorResponse = (error: unknown): Response => {
  if (error instanceof JsonRequestError) {
    return jsonResponse({ error: { code: error.code, message: error.message } }, error.status)
  }
  if (isAdminDomainError(error)) {
    return jsonResponse({ error: { code: error.code, message: error.message } }, domainStatus(error.code))
  }
  return internalError()
}

const decodeId = (encoded: string): string => {
  try {
    const decoded = decodeURIComponent(encoded)
    if (decoded.length === 0 || decoded.includes('/')) return ''
    return decoded
  } catch {
    return ''
  }
}

const matchPath = (pathname: string): AdminPath | null => {
  if (pathname === '/api/admin/users') return { kind: 'list' }
  const segments = pathname.split('/')
  if (segments.length !== 5 && segments.length !== 6) return null
  if (segments[1] !== 'api' || segments[2] !== 'admin' || segments[3] !== 'users') return null
  const id = decodeId(segments[4] ?? '')
  if (segments.length === 5) return { kind: 'detail', id }
  const action = segments[5]
  if (action !== 'approve' && action !== 'reject' && action !== 'suspend' && action !== 'restore') return null
  return { kind: 'action', id, action }
}

const readStatus = (request: Request): UserStatus | undefined => {
  const values = new URL(request.url).searchParams.getAll('status')
  if (values.length === 0) return undefined
  if (values.length !== 1 || !isUserStatus(values[0])) throw new AdminDomainError('invalid_status')
  return values[0]
}

const unauthenticated = (): Response => jsonResponse({
  error: { code: 'unauthenticated', message: '请先登录' },
}, 401)

export const handleAdminRoute = async (
  request: Request,
  dependencies: AdminRouteDependencies,
): Promise<Response | null> => {
  const pathname = new URL(request.url).pathname
  if (!isAdminNamespace(pathname)) return null

  try {
    // Authenticate the complete namespace before matching routes or methods;
    // unknown authorized requests can still fall through to the app 404.
    const token = parseSessionCookie(request.headers.get('cookie'))
    const authenticated = dependencies.auth.authenticate(token)
    if (authenticated === null) return unauthenticated()
    if (authenticated.user.role !== 'admin' || authenticated.user.status !== 'approved') {
      throw new AdminDomainError('admin_forbidden')
    }
    const actorId = authenticated.user.id
    const identityError = checkAccountIdentity(request, actorId)
    if (identityError !== null) return identityError
    const route = matchPath(pathname)
    if (route === null) return null

    // Unsupported methods are outside the fixed route contract and should use
    // the app's exact not-found response after authorization.
    if ((route.kind === 'list' || route.kind === 'detail') && request.method !== 'GET') return null
    if (route.kind === 'action' && request.method !== 'POST') return null

    if (route.kind === 'list') {
      return jsonResponse({ users: dependencies.admin.list(readStatus(request)) })
    }

    if (route.kind === 'detail') {
      return jsonResponse(dependencies.admin.detail(route.id))
    }

    let user
    switch (route.action) {
      case 'approve':
        user = dependencies.admin.approve(actorId, route.id)
        break
      case 'reject': {
        const body = await parseJsonObject(request)
        user = dependencies.admin.reject(actorId, route.id, body.reason as string)
        break
      }
      case 'suspend': {
        const body = await parseJsonObject(request)
        user = dependencies.admin.suspend(actorId, route.id, body.reason as string)
        break
      }
      case 'restore':
        user = dependencies.admin.restore(actorId, route.id)
        break
    }
    return jsonResponse({ user })
  } catch (error) {
    return errorResponse(error)
  }
}

export const adminRoutes = handleAdminRoute
