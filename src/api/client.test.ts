import { describe, expect, it, vi } from 'vitest'
import { ApiError, createApiTransport } from './client'

describe('api transport', () => {
  it('uses same-origin credentials, maps JSON errors, handles 204 and isolates listeners', async () => {
    const fetcher = vi.fn<typeof fetch>()
      .mockResolvedValueOnce(new Response(null, { status: 204 }))
      .mockResolvedValueOnce(new Response(JSON.stringify({ error: { code: 'unauthenticated', message: '登录已失效' } }), {
        status: 401, headers: { 'content-type': 'application/json' },
      }))
    const transport = createApiTransport(fetcher)
    const first = vi.fn(() => { throw new Error('listener') })
    const second = vi.fn()
    transport.onAuthInvalidated(first)
    transport.onAuthInvalidated(second)
    await expect(transport.request('/api/auth/logout', { credentials: 'include' })).resolves.toBeNull()
    await expect(transport.request('/api/auth/session')).rejects.toMatchObject({ code: 'unauthenticated' })
    expect(fetcher).toHaveBeenNthCalledWith(1, '/api/auth/logout', expect.objectContaining({ credentials: 'same-origin' }))
    expect(second).toHaveBeenCalledWith('unauthorized')
  })

  it('rejects cross-origin absolute paths and turns malformed errors into stable ApiError', async () => {
    const fetcher = vi.fn<typeof fetch>().mockResolvedValue(new Response('not json', { status: 500 }))
    const transport = createApiTransport(fetcher)
    await expect(transport.request('https://evil.example/api')).rejects.toMatchObject({ code: 'invalid_path' })
    await expect(transport.request('/api/broken')).rejects.toBeInstanceOf(ApiError)
    expect(fetcher).toHaveBeenCalledTimes(1)
  })

  it('rejects an empty successful JSON response with a stable client error', async () => {
    const transport = createApiTransport(vi.fn<typeof fetch>().mockResolvedValue(new Response('', { status: 200 })))
    await expect(transport.request('/api/auth/session')).rejects.toMatchObject({ code: 'invalid_response' })
  })
})
