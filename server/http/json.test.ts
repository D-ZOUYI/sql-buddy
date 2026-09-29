import { describe, expect, it } from 'vitest'
import { parseJson } from './json'

const jsonRequest = (body: string, contentLength?: string): Request => {
  const headers = new Headers({ 'content-type': 'application/json' })
  if (contentLength !== undefined) headers.set('content-length', contentLength)
  return new Request('http://test/api/auth/register', {
    method: 'POST',
    headers,
    body,
  })
}

describe('bounded JSON parsing', () => {
  it('cancels a body stream when content type rejects the request early', async () => {
    let cancelled = false
    const request = new Request('http://test/api/auth/register', {
      method: 'POST',
      body: new ReadableStream<Uint8Array>({
        cancel() {
          cancelled = true
        },
      }),
      duplex: 'half',
    } as RequestInit & { duplex: 'half' })

    await expect(parseJson(request)).rejects.toMatchObject({ code: 'invalid_json', status: 400 })
    expect(cancelled).toBe(true)
  })

  it('cancels a body stream before rejecting an oversized declaration', async () => {
    let cancelled = false
    const request = new Request('http://test/api/auth/register', {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        'content-length': '1100001',
      },
      body: new ReadableStream<Uint8Array>({
        cancel() {
          cancelled = true
        },
      }),
      duplex: 'half',
    } as RequestInit & { duplex: 'half' })

    await expect(parseJson(request)).rejects.toMatchObject({ code: 'body_too_large', status: 413 })
    expect(cancelled).toBe(true)
  })

  it('rejects an unsafe huge numeric Content-Length before reading the body', async () => {
    await expect(parseJson(jsonRequest('{}', '999999999999999999999')))
      .rejects.toMatchObject({ code: 'body_too_large', status: 413 })
  })

  it('accepts a safe in-range Content-Length', async () => {
    await expect(parseJson(jsonRequest('{}', '2'))).resolves.toEqual({})
  })
})
