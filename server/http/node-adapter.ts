import type { IncomingMessage, ServerResponse } from 'node:http'
import { randomUUID } from 'node:crypto'
import { Readable } from 'node:stream'
import type { ApiApp } from '../app.js'
import {
  markNodeRequestBody,
  requestBodyNeedsTransportCleanup,
} from './json.js'
import {
  ensureRequestContext,
  getRequestContext,
  markRequestLogged,
  markRequestTransportManaged,
  requestWasLogged,
  setRequestContext,
  type RequestIdFactory,
  type RequestLogger,
} from './request-context.js'

export type NodeRequestHandler = (request: IncomingMessage, response: ServerResponse) => Promise<void>

export interface NodeAdapterOptions {
  readonly requestIdFactory?: RequestIdFactory
  readonly logger?: RequestLogger
}

const defaultLogger: RequestLogger = (entry) => {
  try {
    console.log(JSON.stringify(entry))
  } catch {
    // Logging must never affect delivery.
  }
}

const safeRequestId = (factory: RequestIdFactory): string => {
  try {
    const candidate = factory()
    return typeof candidate === 'string' && candidate.length > 0 ? candidate : randomUUID()
  } catch {
    return randomUUID()
  }
}

const requestPathname = (request: Request): string => {
  try {
    return new URL(request.url).pathname
  } catch {
    return '/'
  }
}

const nodeRequestPathname = (request: IncomingMessage): string => {
  const raw = request.url ?? '/'
  if (raw.startsWith('/')) return raw.split('?', 1)[0] || '/'
  try {
    return new URL(raw).pathname
  } catch {
    return '/'
  }
}

const requestHeaders = (request: IncomingMessage): Headers => {
  const headers = new Headers()
  for (const [name, value] of Object.entries(request.headers)) {
    if (Array.isArray(value)) {
      for (const item of value) headers.append(name, item)
    } else if (value !== undefined) {
      headers.set(name, value)
    }
  }
  return headers
}

const toWebRequest = (request: IncomingMessage): Request => {
  const encrypted = request.socket != null
    && 'encrypted' in request.socket
    && Boolean((request.socket as { encrypted?: boolean }).encrypted)
  const protocol = encrypted ? 'https' : 'http'
  const host = request.headers.host ?? 'localhost'
  const url = new URL(request.url ?? '/', `${protocol}://${host}`).toString()
  const method = request.method ?? 'GET'
  const headers = requestHeaders(request)

  let webRequest: Request
  if (method === 'GET' || method === 'HEAD') {
    webRequest = new Request(url, { method, headers })
  } else {
    const init: RequestInit & { duplex: 'half' } = {
      method,
      headers,
      body: Readable.toWeb(request) as ReadableStream<Uint8Array>,
      duplex: 'half',
    }
    webRequest = markNodeRequestBody(new Request(url, init))
  }

  setRequestContext(webRequest, {
    clientIp: request.socket?.remoteAddress ?? 'unknown',
    rawUrl: request.url ?? '/',
  })
  return webRequest
}

const isResponseClosed = (response: ServerResponse): boolean => (
  response.destroyed || response.writableEnded || response.closed
)

const hasIncompleteRequestBody = (request: IncomingMessage): boolean => (
  request.complete === false
)

const REQUEST_BODY_DRAIN_TIMEOUT_MS = 250

const requestCleanupCallbacks = new WeakMap<ServerResponse, () => void>()

const drainWebRequestBody = async (request: Request): Promise<void> => {
  if (request.body === null) return

  const reader = request.body.getReader()
  let timeout: NodeJS.Timeout | undefined
  let timedOut = false
  const drain = (async (): Promise<void> => {
    try {
      while (!(await reader.read()).done) {
        // Discard unread request bytes without buffering them.
      }
    } catch {
      // The transport may close while the bounded drain is in progress.
    } finally {
      try {
        reader.releaseLock()
      } catch {
        // The timeout may already have released the lock.
      }
    }
  })()
  const timeoutResult = new Promise<void>((resolve) => {
    timeout = setTimeout(() => {
      timedOut = true
      resolve()
    }, REQUEST_BODY_DRAIN_TIMEOUT_MS)
  })

  await Promise.race([drain, timeoutResult])
  if (timeout !== undefined) clearTimeout(timeout)
  if (timedOut) {
    try {
      reader.releaseLock()
    } catch {
      // The stream may have completed at the same time as the timeout.
    }
  }
}

const closeRequestSocketGracefully = (request: IncomingMessage): void => {
  const socket = request.socket
  if (socket == null || socket.destroyed) return

  let fallbackTimer: NodeJS.Timeout | undefined
  let socketClosed = false
  const onClose = (): void => {
    socketClosed = true
    if (fallbackTimer !== undefined) clearTimeout(fallbackTimer)
    socket.off('close', onClose)
  }

  socket.once('close', onClose)
  try {
    socket.end()
  } catch {
    onClose()
    socket.destroy()
    return
  }
  if (socketClosed) return

  fallbackTimer = setTimeout(() => {
    socket.off('close', onClose)
    if (!socket.destroyed) socket.destroy()
  }, 250)
  fallbackTimer.unref()
}

const attachRequestCleanup = (request: IncomingMessage, response: ServerResponse): void => {
  response.shouldKeepAlive = false
  if (requestCleanupCallbacks.has(response)) {
    response.setHeader('connection', 'close')
    return
  }
  response.setHeader('connection', 'close')
  let cleanupDone = false
  const finishRequestCleanup = (): void => {
    if (cleanupDone) return
    cleanupDone = true
    response.off('finish', finishRequestCleanup)
    response.off('close', finishRequestCleanup)
    closeRequestSocketGracefully(request)
  }
  response.once('finish', finishRequestCleanup)
  response.once('close', finishRequestCleanup)
  requestCleanupCallbacks.set(response, finishRequestCleanup)
}

const cancelResponseBody = (body: ReadableStream<Uint8Array>): void => {
  const reader = body.getReader()
  try {
    void reader.cancel().catch(() => undefined)
  } catch {
    // A response body that is already closed is safe to discard.
  } finally {
    reader.releaseLock()
  }
}

const waitForDrain = (response: ServerResponse): Promise<boolean> => {
  if (isResponseClosed(response)) return Promise.resolve(false)

  return new Promise((resolve, reject) => {
    const cleanup = (): void => {
      response.off('drain', onDrain)
      response.off('close', onClose)
      response.off('error', onError)
    }
    const finish = (drained: boolean): void => {
      cleanup()
      resolve(drained)
    }
    const onDrain = (): void => finish(true)
    const onClose = (): void => finish(false)
    const onError = (error: Error): void => {
      cleanup()
      reject(error)
    }

    response.once('drain', onDrain)
    response.once('close', onClose)
    response.once('error', onError)
    if (isResponseClosed(response)) finish(false)
  })
}

const writeWebResponse = async (
  request: IncomingMessage,
  webRequest: Request,
  response: ServerResponse,
  result: Response,
  requestBodyNeedsCleanup: boolean,
): Promise<void> => {
  const incompleteRequest = hasIncompleteRequestBody(request) || requestBodyNeedsCleanup
  if (incompleteRequest) await drainWebRequestBody(webRequest)

  response.statusCode = result.status
  const setCookies = result.headers.getSetCookie()
  result.headers.forEach((value, name) => {
    if (name !== 'set-cookie') response.setHeader(name, value)
  })
  if (setCookies.length > 0) response.setHeader('set-cookie', setCookies)


  if (incompleteRequest) attachRequestCleanup(request, response)

  if (request.method === 'HEAD') {
    if (result.body !== null) cancelResponseBody(result.body)
    response.end()
    return
  }
  if (result.body === null) {
    response.end()
    return
  }

  const reader = result.body.getReader()
  let closed = isResponseClosed(response)
  let shouldCancel = false
  const abortBody = (): void => {
    closed = true
    void reader.cancel().catch(() => undefined)
  }
  response.once('close', abortBody)
  response.once('finish', abortBody)

  try {
    while (!closed && !isResponseClosed(response)) {
      const chunk = await reader.read()
      if (chunk.done) break
      if (closed || isResponseClosed(response)) break
      if (!response.write(chunk.value) && !(await waitForDrain(response))) {
        closed = true
        break
      }
    }
  } catch (error) {
    shouldCancel = true
    throw error
  } finally {
    response.off('close', abortBody)
    response.off('finish', abortBody)
    if (shouldCancel || closed || isResponseClosed(response)) {
      await reader.cancel().catch(() => undefined)
    }
    reader.releaseLock()
  }
  if (!closed && !isResponseClosed(response)) response.end()
}

const setResponseRequestId = (result: Response, requestId: string): Response => {
  try {
    result.headers.set('x-request-id', requestId)
    return result
  } catch {
    const headers = new Headers(result.headers)
    headers.set('x-request-id', requestId)
    return new Response(result.body, {
      status: result.status,
      statusText: result.statusText,
      headers,
    })
  }
}

const logTransportResponse = (
  request: Request,
  status: number,
  requestId: string,
  logger: RequestLogger,
): void => {
  if (requestWasLogged(request)) return
  try {
    logger({ method: request.method, pathname: requestPathname(request), status, requestId })
  } catch {
    // Logging must never affect delivery.
  }
  markRequestLogged(request)
}

const validStatus = (status: number, fallback: number): number => (
  Number.isInteger(status) && status >= 100 && status <= 999 ? status : fallback
)

const internalError = (requestId: string): Response => new Response(JSON.stringify({
  error: { code: 'internal_error', message: '服务器暂时不可用' },
}), {
  status: 500,
  headers: {
    'content-type': 'application/json; charset=utf-8',
    'x-request-id': requestId,
  },
})

export const createNodeAdapter = (app: ApiApp, options: NodeAdapterOptions = {}): NodeRequestHandler => async (request, response) => {
  const logger = options.logger ?? defaultLogger
  const requestIdFactory = options.requestIdFactory ?? randomUUID
  let webRequest: Request | undefined
  try {
    webRequest = toWebRequest(request)
    markRequestTransportManaged(webRequest)
    const webResponse = setResponseRequestId(
      await app(webRequest),
      ensureRequestContext(webRequest, requestIdFactory).requestId as string,
    )
    await writeWebResponse(
      request,
      webRequest,
      response,
      webResponse,
      requestBodyNeedsTransportCleanup(webRequest),
    )
    logTransportResponse(
      webRequest,
      webResponse.status,
      getRequestContext(webRequest)?.requestId as string,
      logger,
    )
  } catch (error) {
    if (response.headersSent) {
      if (webRequest !== undefined) {
        const context = ensureRequestContext(webRequest, requestIdFactory)
        logTransportResponse(
          webRequest,
          validStatus(response.statusCode, 500),
          context.requestId as string,
          logger,
        )
      } else {
        const requestId = safeRequestId(requestIdFactory)
        try {
          logger({
            method: request.method ?? 'GET',
            pathname: nodeRequestPathname(request),
            status: validStatus(response.statusCode, 500),
            requestId,
          })
        } catch {
          // Logging must never affect delivery.
        }
      }
      try {
        response.destroy()
      } catch {
        // The transport is already unavailable.
      }
      return
    }
    const requestId = webRequest === undefined
      ? safeRequestId(requestIdFactory)
      : (ensureRequestContext(webRequest, requestIdFactory).requestId as string)
    const needsRequestCleanup = hasIncompleteRequestBody(request)
      || (webRequest !== undefined && requestBodyNeedsTransportCleanup(webRequest))
    if (needsRequestCleanup && webRequest !== undefined) {
      try {
        await drainWebRequestBody(webRequest)
      } catch {
        // The request stream may already be locked or closed; close the socket below.
      }
    }
    try {
      for (const name of response.getHeaderNames()) response.removeHeader(name)
    } catch {
      // The response may already be partially torn down.
    }
    try {
      if (needsRequestCleanup) attachRequestCleanup(request, response)
    } catch {
      // A response transport failure must not prevent the safe fallback attempt.
    }
    const fallback = internalError(requestId)
    try {
      response.statusCode = fallback.status
      fallback.headers.forEach((value, name) => response.setHeader(name, value))
    } catch {
      // Logging and the final destroy fallback below remain best effort.
    }
    if (webRequest !== undefined) logTransportResponse(webRequest, 500, requestId, logger)
    else {
      try {
        logger({
          method: request.method ?? 'GET',
          pathname: nodeRequestPathname(request),
          status: 500,
          requestId,
        })
      } catch {
        // Logging must never affect delivery.
      }
    }
    try {
      response.end(await fallback.text())
    } catch {
      try {
        response.destroy()
      } catch {
        // The transport is already unavailable.
      }
    }
  }
}

export const handleNodeRequest = async (
  app: ApiApp,
  request: IncomingMessage,
  response: ServerResponse,
  options?: NodeAdapterOptions,
): Promise<void> => createNodeAdapter(app, options)(request, response)

export const adaptNodeRequest = createNodeAdapter
