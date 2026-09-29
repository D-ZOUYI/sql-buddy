import { describe, expect, it, vi } from 'vitest'
import { createApiApp } from '../app'
import { createRequestLimiter } from './rate-limit'
import { createTestApp, jsonRequest } from '../test/create-test-app'
import { setRequestClientIp } from './request-context'
import type { RequestLogEntry } from './request-context'

const registration = (username = '安全用户') => ({
  username,
  password: '12345678',
  confirmPassword: '12345678',
  reason: '用于安全边界测试',
})

describe('API security boundary', () => {
  it('rejects missing and evil origins before reading a body or matching an unknown route', async () => {
    const fixture = createTestApp()
    try {
      let pulls = 0
      const body = new ReadableStream<Uint8Array>({
        pull(controller) {
          pulls += 1
          controller.enqueue(new TextEncoder().encode(JSON.stringify(registration())))
          controller.close()
        },
      })
      const missing = await fixture.app(new Request('http://test/api/unknown', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body,
        duplex: 'half',
      } as RequestInit & { duplex: 'half' }))

      expect(missing.status).toBe(403)
      await expect(missing.json()).resolves.toEqual({
        error: { code: 'origin_forbidden', message: expect.any(String) },
      })
      expect(pulls).toBeLessThanOrEqual(1)

      const evil = await fixture.app(new Request('http://test/api/unknown', {
        method: 'POST',
        headers: { origin: 'https://evil.test', 'content-type': 'application/json' },
        body: JSON.stringify(registration()),
      }))
      expect(evil.status).toBe(403)
      await expect(evil.json()).resolves.toMatchObject({ error: { code: 'origin_forbidden' } })
    } finally {
      fixture.close()
    }
  })

  it('allows the exact configured origin and leaves GET health readable without Origin', async () => {
    const fixture = createTestApp()
    try {
      const health = await fixture.app(new Request('http://test/api/health'))
      expect(health.status).toBe(200)
      expect(health.headers.get('x-request-id')).toMatch(/^[0-9a-f-]{36}$/)

      const response = await fixture.app(jsonRequest('/api/auth/register', 'POST', registration(), fixture.config))
      expect(response.status).toBe(201)
      expect(response.headers.get('x-request-id')).toMatch(/^[0-9a-f-]{36}$/)
    } finally {
      fixture.close()
    }
  })

  it('limits normalized login attempts by action, client IP, and username', async () => {
    const now = vi.fn(() => 1_000)
    const limiter = createRequestLimiter(2, 100, now)
    expect(limiter.consume('login', '10.0.0.1', 'Alice')).toBe(true)
    expect(limiter.consume('login', '10.0.0.1', 'alice')).toBe(true)
    expect(limiter.consume('login', '10.0.0.1', 'ALICE')).toBe(false)
    expect(limiter.consume('register', '10.0.0.1', 'alice')).toBe(true)
    expect(limiter.consume('login', '10.0.0.2', 'alice')).toBe(true)
    now.mockReturnValue(1_100)
    expect(limiter.consume('login', '10.0.0.1', 'alice')).toBe(true)
  })

  it('preserves active tuples at the cap and prunes them at the window boundary', () => {
    let current = 0
    const limiter = createRequestLimiter(1, 10, () => current)
    expect(limiter.consume('login', '10.0.0.1', 'victim')).toBe(true)
    expect(limiter.consume('login', '10.0.0.1', 'victim')).toBe(false)
    for (let index = 0; index < 9_999; index += 1) {
      expect(limiter.consume('login', '10.0.0.1', `user-${index}`)).toBe(true)
    }
    expect(limiter.size).toBe(10_000)
    expect(limiter.consume('login', '10.0.0.1', 'sprayed-user')).toBe(false)
    expect(limiter.consume('login', '10.0.0.1', 'victim')).toBe(false)

    current = 10
    expect(limiter.consume('login', '10.0.0.1', 'fresh-user')).toBe(true)
    expect(limiter.size).toBe(1)
    expect(limiter.consume('login', '10.0.0.1', 'fresh-user')).toBe(false)
  })

  it('does not trust X-Forwarded-For when selecting an auth limiter bucket', async () => {
    const fixture = createTestApp({ loginLimit: 1 })
    try {
      const first = new Request('http://test/api/auth/login', {
        method: 'POST',
        headers: {
          origin: fixture.config.allowedOrigin,
          'content-type': 'application/json',
          'x-forwarded-for': '198.51.100.1',
        },
        body: JSON.stringify({ username: '未知用户', password: '12345678' }),
      })
      setRequestClientIp(first, '127.0.0.1')
      expect((await fixture.app(first)).status).toBe(401)

      const second = new Request('http://test/api/auth/login', {
        method: 'POST',
        headers: {
          origin: fixture.config.allowedOrigin,
          'content-type': 'application/json',
          'x-forwarded-for': '203.0.113.9',
        },
        body: JSON.stringify({ username: '未知用户', password: '12345678' }),
      })
      setRequestClientIp(second, '127.0.0.1')
      expect((await fixture.app(second)).status).toBe(429)
    } finally {
      fixture.close()
    }
  })

  it('returns unique IDs, ignores inbound IDs, and logs only safe fields once', async () => {
    const entries: RequestLogEntry[] = []
    const app = createApiApp({
      config: {
        host: '127.0.0.1',
        port: 8787,
        databasePath: ':memory:',
        allowedOrigin: 'http://test.local',
        production: false,
      },
      auth: {} as never,
      admin: {} as never,
      progress: {} as never,
      logger: (entry) => entries.push(entry),
      requestIdFactory: (() => {
        let next = 0
        return () => `test-request-${++next}`
      })(),
    })

    const first = await app(new Request('http://test/api/health?secret=password', {
      headers: { 'x-request-id': 'spoofed', cookie: 'token=secret' },
    }))
    const second = await app(new Request('http://test/api/missing?username=secret'))
    expect(first.headers.get('x-request-id')).toBe('test-request-1')
    expect(second.headers.get('x-request-id')).toBe('test-request-2')
    expect(entries).toEqual([
      { method: 'GET', pathname: '/api/health', status: 200, requestId: 'test-request-1' },
      { method: 'GET', pathname: '/api/missing', status: 404, requestId: 'test-request-2' },
    ])
  })
})
