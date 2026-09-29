import type { AddressInfo } from 'node:net'
import { describe, expect, it } from 'vitest'
import { createApiServer } from './index'

describe('createApiServer', () => {
  it('maps adapter failures to the stable internal error response', async () => {
    const server = createApiServer(async () => {
      throw new Error('test adapter failure')
    })

    await new Promise<void>((resolve, reject) => {
      server.once('error', reject)
      server.listen(0, '127.0.0.1', () => resolve())
    })

    try {
      const address = server.address() as AddressInfo
      const response = await fetch(`http://127.0.0.1:${address.port}/api/failure`)

      expect(response.status).toBe(500)
      expect(response.headers.get('content-type')).toBe('application/json; charset=utf-8')
      await expect(response.json()).resolves.toEqual({
        error: {
          code: 'internal_error',
          message: '服务器暂时不可用',
        },
      })
    } finally {
      await new Promise<void>((resolve, reject) => {
        server.close((error) => error ? reject(error) : resolve())
      })
    }
  })

  it('clears stale headers when the response body fails before its first chunk', async () => {
    const server = createApiServer(async () => {
      const body = new ReadableStream<Uint8Array>({
        start(controller) {
          controller.error(new Error('body failure'))
        },
      })
      return new Response(body, {
        headers: {
          'content-length': '999',
          'set-cookie': 'leaked=session',
        },
      })
    })

    await new Promise<void>((resolve, reject) => {
      server.once('error', reject)
      server.listen(0, '127.0.0.1', () => resolve())
    })

    try {
      const address = server.address() as AddressInfo
      const response = await fetch(`http://127.0.0.1:${address.port}/api/body-failure`)

      expect(response.status).toBe(500)
      expect(response.headers.get('content-type')).toBe('application/json; charset=utf-8')
      expect(response.headers.get('set-cookie')).toBeNull()
      expect(response.headers.get('content-length')).not.toBe('999')
      await expect(response.json()).resolves.toEqual({
        error: {
          code: 'internal_error',
          message: '服务器暂时不可用',
        },
      })
    } finally {
      await new Promise<void>((resolve, reject) => {
        server.close((error) => error ? reject(error) : resolve())
      })
    }
  })
})
