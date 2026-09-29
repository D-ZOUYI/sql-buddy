import { realpath, readFile, stat } from 'node:fs/promises'
import { extname, isAbsolute, relative, resolve, win32 } from 'node:path'
import { randomUUID } from 'node:crypto'
import {
  ensureRequestContext,
  getRequestContext,
  markRequestLogged,
  requestIsTransportManaged,
  type RequestIdFactory,
  type RequestLogger,
} from './request-context.js'

export type StaticHandler = (request: Request) => Promise<Response>

export interface StaticHandlerOptions {
  readonly requestIdFactory?: RequestIdFactory
  readonly logger?: RequestLogger
}

const DEFAULT_LOGGER: RequestLogger = (entry) => {
  try {
    console.log(JSON.stringify(entry))
  } catch {
    // Logging must never affect delivery.
  }
}

const MIME_TYPES: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.mjs': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.txt': 'text/plain; charset=utf-8',
  '.xml': 'application/xml; charset=utf-8',
  '.webmanifest': 'application/manifest+json; charset=utf-8',
  '.svg': 'image/svg+xml; charset=utf-8',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.ico': 'image/x-icon',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
}

const safePathname = (request: Request): string => {
  try {
    const rawUrl = getRequestContext(request)?.rawUrl
    if (rawUrl !== undefined) {
      if (rawUrl.startsWith('/')) return rawUrl.split('?', 1)[0] ?? ''
      const schemeEnd = rawUrl.indexOf('://')
      const pathStart = schemeEnd >= 0 ? rawUrl.indexOf('/', schemeEnd + 3) : -1
      if (pathStart >= 0) return rawUrl.slice(pathStart).split('?', 1)[0] ?? ''
      return '/'
    }
    return new URL(request.url).pathname
  } catch {
    return ''
  }
}

const safeNotFound = (): Response => new Response('Not Found', {
  status: 404,
  headers: { 'content-type': 'text/plain; charset=utf-8' },
})

const safeInternal = (): Response => new Response('Internal Server Error', {
  status: 500,
  headers: { 'content-type': 'text/plain; charset=utf-8' },
})

const isWithinRoot = (root: string, candidate: string): boolean => {
  const difference = relative(root, candidate)
  return difference === '' || (!difference.startsWith('..') && !isAbsolute(difference))
}

const resolveRequestPath = (root: string, pathname: string): string | null => {
  if (pathname === '') return null
  let decoded: string
  try {
    decoded = decodeURIComponent(pathname)
  } catch {
    return null
  }
  if (!decoded.startsWith('/') || decoded.includes('\u0000') || decoded.includes('\\')) return null
  const relativePath = decoded.slice(1)
  if (relativePath === '') return resolve(root, 'index.html')
  if (relativePath.startsWith('/') || relativePath.startsWith('\\')) return null
  if (isAbsolute(relativePath) || win32.isAbsolute(relativePath)) return null
  const segments = relativePath.split(/[\\/]/u)
  if (segments.some((segment) => segment === '..' || segment === '')) return null
  const candidate = resolve(root, ...segments)
  if (!isWithinRoot(root, candidate)) return null
  return candidate
}

const safeRealPath = async (root: string, candidate: string): Promise<string | null> => {
  try {
    const realRoot = await realpath(root)
    const realCandidate = await realpath(candidate)
    return isWithinRoot(realRoot, realCandidate) ? realCandidate : null
  } catch {
    return null
  }
}

const attachId = (response: Response, requestId: string): Response => {
  try {
    response.headers.set('x-request-id', requestId)
    return response
  } catch {
    const headers = new Headers(response.headers)
    headers.set('x-request-id', requestId)
    return new Response(response.body, { status: response.status, statusText: response.statusText, headers })
  }
}

const withoutBodyForHead = (request: Request, response: Response): Response => {
  if (request.method !== 'HEAD' || response.body === null) return response
  return new Response(null, {
    status: response.status,
    statusText: response.statusText,
    headers: response.headers,
  })
}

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
      pathname: safePathname(request) || '/',
      status: response.status,
      requestId,
    })
  } catch {
    // A logger is an observer and cannot change the response.
  }
  markRequestLogged(request)
}

export const createStaticHandler = (
  rootPath: string,
  options: StaticHandlerOptions = {},
): StaticHandler => {
  const root = resolve(rootPath)
  const logger = options.logger ?? DEFAULT_LOGGER
  return async (request) => {
    const context = ensureRequestContext(request, options.requestIdFactory ?? randomUUID)
    const requestId = context.requestId as string
    let response: Response
    if (request.method !== 'GET' && request.method !== 'HEAD') {
      response = safeNotFound()
    } else {
      const candidate = resolveRequestPath(root, safePathname(request))
      if (candidate === null) {
        response = safeNotFound()
      } else {
        const realCandidate = await safeRealPath(root, candidate)
        if (realCandidate === null) {
          response = safeNotFound()
        } else {
          try {
            const metadata = await stat(realCandidate)
            if (!metadata.isFile()) {
              response = safeNotFound()
            } else {
              const content = await readFile(realCandidate)
              const extension = extname(realCandidate).toLowerCase()
              const headers = new Headers({
                'content-type': MIME_TYPES[extension] ?? 'application/octet-stream',
                'content-length': String(content.byteLength),
              })
              response = request.method === 'HEAD'
                ? new Response(null, { status: 200, headers })
                : new Response(content, { status: 200, headers })
            }
          } catch (error) {
            const code = typeof error === 'object' && error !== null && 'code' in error
              ? (error as { code?: unknown }).code
              : undefined
            response = code === 'ENOENT' || code === 'ENOTDIR' || code === 'EACCES' || code === 'ELOOP'
              ? safeNotFound()
              : safeInternal()
          }
        }
      }
    }
    const withId = attachId(withoutBodyForHead(request, response), requestId)
    logResponse(request, withId, requestId, logger)
    return withId
  }
}

export const createStaticFileHandler = createStaticHandler
export const createStaticApp = createStaticHandler
