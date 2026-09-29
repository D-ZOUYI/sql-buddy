import { randomUUID } from 'node:crypto'

export interface RequestLogEntry {
  readonly method: string
  readonly pathname: string
  readonly status: number
  readonly requestId: string
}

export type RequestLogger = (entry: RequestLogEntry) => void
export type RequestIdFactory = () => string

export interface RequestContext {
  clientIp: string
  rawUrl?: string
  requestId?: string
  logger?: RequestLogger
  logged?: boolean
  transportManaged?: boolean
}

const contexts = new WeakMap<Request, RequestContext>()

export const getRequestContext = (request: Request): RequestContext | undefined => contexts.get(request)

export const setRequestContext = (request: Request, context: RequestContext): Request => {
  contexts.set(request, context)
  return request
}

export const setRequestClientIp = (request: Request, clientIp: string): Request => {
  const current = contexts.get(request)
  if (current === undefined) contexts.set(request, { clientIp })
  else current.clientIp = clientIp
  return request
}

export const setRequestRawUrl = (request: Request, rawUrl: string): Request => {
  const current = contexts.get(request)
  if (current === undefined) contexts.set(request, { clientIp: 'unknown', rawUrl })
  else current.rawUrl = rawUrl
  return request
}

export const ensureRequestContext = (
  request: Request,
  requestIdFactory: RequestIdFactory = randomUUID,
): RequestContext => {
  const createId = (): string => {
    try {
      const candidate = requestIdFactory()
      return typeof candidate === 'string' && candidate.length > 0 ? candidate : randomUUID()
    } catch {
      return randomUUID()
    }
  }
  const current = contexts.get(request)
  if (current !== undefined) {
    if (current.requestId === undefined) current.requestId = createId()
    return current
  }
  const context: RequestContext = { clientIp: 'unknown', requestId: createId() }
  contexts.set(request, context)
  return context
}

export const markRequestLogged = (request: Request): void => {
  const context = contexts.get(request)
  if (context !== undefined) context.logged = true
}

export const requestWasLogged = (request: Request): boolean => Boolean(contexts.get(request)?.logged)

export const markRequestTransportManaged = (request: Request): void => {
  const context = contexts.get(request)
  if (context !== undefined) context.transportManaged = true
}

export const requestIsTransportManaged = (request: Request): boolean => Boolean(contexts.get(request)?.transportManaged)
