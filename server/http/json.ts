export const MAX_JSON_BODY_BYTES = 1_100_000

export interface JsonErrorShape {
  readonly code: string
  readonly message: string
}

export class JsonRequestError extends Error {
  readonly code: 'invalid_json' | 'body_too_large'
  readonly status: 400 | 413

  constructor(code: 'invalid_json' | 'body_too_large', status: 400 | 413, message: string) {
    super(message)
    this.name = 'JsonRequestError'
    this.code = code
    this.status = status
  }
}

const nodeOwnedBodies = new WeakSet<Request>()
const bodiesNeedingTransportCleanup = new WeakSet<Request>()

export const markNodeRequestBody = <T extends Request>(request: T): T => {
  nodeOwnedBodies.add(request)
  return request
}

export const markRequestBodyForTransportCleanup = (request: Request): void => {
  bodiesNeedingTransportCleanup.add(request)
}

export const requestBodyNeedsTransportCleanup = (request: Request): boolean => (
  bodiesNeedingTransportCleanup.has(request)
)

const invalidJson = (): JsonRequestError => new JsonRequestError(
  'invalid_json',
  400,
  '请求体必须是合法 JSON 对象',
)

const bodyTooLarge = (): JsonRequestError => new JsonRequestError(
  'body_too_large',
  413,
  '请求体过大',
)

const cancelRequestBody = (request: Request): void => {
  if (request.body === null) return
  try {
    const reader = request.body.getReader()
    if (!nodeOwnedBodies.has(request)) void reader.cancel().catch(() => undefined)
    else markRequestBodyForTransportCleanup(request)
    reader.releaseLock()
  } catch {
    // The adapter also closes incomplete request streams after the response.
  }
}

const hasJsonContentType = (request: Request): boolean => {
  const value = request.headers.get('content-type')
  if (value === null) return false
  const mediaType = value.split(';', 1)[0]?.trim().toLowerCase()
  return mediaType === 'application/json'
}

const declaredLength = (request: Request, limit: number): number | null => {
  const value = request.headers.get('content-length')
  if (value === null) return null
  const digits = value.trim()
  if (!/^\d+$/.test(digits)) throw invalidJson()

  const normalized = digits.replace(/^0+/, '') || '0'
  const limitDigits = String(Math.floor(limit))
  if (
    normalized.length > limitDigits.length
    || (normalized.length === limitDigits.length && normalized > limitDigits)
  ) throw bodyTooLarge()

  return Number(normalized)
}

const readRequestText = async (request: Request, limit: number): Promise<string> => {
  try {
    declaredLength(request, limit)
  } catch (error) {
    cancelRequestBody(request)
    throw error
  }
  if (request.body === null) throw invalidJson()

  const reader = request.body.getReader()
  const chunks: Uint8Array[] = []
  let total = 0
  try {
    while (true) {
      const next = await reader.read()
      if (next.done) break
      total += next.value.byteLength
      if (total > limit) throw bodyTooLarge()
      chunks.push(next.value)
    }
  } catch (error) {
    if (nodeOwnedBodies.has(request)) {
      markRequestBodyForTransportCleanup(request)
    } else {
      void reader.cancel().catch(() => undefined)
    }
    if (error instanceof JsonRequestError) throw error
    throw invalidJson()
  } finally {
    reader.releaseLock()
  }

  const bytes = new Uint8Array(total)
  let offset = 0
  for (const chunk of chunks) {
    bytes.set(chunk, offset)
    offset += chunk.byteLength
  }

  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(bytes)
  } catch {
    throw invalidJson()
  }
}

export const parseJson = async (
  request: Request,
  options: { readonly requireObject?: boolean; readonly maxBytes?: number } = {},
): Promise<unknown> => {
  if (!hasJsonContentType(request)) {
    cancelRequestBody(request)
    throw invalidJson()
  }
  let value: unknown
  try {
    value = JSON.parse(await readRequestText(request, options.maxBytes ?? MAX_JSON_BODY_BYTES)) as unknown
  } catch (error) {
    if (error instanceof JsonRequestError) throw error
    throw invalidJson()
  }
  if (options.requireObject !== false && (
    value === null
    || typeof value !== 'object'
    || Array.isArray(value)
  )) throw invalidJson()
  return value
}

export const parseJsonObject = async (request: Request): Promise<Record<string, unknown>> => {
  const value = await parseJson(request, { requireObject: true })
  return value as Record<string, unknown>
}

const privateResponseHeaders = (headers?: HeadersInit): Headers => {
  const result = new Headers(headers)
  // Account responses must never be reused for a different Cookie identity.
  result.set('cache-control', 'no-store')
  return result
}

const jsonHeaders = (headers?: HeadersInit): Headers => {
  const result = privateResponseHeaders(headers)
  if (!result.has('content-type')) result.set('content-type', 'application/json; charset=utf-8')
  return result
}

export const jsonResponse = (body: unknown, status = 200, headers?: HeadersInit): Response => new Response(
  JSON.stringify(body),
  { status, headers: jsonHeaders(headers) },
)

export const jsonErrorResponse = (
  error: JsonErrorShape,
  headers?: HeadersInit,
): Response => jsonResponse({ error }, error.code === 'body_too_large' ? 413 : 400, headers)

export const errorResponse = jsonErrorResponse

export const noContentResponse = (headers?: HeadersInit): Response => new Response(null, {
  status: 204,
  headers: privateResponseHeaders(headers),
})
