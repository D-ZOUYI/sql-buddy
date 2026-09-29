import type { AddressInfo } from 'node:net'
import { describe, expect, it } from 'vitest'
import { createApiServer, createServerLifecycle } from './index'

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

describe('server lifecycle', () => {
  it('does not close SQLite until a pending listen is closed', () => {
    let listening = false
    let databaseCloseCount = 0
    let serverCloseCount = 0
    let closeCallback: ((error?: Error) => void) | undefined
    const listeners = new Map<string, (...args: unknown[]) => void>()
    const signals = new Map<string, () => void>()
    const removedSignals: string[] = []
    const server = {
      get listening() {
        return listening
      },
      once(event: string, listener: (...args: unknown[]) => void) {
        listeners.set(event, listener)
        return server
      },
      close(callback?: (error?: Error) => void) {
        serverCloseCount += 1
        closeCallback = callback
        return server
      },
    }

    const lifecycle = createServerLifecycle({
      server,
      closeDatabase: () => {
        databaseCloseCount += 1
      },
      addSignalHandler: (signal, handler) => signals.set(signal, handler),
      removeSignalHandler: (signal) => removedSignals.push(signal),
    })
    lifecycle.beginStart()

    signals.get('SIGTERM')?.()
    expect(serverCloseCount).toBe(0)
    expect(databaseCloseCount).toBe(0)

    listening = true
    listeners.get('listening')?.()
    expect(serverCloseCount).toBe(1)
    expect(databaseCloseCount).toBe(0)

    closeCallback?.()
    expect(databaseCloseCount).toBe(1)
    lifecycle.shutdown()
    expect(serverCloseCount).toBe(1)
    expect(removedSignals).toEqual(['SIGINT', 'SIGTERM'])
  })

  it('treats ERR_SERVER_NOT_RUNNING while closing as a definitive close', () => {
    let databaseCloseCount = 0
    let closeCallback: ((error?: Error) => void) | undefined
    const listeners = new Map<string, (...args: unknown[]) => void>()
    const server = {
      listening: true,
      once(event: string, listener: (...args: unknown[]) => void) {
        listeners.set(event, listener)
        return server
      },
      close(callback?: (error?: Error) => void) {
        closeCallback = callback
        return server
      },
    }
    const lifecycle = createServerLifecycle({
      server,
      closeDatabase: () => {
        databaseCloseCount += 1
      },
      addSignalHandler: () => undefined,
      removeSignalHandler: () => undefined,
    })

    lifecycle.beginStart()
    listeners.get('listening')?.()
    lifecycle.shutdown()
    const error = Object.assign(new Error('not running'), { code: 'ERR_SERVER_NOT_RUNNING' })
    closeCallback?.(error)
    expect(databaseCloseCount).toBe(1)
  })
})
