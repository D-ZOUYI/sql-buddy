import { EventEmitter } from 'node:events'
import { Readable } from 'node:stream'
import type { IncomingMessage, ServerResponse } from 'node:http'
import { describe, expect, it } from 'vitest'
import type { ApiApp } from '../app'
import { createNodeAdapter } from './node-adapter'

class FakeResponse extends EventEmitter {
  statusCode = 0
  shouldKeepAlive = true
  writableEnded = false
  destroyed = false
  closed = false
  readonly headers = new Map<string, string | string[] | number>()
  readonly chunks: Buffer[] = []

  constructor(private readonly writeResults: boolean[] = []) {
    super()
  }

  setHeader(name: string, value: string | string[] | number): this {
    this.headers.set(name, value)
    return this
  }

  write(chunk: Uint8Array | string): boolean {
    this.chunks.push(Buffer.from(chunk))
    return this.writeResults.shift() ?? true
  }

  end(chunk?: Uint8Array | string): this {
    if (chunk !== undefined) this.chunks.push(Buffer.from(chunk))
    this.writableEnded = true
    this.emit('finish')
    return this
  }

  destroy(): this {
    this.destroyed = true
    this.closed = true
    this.emit('close')
    return this
  }

  get body(): string {
    return Buffer.concat(this.chunks).toString('utf8')
  }
}

class FakeSocket extends EventEmitter {
  encrypted = false
  destroyed = false
  ended = false

  end(): this {
    this.ended = true
    this.emit('close')
    return this
  }

  destroy(): this {
    this.destroyed = true
    this.emit('close')
    return this
  }
}

const makeRequest = (
  method: string,
  chunks: string[] = [],
  complete?: boolean,
  socket: FakeSocket = new FakeSocket(),
): IncomingMessage => Object.assign(
  Readable.from(chunks.map((chunk) => Buffer.from(chunk))),
  {
    method,
    url: '/api/test?query=1',
    headers: { host: 'localhost' },
    socket,
    ...(complete === undefined ? {} : { complete }),
  },
) as unknown as IncomingMessage

const asServerResponse = (response: FakeResponse): ServerResponse => response as unknown as ServerResponse

const waitFor = async (predicate: () => boolean): Promise<void> => {
  for (let attempt = 0; attempt < 100 && !predicate(); attempt += 1) {
    await new Promise<void>((resolve) => setImmediate(resolve))
  }
}

describe('createNodeAdapter', () => {
  it('preserves response status, headers, and body', async () => {
    const app: ApiApp = async () => new Response('adapter body', {
      status: 201,
      headers: { 'x-adapter-test': 'present' },
    })
    const response = new FakeResponse()

    await createNodeAdapter(app)(makeRequest('GET'), asServerResponse(response))

    expect(response.statusCode).toBe(201)
    expect(response.headers.get('x-adapter-test')).toBe('present')
    expect(response.body).toBe('adapter body')
  })

  it('preserves multiple Set-Cookie response headers as distinct values', async () => {
    const headers = new Headers()
    headers.append('set-cookie', 'session=one; Path=/')
    headers.append('set-cookie', 'session=two; Path=/')
    const app: ApiApp = async () => new Response('cookies', { headers })
    const response = new FakeResponse()

    await createNodeAdapter(app)(makeRequest('GET'), asServerResponse(response))

    expect(response.headers.get('set-cookie')).toEqual([
      'session=one; Path=/',
      'session=two; Path=/',
    ])
  })

  it('does not write a body for HEAD requests', async () => {
    const app: ApiApp = async () => new Response('body omitted', {
      status: 202,
      headers: { 'x-head-test': 'present' },
    })
    const response = new FakeResponse()

    await createNodeAdapter(app)(makeRequest('HEAD'), asServerResponse(response))

    expect(response.statusCode).toBe(202)
    expect(response.headers.get('x-head-test')).toBe('present')
    expect(response.body).toBe('')
    expect(response.writableEnded).toBe(true)
  })

  it('cancels a non-null response body for HEAD requests', async () => {
    let cancelled = false
    const body = new ReadableStream<Uint8Array>({
      cancel() {
        cancelled = true
      },
    })
    const app: ApiApp = async () => new Response(body)
    const response = new FakeResponse()

    await createNodeAdapter(app)(makeRequest('HEAD'), asServerResponse(response))

    expect(cancelled).toBe(true)
    expect(response.writableEnded).toBe(true)
  })

  it('closes an incomplete request after transmitting the response', async () => {
    const app: ApiApp = async () => new Response('body rejected', { status: 413 })
    const socket = new FakeSocket()
    const request = makeRequest('POST', [], false, socket)
    const response = new FakeResponse()

    await createNodeAdapter(app)(request, asServerResponse(response))

    expect(response.headers.get('connection')).toBe('close')
    expect(response.shouldKeepAlive).toBe(false)
    expect(response.body).toBe('body rejected')
    expect(socket.ended).toBe(true)
    expect(socket.destroyed).toBe(false)
  })

  it('preserves the default connection behavior for complete requests', async () => {
    const app: ApiApp = async () => new Response('complete')
    const request = makeRequest('POST', ['done'], true)
    const response = new FakeResponse()

    await createNodeAdapter(app)(request, asServerResponse(response))

    expect(response.headers.get('connection')).toBeUndefined()
    expect(request.destroyed).toBe(false)
  })

  it('passes non-GET request bodies through to the web Request', async () => {
    const app: ApiApp = async (request) => new Response(await request.text())
    const response = new FakeResponse()

    await createNodeAdapter(app)(makeRequest('POST', ['request', ' body']), asServerResponse(response))

    expect(response.body).toBe('request body')
  })

  it('waits for drain after response.write applies backpressure', async () => {
    const app: ApiApp = async () => new Response('backpressured')
    const response = new FakeResponse([false])
    const task = createNodeAdapter(app)(makeRequest('GET'), asServerResponse(response))

    await waitFor(() => response.chunks.length === 1)
    expect(response.writableEnded).toBe(false)

    response.emit('drain')
    await task

    expect(response.body).toBe('backpressured')
    expect(response.writableEnded).toBe(true)
  })

  it('cancels a response body when the Node response closes', async () => {
    let cancelled = false
    let pullStarted = false
    const body = new ReadableStream<Uint8Array>({
      start(controller) {
        controller.enqueue(new TextEncoder().encode('first'))
      },
      pull() {
        pullStarted = true
        return new Promise<void>(() => {})
      },
      cancel() {
        cancelled = true
      },
    })
    const app: ApiApp = async () => new Response(body)
    const response = new FakeResponse()
    const task = createNodeAdapter(app)(makeRequest('GET'), asServerResponse(response))

    await waitFor(() => response.chunks.length === 1 && pullStarted)
    response.destroy()
    const result = await Promise.race([
      task.then(() => 'finished'),
      new Promise<'timed_out'>((resolve) => setTimeout(() => resolve('timed_out'), 250)),
    ])

    expect(result).toBe('finished')
    expect(cancelled).toBe(true)
    expect(response.writableEnded).toBe(false)
  }, 1_000)
})
