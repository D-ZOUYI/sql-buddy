import { createServer } from 'node:http'
import { spawn, type ChildProcess } from 'node:child_process'
import { createConnection } from 'node:net'
import type { AddressInfo } from 'node:net'
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { createApiServer, createServerLifecycle } from './index'
import { JsonRequestError, jsonResponse, parseJson } from './http/json'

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
    const logs: Array<{ method: string; pathname: string; status: number; requestId: string }> = []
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
    }, {
      logger: (entry) => logs.push(entry),
      requestIdFactory: () => 'body-failure-request',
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
      expect(logs).toEqual([{
        method: 'GET',
        pathname: '/api/body-failure',
        status: 500,
        requestId: 'body-failure-request',
      }])
    } finally {
      await new Promise<void>((resolve, reject) => {
        server.close((error) => error ? reject(error) : resolve())
      })
    }
  })

  it('keeps API prefixes on the API app and serves every other production path statically', async () => {
    const root = await mkdtemp(join(process.cwd(), 'task7-production-static-'))
    await writeFile(join(root, 'index.html'), '<!doctype html><main>home</main>', 'utf8')
    await writeFile(join(root, 'asset.txt'), 'asset', 'utf8')
    const logs: Array<{ method: string; pathname: string; status: number; requestId: string }> = []
    const server = createApiServer(async (request) => jsonResponse({
      api: true,
      pathname: new URL(request.url).pathname,
    }), {
      production: true,
      staticRoot: root,
      logger: (entry) => logs.push(entry),
      requestIdFactory: (() => {
        let next = 0
        return () => `production-request-${++next}`
      })(),
    })

    await new Promise<void>((resolve, reject) => {
      server.once('error', reject)
      server.listen(0, '127.0.0.1', () => resolve())
    })

    try {
      const address = server.address() as AddressInfo
      const base = `http://127.0.0.1:${address.port}`
      const api = await fetch(`${base}/api`)
      const apiNested = await fetch(`${base}/api/health`)
      const rootResponse = await fetch(`${base}/`)
      const asset = await fetch(`${base}/asset.txt`)
      const apiary = await fetch(`${base}/apiary`)

      expect(api.status).toBe(200)
      await expect(api.json()).resolves.toEqual({ api: true, pathname: '/api' })
      expect(apiNested.status).toBe(200)
      await expect(apiNested.json()).resolves.toEqual({ api: true, pathname: '/api/health' })
      expect(rootResponse.status).toBe(200)
      await expect(rootResponse.text()).resolves.toContain('<main>home</main>')
      expect(asset.status).toBe(200)
      await expect(asset.text()).resolves.toBe('asset')
      expect(apiary.status).toBe(404)
      expect(api.headers.get('x-request-id')).toBe('production-request-1')
      expect(apiNested.headers.get('x-request-id')).toBe('production-request-2')
      expect(rootResponse.headers.get('x-request-id')).toBe('production-request-3')
      expect(asset.headers.get('x-request-id')).toBe('production-request-4')
      expect(apiary.headers.get('x-request-id')).toBe('production-request-5')
      expect(logs).toHaveLength(5)
      expect(logs.map((entry) => entry.status)).toEqual([200, 200, 200, 200, 404])
      expect(logs.map((entry) => entry.pathname)).toEqual(['/api', '/api/health', '/', '/asset.txt', '/apiary'])
    } finally {
      await new Promise<void>((resolve, reject) => {
        server.close((error) => error ? reject(error) : resolve())
      })
      await rm(root, { recursive: true, force: true })
    }
  })

  it('routes encoded API boundaries to the API and never serves an encoded API file', async () => {
    const root = await mkdtemp(join(process.cwd(), 'task7-encoded-api-'))
    await mkdir(join(root, 'api'), { recursive: true })
    await writeFile(join(root, 'api', 'health'), 'must-not-leak', 'utf8')
    const server = createApiServer(async (request) => jsonResponse({
      api: true,
      pathname: new URL(request.url).pathname,
    }), {
      production: true,
      staticRoot: root,
    })

    await new Promise<void>((resolve, reject) => {
      server.once('error', reject)
      server.listen(0, '127.0.0.1', () => resolve())
    })

    try {
      const address = server.address() as AddressInfo
      const base = `http://127.0.0.1:${address.port}`
      const paths = [
        '/api%2Fhealth',
        '/api%2fhealth',
        '/%61pi/health',
        '/%61pi%2Fhealth',
        '/%61%70%69%2fhealth',
        '/%2561%2570%2569%252fhealth',
      ]
      for (const path of paths) {
        const response = await fetch(`${base}${path}`)
        expect(response.status).toBe(200)
        const body = await response.text()
        expect(body).not.toContain('must-not-leak')
        expect(JSON.parse(body)).toMatchObject({ api: true })
      }
      const apiary = await fetch(`${base}/apiary`)
      expect(apiary.status).toBe(404)
    } finally {
      await new Promise<void>((resolve, reject) => {
        server.close((error) => error ? reject(error) : resolve())
      })
      await rm(root, { recursive: true, force: true })
    }
  })

  it.each([
    'bad\r\nheader',
    '',
    'x'.repeat(10_000),
  ])('falls back to a safe request ID for invalid factory output %j', async (candidate) => {
    const logs: Array<{ method: string; pathname: string; status: number; requestId: string }> = []
    const server = createApiServer(async () => {
      throw new Error('invalid request id test')
    }, {
      logger: (entry) => logs.push(entry),
      requestIdFactory: () => candidate,
    })

    await new Promise<void>((resolve, reject) => {
      server.once('error', reject)
      server.listen(0, '127.0.0.1', () => resolve())
    })

    try {
      const address = server.address() as AddressInfo
      const response = await fetch(`http://127.0.0.1:${address.port}/api/request-id`)
      const requestId = response.headers.get('x-request-id')
      expect(response.status).toBe(500)
      expect(requestId).toMatch(/^[\x21-\x7e]{1,128}$/)
      await expect(response.json()).resolves.toEqual({
        error: {
          code: 'internal_error',
          message: '服务器暂时不可用',
        },
      })
      expect(logs).toEqual([{
        method: 'GET',
        pathname: '/api/request-id',
        status: 500,
        requestId,
      }])
    } finally {
      await new Promise<void>((resolve, reject) => {
        server.close((error) => error ? reject(error) : resolve())
      })
    }
  })

  it('falls back to a safe request ID when the factory throws', async () => {
    const logs: Array<{ method: string; pathname: string; status: number; requestId: string }> = []
    const server = createApiServer(async () => {
      throw new Error('throwing request id test')
    }, {
      logger: (entry) => logs.push(entry),
      requestIdFactory: () => {
        throw new Error('factory failure')
      },
    })

    await new Promise<void>((resolve, reject) => {
      server.once('error', reject)
      server.listen(0, '127.0.0.1', () => resolve())
    })

    try {
      const address = server.address() as AddressInfo
      const response = await fetch(`http://127.0.0.1:${address.port}/api/request-id`)
      const requestId = response.headers.get('x-request-id')
      expect(response.status).toBe(500)
      expect(requestId).toMatch(/^[0-9a-f-]{36}$/)
      expect(logs).toEqual([{
        method: 'GET',
        pathname: '/api/request-id',
        status: 500,
        requestId,
      }])
    } finally {
      await new Promise<void>((resolve, reject) => {
        server.close((error) => error ? reject(error) : resolve())
      })
    }
  })
})

describe('server lifecycle', () => {
  it('reports a startup failure once with a safe code and closes resources once', () => {
    const previousExitCode = process.exitCode
    const previousConsoleError = console.error
    const messages: string[] = []
    let databaseCloseCount = 0
    const listeners = new Map<string, (...args: unknown[]) => void>()
    const removedSignals: string[] = []
    const server = {
      listening: false,
      once(event: string, listener: (...args: unknown[]) => void) {
        listeners.set(event, listener)
        return server
      },
      close() {
        throw new Error('startup failure must not close an unbound server')
      },
    }

    process.exitCode = undefined
    console.error = (...args: unknown[]) => { messages.push(args.map(String).join(' ')) }
    try {
      const lifecycle = createServerLifecycle({
        server,
        closeDatabase: () => { databaseCloseCount += 1 },
        addSignalHandler: () => undefined,
        removeSignalHandler: (signal) => { removedSignals.push(signal) },
      })
      lifecycle.beginStart()
      listeners.get('error')?.({ code: 'EADDRINUSE', message: 'super-secret' })
      listeners.get('error')?.({ code: 'EACCES', message: 'second-secret' })

      expect(process.exitCode).toBe(1)
      expect(messages).toEqual(['SQL Buddy API failed to listen: EADDRINUSE'])
      expect(messages.join(' ')).not.toContain('secret')
      expect(databaseCloseCount).toBe(1)
      expect(removedSignals).toEqual(['SIGINT', 'SIGTERM'])
    } finally {
      process.exitCode = previousExitCode
      console.error = previousConsoleError
    }
  })

  it('reports an asynchronous listen failure and exits nonzero on a port collision', async () => {
    const blocker = createServer()
    const root = await mkdtemp(join(tmpdir(), 'sql-buddy-startup-'))
    let child: ChildProcess | undefined

    try {
      await new Promise<void>((resolve, reject) => {
        blocker.once('error', reject)
        blocker.listen(0, '127.0.0.1', () => resolve())
      })
      const address = blocker.address() as AddressInfo
      child = spawn(process.execPath, ['--import', 'tsx', 'server/index.ts'], {
        cwd: process.cwd(),
        env: {
          ...process.env,
          NODE_ENV: 'test',
          SQL_BUDDY_HOST: '127.0.0.1',
          SQL_BUDDY_PORT: String(address.port),
          SQL_BUDDY_DB_PATH: join(root, 'sql-buddy.sqlite'),
          SQL_BUDDY_ALLOWED_ORIGIN: 'http://127.0.0.1:5173',
        },
        stdio: ['ignore', 'pipe', 'pipe'],
      })

      const result = await new Promise<{ code: number | null; signal: NodeJS.Signals | null; stdout: string; stderr: string }>((resolve, reject) => {
        let stdout = ''
        let stderr = ''
        const timer = setTimeout(() => {
          child?.kill('SIGKILL')
          reject(new Error('startup failure child timed out'))
        }, 5_000)
        child?.stdout?.on('data', (chunk: Buffer | string) => { stdout += chunk.toString() })
        child?.stderr?.on('data', (chunk: Buffer | string) => { stderr += chunk.toString() })
        child?.once('error', (error) => {
          clearTimeout(timer)
          reject(error)
        })
        child?.once('close', (code, signal) => {
          clearTimeout(timer)
          resolve({ code, signal, stdout, stderr })
        })
      })

      expect(result.code).not.toBe(0)
      expect(result.signal).toBeNull()
      expect(result.stderr).toContain('EADDRINUSE')
      expect(result.stderr).not.toContain('super-secret')
    } finally {
      if (child !== undefined && child.exitCode === null) child.kill('SIGKILL')
      await new Promise<void>((resolve, reject) => {
        blocker.close((error) => error ? reject(error) : resolve())
      })
      await rm(root, { recursive: true, force: true })
    }
  })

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

describe('incomplete request shutdown', () => {
  it('closes an incomplete request when the app throws before reading its body', async () => {
    const logs: Array<{ method: string; pathname: string; status: number; requestId: string }> = []
    const server = createApiServer(async () => {
      throw new Error('app failure before body read')
    }, {
      logger: (entry) => logs.push(entry),
      requestIdFactory: () => 'incomplete-failure-request',
    })

    await new Promise<void>((resolve, reject) => {
      server.once('error', reject)
      server.listen(0, '127.0.0.1', () => resolve())
    })

    try {
      const address = server.address() as AddressInfo
      const result = await new Promise<{ data: string; closed: boolean }>((resolve, reject) => {
        const socket = createConnection(address.port, '127.0.0.1')
        let data = ''
        let settled = false
        const timer = setTimeout(() => {
          if (settled) return
          settled = true
          socket.destroy()
          resolve({ data, closed: false })
        }, 1_000)
        socket.setEncoding('utf8')
        socket.on('connect', () => {
          socket.write([
            'POST /api/failure HTTP/1.1',
            'Host: 127.0.0.1',
            'Connection: keep-alive',
            'Content-Type: application/json',
            'Content-Length: 32',
            '',
            '',
          ].join('\r\n'))
        })
        socket.on('data', (chunk: string) => {
          data += chunk
        })
        socket.on('error', (error) => {
          if (!settled) {
            clearTimeout(timer)
            settled = true
            reject(error)
          }
        })
        socket.on('close', () => {
          if (settled) return
          clearTimeout(timer)
          settled = true
          resolve({ data, closed: true })
        })
      })

      expect(result.closed).toBe(true)
      expect(result.data).toContain('HTTP/1.1 500')
      expect(result.data).toMatch(/connection: close/i)
      expect(result.data).toContain('x-request-id: incomplete-failure-request')
      expect(result.data).toContain('internal_error')
      expect(logs).toEqual([{
        method: 'POST',
        pathname: '/api/failure',
        status: 500,
        requestId: 'incomplete-failure-request',
      }])
    } finally {
      await new Promise<void>((resolve, reject) => {
        const timer = setTimeout(() => reject(new Error('server.close timed out')), 1_000)
        server.close((error) => {
          clearTimeout(timer)
          if (error) reject(error)
          else resolve()
        })
      })
    }
  })

  it('returns a complete 500 response when the app throws after a complete request', async () => {
    const logs: Array<{ method: string; pathname: string; status: number; requestId: string }> = []
    const server = createApiServer(async () => {
      throw new Error('complete app failure')
    }, {
      logger: (entry) => logs.push(entry),
      requestIdFactory: () => 'complete-failure-request',
    })

    await new Promise<void>((resolve, reject) => {
      server.once('error', reject)
      server.listen(0, '127.0.0.1', () => resolve())
    })

    try {
      const address = server.address() as AddressInfo
      const response = await fetch(`http://127.0.0.1:${address.port}/api/failure`, {
        method: 'POST',
        headers: { 'content-type': 'application/json', 'content-length': '2' },
        body: '{}',
      })
      expect(response.status).toBe(500)
      expect(response.headers.get('x-request-id')).toBe('complete-failure-request')
      await expect(response.json()).resolves.toEqual({
        error: {
          code: 'internal_error',
          message: '服务器暂时不可用',
        },
      })
      expect(logs).toEqual([{
        method: 'POST',
        pathname: '/api/failure',
        status: 500,
        requestId: 'complete-failure-request',
      }])
    } finally {
      await new Promise<void>((resolve, reject) => {
        server.close((error) => error ? reject(error) : resolve())
      })
    }
  })

  it('returns 413 and closes an incomplete oversized request so server.close completes', async () => {
    const server = createApiServer(async (request) => {
      try {
        await parseJson(request)
        return jsonResponse({ ok: true })
      } catch (error) {
        if (error instanceof JsonRequestError) {
          return jsonResponse({ error: { code: error.code, message: error.message } }, error.status)
        }
        throw error
      }
    })

    await new Promise<void>((resolve, reject) => {
      server.once('error', reject)
      server.listen(0, '127.0.0.1', () => resolve())
    })

    const address = server.address() as AddressInfo
    const response = await new Promise<string>((resolve, reject) => {
      const socket = createConnection(address.port, '127.0.0.1')
      let data = ''
      const timer = setTimeout(() => {
        socket.destroy()
        reject(new Error('timed out waiting for closed incomplete request'))
      }, 1_000)
      socket.setEncoding('utf8')
      socket.on('connect', () => {
        socket.write([
          'POST /api/auth/register HTTP/1.1',
          'Host: 127.0.0.1',
          'Connection: keep-alive',
          'Content-Type: application/json',
          'Content-Length: 1100001',
          '',
          '',
        ].join('\r\n'))
      })
      socket.on('data', (chunk: string) => {
        data += chunk
        if (data.includes('\r\n0\r\n\r\n') || data.includes('error')) {
          clearTimeout(timer)
          resolve(data)
        }
      })
      socket.on('error', (error) => {
        clearTimeout(timer)
        reject(error)
      })
      socket.on('close', () => {
        clearTimeout(timer)
        if (!data.includes('413')) reject(new Error(`unexpected response: ${data}`))
      })
    })

    expect(response).toContain('413')
    await new Promise<void>((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error('server.close timed out')), 1_000)
      server.close((error) => {
        clearTimeout(timer)
        if (error) reject(error)
        else resolve()
      })
    })
  })

  it('flushes a complete oversized body as a full 413 response without resetting the socket', async () => {
    const server = createApiServer(async (request) => {
      try {
        await parseJson(request)
        return jsonResponse({ ok: true })
      } catch (error) {
        if (error instanceof JsonRequestError) {
          return jsonResponse({ error: { code: error.code, message: error.message } }, error.status)
        }
        throw error
      }
    })

    await new Promise<void>((resolve, reject) => {
      server.once('error', reject)
      server.listen(0, '127.0.0.1', () => resolve())
    })

    const address = server.address() as AddressInfo
    const body = JSON.stringify({ payload: 'x'.repeat(1_100_000) })
    const response = await new Promise<string>((resolve, reject) => {
      const socket = createConnection(address.port, '127.0.0.1')
      let data = ''
      let responseComplete = false
      const timer = setTimeout(() => {
        socket.destroy()
        reject(new Error('timed out waiting for complete oversized response'))
      }, 2_000)
      socket.setEncoding('utf8')
      socket.on('connect', () => {
        socket.write([
          'POST /api/auth/register HTTP/1.1',
          'Host: 127.0.0.1',
          'Connection: keep-alive',
          'Content-Type: application/json',
          `Content-Length: ${Buffer.byteLength(body)}`,
          '',
          body,
        ].join('\r\n'))
      })
      socket.on('data', (chunk: string) => {
        data += chunk
        if (!responseComplete && data.includes('\r\n0\r\n\r\n')) {
          responseComplete = true
          socket.end()
        }
      })
      socket.on('error', (error) => {
        clearTimeout(timer)
        reject(error)
      })
      socket.on('close', () => {
        clearTimeout(timer)
        if (!responseComplete) reject(new Error(`incomplete response: ${data}`))
        else resolve(data)
      })
    })

    expect(response).toContain('HTTP/1.1 413')
    expect(response).toContain('body_too_large')
    await new Promise<void>((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error('server.close timed out')), 1_000)
      server.close((error) => {
        clearTimeout(timer)
        if (error) reject(error)
        else resolve()
      })
    })
  })
})
