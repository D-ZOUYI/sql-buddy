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

const writeWebResponse = async (request: IncomingMessage, response: ServerResponse, result: Response): Promise<void> => {
  response.statusCode = result.status
  result.headers.forEach((value, name) => response.setHeader(name, value))

  if (request.method === 'HEAD' || result.body === null) {
    response.end()
    return
  }

  const reader = result.body.getReader()
  try {
    while (true) {
      const chunk = await reader.read()
      if (chunk.done) break
      response.write(chunk.value)
    }
  } finally {
    reader.releaseLock()
  }
  response.end()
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
