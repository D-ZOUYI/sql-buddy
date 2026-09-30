import { resolve } from 'node:path'
import { createServer, type Server } from 'node:http'
import { fileURLToPath } from 'node:url'
import { createApiApp, type ApiApp } from './app.js'
import { readServerConfig, type ServerConfig } from './config.js'
import { openDatabase, type SqlBuddyDatabase } from './db/database.js'
import { migrateDatabase } from './db/migrations.js'
import { createUserRepository } from './db/users.js'
import { createSessionRepository } from './db/sessions.js'
import { createAuditRepository } from './db/audit.js'
import { createAuthService } from './auth/service.js'
import { createAdminService } from './admin/service.js'
import { createProgressRepository } from './db/progress.js'
import { createProgressService } from './progress/service.js'
import { createNodeAdapter, type NodeAdapterOptions } from './http/node-adapter.js'
import { createStaticHandler } from './http/static.js'
import type { RequestIdFactory, RequestLogger } from './http/request-context.js'

export interface ApiServerOptions extends NodeAdapterOptions {
  readonly production?: boolean
  readonly staticRoot?: string
  readonly logger?: RequestLogger
  readonly requestIdFactory?: RequestIdFactory
}

const rawPathname = (request: { url?: string }): string => {
  const raw = request.url ?? '/'
  if (raw.startsWith('/')) return raw.split('?', 1)[0] ?? '/'
  try {
    return new URL(raw).pathname
  } catch {
    return '/'
  }
}

const decodePathOnce = (pathname: string): string | null => {
  try {
    return decodeURIComponent(pathname)
  } catch {
    return null
  }
}

const isApiBoundary = (pathname: string): boolean => pathname === '/api' || pathname.startsWith('/api/')

export const isApiPath = (pathname: string): boolean => {
  const decoded = decodePathOnce(pathname)
  if (isApiBoundary(pathname) || (decoded !== null && isApiBoundary(decoded))) return true
  if (decoded === null || !decoded.includes('%')) return false
  const suspicious = decodePathOnce(decoded)
  return suspicious !== null && isApiBoundary(suspicious)
}

export const createApiServer = (
  app: ApiApp = createApiApp(),
  options: ApiServerOptions = {},
): Server => {
  const adapterOptions: NodeAdapterOptions = {
    logger: options.logger,
    requestIdFactory: options.requestIdFactory,
  }
  const handleApiRequest = createNodeAdapter(app, adapterOptions)
  const staticHandler = options.production
    ? createStaticHandler(options.staticRoot ?? resolve('dist'), adapterOptions)
    : null
  const handleStaticRequest = staticHandler === null ? null : createNodeAdapter(staticHandler, adapterOptions)
  return createServer((request, response) => {
    const pathname = rawPathname(request)
    const handler = staticHandler !== null && handleStaticRequest !== null && !isApiPath(pathname)
      ? handleStaticRequest
      : handleApiRequest
    void handler(request, response)
  })
}

interface ProductionResources {
  readonly app: ApiApp
  readonly database: SqlBuddyDatabase
}

export const createProductionResources = (config: ServerConfig): ProductionResources => {
  const database = openDatabase(config.databasePath)
  try {
    migrateDatabase(database)
    const users = createUserRepository(database)
    const sessions = createSessionRepository(database)
    const audit = createAuditRepository(database)
    const clock = { now: (): Date => new Date() }
    const auth = createAuthService({ database, users, sessions, audit, clock })
    const admin = createAdminService({ database, users, audit, clock })
    const progress = createProgressService({
      database,
      progress: createProgressRepository(database),
      users,
      clock,
    })
    return { app: createApiApp({ config, auth, admin, progress }), database }
  } catch (error) {
    if (database.isOpen) database.close()
    throw error
  }
}

export type ServerLifecycleSignal = 'SIGINT' | 'SIGTERM'

export interface ServerLifecycleTarget {
  readonly listening: boolean
  once(event: string, listener: (...args: any[]) => void): unknown
  close(callback?: (error?: Error) => void): unknown
}

export interface ServerLifecycleDependencies {
  readonly server: ServerLifecycleTarget
  readonly closeDatabase: () => void
  readonly addSignalHandler: (signal: ServerLifecycleSignal, handler: () => void) => void
  readonly removeSignalHandler: (signal: ServerLifecycleSignal, handler: () => void) => void
}

export interface ServerLifecycle {
  beginStart(): void
  markListening(): void
  handleListenError(error?: unknown): void
  shutdown(): void
}

const safeListenErrorCode = (error: unknown): string => {
  const code = typeof error === 'object' && error !== null && 'code' in error
    ? (error as { code?: unknown }).code
    : undefined
  return typeof code === 'string' && /^[A-Z][A-Z0-9_]{0,63}$/u.test(code)
    ? code
    : 'UNKNOWN_LISTEN_ERROR'
}

const reportListenError = (error: unknown): void => {
  process.exitCode = 1
  try {
    console.error(`SQL Buddy API failed to listen: ${safeListenErrorCode(error)}`)
  } catch {
    // Reporting must not prevent lifecycle cleanup.
  }
}

export const createServerLifecycle = (dependencies: ServerLifecycleDependencies): ServerLifecycle => {
  type State = 'idle' | 'starting' | 'running' | 'closing' | 'closed'
  let state: State = 'idle'
  let shutdownRequested = false
  let closeRequested = false
  let databaseClosed = false
  let signalsRemoved = false

  const closeDatabase = (): void => {
    if (databaseClosed) return
    databaseClosed = true
    dependencies.closeDatabase()
  }

  const removeSignals = (): void => {
    if (signalsRemoved) return
    signalsRemoved = true
    dependencies.removeSignalHandler('SIGINT', shutdown)
    dependencies.removeSignalHandler('SIGTERM', shutdown)
  }

  const finishClosed = (): void => {
    if (state === 'closed') return
    state = 'closed'
    closeDatabase()
    removeSignals()
  }

  const closeServer = (): void => {
    if (closeRequested || state === 'closed') return
    closeRequested = true
    state = 'closing'
    try {
      dependencies.server.close(() => finishClosed())
    } catch (error) {
      const code = typeof error === 'object' && error !== null && 'code' in error
        ? (error as { code?: unknown }).code
        : undefined
      if (code === 'ERR_SERVER_NOT_RUNNING') {
        finishClosed()
        return
      }
      finishClosed()
    }
  }

  const markListening = (): void => {
    if (state !== 'starting') return
    state = 'running'
    if (shutdownRequested) closeServer()
  }

  const handleListenError = (error?: unknown): void => {
    if (state === 'starting' || state === 'idle') {
      reportListenError(error)
      finishClosed()
      return
    }
    if (state === 'running') {
      reportListenError(error)
      closeServer()
    }
  }

  const handleServerClose = (): void => finishClosed()

  function shutdown(): void {
    shutdownRequested = true
    if (state === 'running') closeServer()
  }

  const beginStart = (): void => {
    if (state !== 'idle') return
    state = 'starting'
    dependencies.addSignalHandler('SIGINT', shutdown)
    dependencies.addSignalHandler('SIGTERM', shutdown)
    dependencies.server.once('listening', markListening)
    dependencies.server.once('close', handleServerClose)
    dependencies.server.once('error', handleListenError)
    if (dependencies.server.listening) markListening()
  }

  return { beginStart, markListening, handleListenError, shutdown }
}

export const startServer = (): Server => {
  const config = readServerConfig()
  const resources = createProductionResources(config)
  let server: Server
  try {
    server = createApiServer(resources.app, {
      production: config.production,
      staticRoot: resolve('dist'),
    })
  } catch (error) {
    if (resources.database.isOpen) resources.database.close()
    throw error
  }
  let databaseClosed = false

  const closeDatabase = (): void => {
    if (databaseClosed) return
    databaseClosed = true
    if (resources.database.isOpen) resources.database.close()
  }
  const lifecycle = createServerLifecycle({
    server,
    closeDatabase,
    addSignalHandler: (signal, handler) => process.once(signal, handler),
    removeSignalHandler: (signal, handler) => process.off(signal, handler),
  })
  try {
    lifecycle.beginStart()
  } catch (error) {
    closeDatabase()
    throw error
  }
  try {
    server.listen(config.port, config.host, () => {
      lifecycle.markListening()
      console.log(`SQL Buddy API listening on http://${config.host}:${config.port}`)
    })
  } catch (error) {
    lifecycle.handleListenError(error)
    throw error
  }
  return server
}

const isMainModule = process.argv[1] !== undefined
  && resolve(fileURLToPath(import.meta.url)) === resolve(process.argv[1])

if (isMainModule) startServer()
