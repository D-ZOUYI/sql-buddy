import type { AuthService } from '../auth/service.js'
import {
  isProgressDomainError,
  ProgressDomainError,
  type ProgressService,
} from '../progress/service.js'
import { parseSessionCookie } from '../http/cookies.js'
import { JsonRequestError, jsonResponse, parseJsonObject } from '../http/json.js'
import { checkAccountIdentity } from '../http/account-identity.js'

export interface ProgressRouteDependencies {
  readonly auth: AuthService
  readonly progress: ProgressService
}

const isProgressNamespace = (pathname: string): boolean => (
  pathname === '/api/progress' || pathname.startsWith('/api/progress/')
)

const unauthorized = (): Response => jsonResponse({
  error: { code: 'unauthenticated', message: '请先登录' },
}, 401)

const notApproved = (): Response => jsonResponse({
  error: { code: 'account_not_approved', message: 'account_not_approved' },
}, 403)

const internalError = (): Response => jsonResponse({
  error: { code: 'internal_error', message: '服务器暂时不可用' },
}, 500)

const statusFor = (code: ProgressDomainError['code']): number => {
  switch (code) {
    case 'account_not_approved': return 403
    case 'progress_conflict':
    case 'import_already_decided':
    case 'import_requires_initial_progress': return 409
    case 'invalid_progress_state':
    case 'invalid_base_revision':
    case 'invalid_import_choice':
    case 'invalid_input': return 422
    case 'progress_too_large': return 413
    case 'invalid_progress_snapshot':
    case 'internal_error': return 500
  }
}

const errorResponse = (error: unknown): Response => {
  if (error instanceof JsonRequestError) {
    return jsonResponse({ error: { code: error.code, message: error.message } }, error.status)
  }
  if (isProgressDomainError(error)) {
    if (error.code === 'invalid_progress_snapshot' || error.code === 'internal_error') return internalError()
    return jsonResponse({ error: { code: error.code, message: error.message } }, statusFor(error.code))
  }
  return internalError()
}

const hasOnly = (body: Record<string, unknown>, keys: readonly string[]): boolean => {
  const allowed = new Set(keys)
  return Object.keys(body).every((key) => allowed.has(key))
}

const hasSafeRevision = (value: unknown): value is number => Number.isSafeInteger(value) && (value as number) >= 0

const invalidInput = (): never => { throw new ProgressDomainError('invalid_input') }
const invalidRevision = (): never => { throw new ProgressDomainError('invalid_base_revision') }

export const handleProgressRoute = async (
  request: Request,
  dependencies: ProgressRouteDependencies,
): Promise<Response | null> => {
  const pathname = new URL(request.url).pathname
  if (!isProgressNamespace(pathname)) return null

  try {
    const authenticated = dependencies.auth.authenticate(parseSessionCookie(request.headers.get('cookie')))
    if (authenticated === null) return unauthorized()
    if (authenticated.user.status !== 'approved') return notApproved()
    const userId = authenticated.user.id
    const identityError = checkAccountIdentity(request, userId)
    if (identityError !== null) return identityError

    if (pathname === '/api/progress' && request.method === 'GET') {
      return jsonResponse(dependencies.progress.load(userId))
    }

    if (pathname === '/api/progress' && request.method === 'PUT') {
      const body = await parseJsonObject(request)
      const baseRevision = body.baseRevision
      if (!hasOnly(body, ['baseRevision', 'state'])) invalidInput()
      if (!hasSafeRevision(baseRevision)) invalidRevision()
      if (!Object.prototype.hasOwnProperty.call(body, 'state')) invalidInput()
      return jsonResponse(dependencies.progress.save(userId, baseRevision as number, body.state))
    }

    if (pathname === '/api/progress/import' && request.method === 'POST') {
      const body = await parseJsonObject(request)
      if (body.choice === 'local') {
        if (!hasOnly(body, ['choice', 'state']) || !('state' in body)) invalidInput()
        return jsonResponse(dependencies.progress.decideImport(userId, 'local', body.state))
      }
      if (body.choice === 'cloud') {
        if (!hasOnly(body, ['choice'])) invalidInput()
        return jsonResponse(dependencies.progress.decideImport(userId, 'cloud'))
      }
      invalidInput()
    }

    if (pathname === '/api/progress/reset' && request.method === 'POST') {
      const body = await parseJsonObject(request)
      const baseRevision = body.baseRevision
      if (!hasOnly(body, ['baseRevision'])) invalidInput()
      if (!hasSafeRevision(baseRevision)) invalidRevision()
      return jsonResponse(dependencies.progress.reset(userId, baseRevision as number))
    }

    return null
  } catch (error) {
    return errorResponse(error)
  }
}

export const progressRoutes = handleProgressRoute
