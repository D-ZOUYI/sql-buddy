import { describe, expect, it, vi } from 'vitest'
import { ApiError, createApiTransport, NetworkError } from './client'

describe('api transport', () => {
  it('bypasses HTTP caches even if a caller requests cached account responses', async () => {
    const fetcher = vi.fn<typeof fetch>().mockResolvedValue(new Response(JSON.stringify({ user: null })))
    await createApiTransport(fetcher).request('/api/auth/session', { cache: 'force-cache' })
    expect(fetcher).toHaveBeenCalledWith('/api/auth/session', expect.objectContaining({
      cache: 'no-store', credentials: 'same-origin', signal: expect.any(AbortSignal),
    }))
  })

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

  it('invalidates authenticated state for an admin-forbidden response', async () => {
    const fetcher = vi.fn<typeof fetch>().mockResolvedValue(new Response(JSON.stringify({
      error: { code: 'admin_forbidden', message: '管理员权限已失效' },
    }), { status: 403, headers: { 'content-type': 'application/json' } }))
    const transport = createApiTransport(fetcher)
    const invalidations: string[] = []
    transport.onAuthInvalidated((code) => invalidations.push(code))

    await expect(transport.request('/api/admin/users')).rejects.toMatchObject({
      code: 'admin_forbidden', status: 403,
    })
    expect(invalidations).toEqual(['admin_forbidden'])
  })

  it('invalidates authenticated state for an account-changed response', async () => {
    const fetcher = vi.fn<typeof fetch>().mockResolvedValue(new Response(JSON.stringify({
      error: { code: 'account_changed', message: '当前账号已切换' },
    }), { status: 403, headers: { 'content-type': 'application/json' } }))
    const transport = createApiTransport(fetcher)
    const invalidations: string[] = []
    transport.onAuthInvalidated((code) => invalidations.push(code))

    await expect(transport.request('/api/progress')).rejects.toMatchObject({
      code: 'account_changed', status: 403,
    })
    expect(invalidations).toEqual(['account_changed'])
  })

  it('turns a fetch deadline into NetworkError without publishing a late 401', async () => {
    vi.useFakeTimers()
    try {
      let resolveFetch: ((response: Response) => void) | undefined
      const fetcher = vi.fn<typeof fetch>().mockImplementation(() => new Promise<Response>((resolve) => {
        resolveFetch = resolve
      }))
      const transport = createApiTransport(fetcher)
      const invalidations: string[] = []
      transport.onAuthInvalidated((code) => invalidations.push(code))

      const request = transport.request('/api/progress')
      const rejected = expect(request).rejects.toBeInstanceOf(NetworkError)
      await vi.advanceTimersByTimeAsync(15_000)
      await rejected

      resolveFetch?.(new Response(JSON.stringify({ error: { code: 'unauthorized', message: '登录已失效' } }), {
        status: 401, headers: { 'content-type': 'application/json' },
      }))
      await Promise.resolve()
      await Promise.resolve()
      expect(invalidations).toEqual([])
    } finally {
      vi.useRealTimers()
    }
  })

  it('applies the deadline while reading a response body', async () => {
    vi.useFakeTimers()
    try {
      const response = {
        ok: true,
        status: 200,
        text: vi.fn().mockRejectedValue(new Error('text unavailable')),
        json: vi.fn().mockImplementation(() => new Promise<unknown>(() => undefined)),
      } as unknown as Response
      const fetcher = vi.fn<typeof fetch>().mockResolvedValue(response)

      const request = createApiTransport(fetcher).request('/api/progress')
      const rejected = expect(request).rejects.toBeInstanceOf(NetworkError)
      await vi.advanceTimersByTimeAsync(15_000)
      await rejected
      expect(response.json).toHaveBeenCalledTimes(1)
    } finally {
      vi.useRealTimers()
    }
  })

  it('clears the deadline after a request completes normally', async () => {
    vi.useFakeTimers()
    try {
      let requestSignal: AbortSignal | undefined
      const fetcher = vi.fn<typeof fetch>().mockImplementation((_input, init) => {
        requestSignal = init?.signal ?? undefined
        return Promise.resolve(new Response(JSON.stringify({ ok: true })))
      })

      await expect(createApiTransport(fetcher).request('/api/progress')).resolves.toEqual({ ok: true })
      await vi.advanceTimersByTimeAsync(15_000)
      expect(requestSignal?.aborted).toBe(false)
    } finally {
      vi.useRealTimers()
    }
  })

  it('merges caller cancellation and removes its abort listener', async () => {
    vi.useFakeTimers()
    try {
      const caller = new AbortController()
      const addListener = vi.spyOn(caller.signal, 'addEventListener')
      const removeListener = vi.spyOn(caller.signal, 'removeEventListener')
      let requestSignal: AbortSignal | undefined
      const fetcher = vi.fn<typeof fetch>().mockImplementation((_input, init) => {
        requestSignal = init?.signal ?? undefined
        return new Promise<Response>(() => undefined)
      })

      const request = createApiTransport(fetcher).request('/api/progress', { signal: caller.signal })
      const rejected = expect(request).rejects.toMatchObject({ name: 'AbortError' })
      caller.abort()

      await rejected
      expect(requestSignal).toBeDefined()
      expect(requestSignal).not.toBe(caller.signal)
      expect(requestSignal?.aborted).toBe(true)
      expect(addListener).toHaveBeenCalledTimes(1)
      expect(removeListener).toHaveBeenCalledWith('abort', expect.any(Function))
      expect(removeListener).toHaveBeenCalledTimes(1)
    } finally {
      vi.useRealTimers()
    }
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

  it('wraps fetch connectivity failures as NetworkError and invalidates protected non-JSON 401s only', async () => {
    const fetcher = vi.fn<typeof fetch>()
      .mockRejectedValueOnce(new TypeError('Failed to fetch'))
      .mockResolvedValueOnce(new Response('<html>login</html>', { status: 401 }))
      .mockResolvedValueOnce(new Response(JSON.stringify({ error: { code: 'invalid_credentials', message: '用户名或密码错误' } }), {
        status: 401, headers: { 'content-type': 'application/json' },
      }))
    const transport = createApiTransport(fetcher)
    const invalidations: string[] = []
    transport.onAuthInvalidated((code) => invalidations.push(code))
    await expect(transport.request('/api/auth/session')).rejects.toBeInstanceOf(NetworkError)
    await expect(transport.request('/api/progress')).rejects.toMatchObject({ code: 'request_failed' })
    await expect(transport.request('/api/auth/login', { method: 'POST' })).rejects.toMatchObject({ code: 'invalid_credentials' })
    expect(invalidations).toEqual(['unauthorized'])
  })

  it('does not turn an unrelated decoder TypeError into a network fallback error', async () => {
    const decoderFailure = new TypeError('network decoder bug')
    const transport = createApiTransport(vi.fn<typeof fetch>().mockRejectedValue(decoderFailure))
    await expect(transport.request('/api/auth/session')).rejects.toBe(decoderFailure)
    await expect(transport.request('/api/auth/session')).rejects.not.toBeInstanceOf(NetworkError)
  })

  it('does not broadly classify programming TypeErrors from the production fetch as offline', async () => {
    const decoderFailure = new TypeError('decoder programming bug')
    const fetcher = vi.fn<typeof fetch>().mockRejectedValue(decoderFailure)
    vi.stubGlobal('fetch', fetcher)
    try {
      const transport = createApiTransport()
      await expect(transport.request('/api/auth/session')).rejects.toBe(decoderFailure)
      expect(fetcher).toHaveBeenCalledTimes(1)
    } finally {
      vi.unstubAllGlobals()
    }
  })

  it('reports a missing production fetch as a NetworkError', async () => {
    vi.stubGlobal('fetch', undefined)
    try {
      await expect(createApiTransport().request('/api/auth/session')).rejects.toBeInstanceOf(NetworkError)
    } finally {
      vi.unstubAllGlobals()
    }
  })

  it('preserves known connectivity failures while reading a resolved response body', async () => {
    const connectivityFailure = new TypeError('Failed to fetch')
    const response = {
      ok: true,
      status: 200,
      text: vi.fn().mockRejectedValue(connectivityFailure),
      json: vi.fn().mockRejectedValue(connectivityFailure),
    } as unknown as Response
    const transport = createApiTransport(vi.fn<typeof fetch>().mockResolvedValue(response))
    await expect(transport.request('/api/auth/session')).rejects.toBeInstanceOf(NetworkError)
  })

  it('keeps non-network body read failures as invalid_response', async () => {
    const response = {
      ok: true,
      status: 200,
      text: vi.fn().mockRejectedValue(new TypeError('decoder bug')),
      json: vi.fn().mockRejectedValue(new TypeError('decoder bug')),
    } as unknown as Response
    const transport = createApiTransport(vi.fn<typeof fetch>().mockResolvedValue(response))
    await expect(transport.request('/api/auth/session')).rejects.toMatchObject({ code: 'invalid_response' })
  })
})
