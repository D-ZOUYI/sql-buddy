import type { IncomingMessage, ServerResponse } from 'node:http'
import { Readable } from 'node:stream'
import type { ApiApp } from '../app.js'

export type NodeRequestHandler = (request: IncomingMessage, response: ServerResponse) => Promise<void>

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

  if (method === 'GET' || method === 'HEAD') {
    return new Request(url, { method, headers })
  }

  const init: RequestInit & { duplex: 'half' } = {
    method,
    headers,
    body: Readable.toWeb(request) as ReadableStream<Uint8Array>,
    duplex: 'half',
  }
  return new Request(url, init)
}

const isResponseClosed = (response: ServerResponse): boolean => (
  response.destroyed || response.writableEnded || response.closed
)

const hasIncompleteRequestBody = (request: IncomingMessage): boolean => (
  request.complete === false
)

const destroyUnreadRequest = (request: IncomingMessage): void => {
  if (!request.destroyed) {
    request.destroy()
    return
  }
  if (request.socket != null && !request.socket.destroyed) request.socket.destroy()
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

const writeWebResponse = async (request: IncomingMessage, response: ServerResponse, result: Response): Promise<void> => {
  response.statusCode = result.status
  const setCookies = result.headers.getSetCookie()
  result.headers.forEach((value, name) => {
    if (name !== 'set-cookie') response.setHeader(name, value)
  })
  if (setCookies.length > 0) response.setHeader('set-cookie', setCookies)

  const incompleteRequest = hasIncompleteRequestBody(request)
  let requestCleanupDone = false
  const closeUnreadRequest = (): void => {
    if (requestCleanupDone) return
    requestCleanupDone = true
    response.off('finish', closeUnreadRequest)
    response.off('close', closeUnreadRequest)
    if (incompleteRequest) destroyUnreadRequest(request)
  }
  if (incompleteRequest) {
    response.setHeader('connection', 'close')
    response.once('finish', closeUnreadRequest)
    response.once('close', closeUnreadRequest)
  }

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

export const createNodeAdapter = (app: ApiApp): NodeRequestHandler => async (request, response) => {
  const webRequest = toWebRequest(request)
  const webResponse = await app(webRequest)
  await writeWebResponse(request, response, webResponse)
}

export const handleNodeRequest = async (
  app: ApiApp,
  request: IncomingMessage,
  response: ServerResponse,
): Promise<void> => createNodeAdapter(app)(request, response)

export const adaptNodeRequest = createNodeAdapter
