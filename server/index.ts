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
import { createNodeAdapter } from './http/node-adapter.js'

const internalError = (): Response => new Response(JSON.stringify({
  error: {
    code: 'internal_error',
    message: '服务器暂时不可用',
  },
}), {
  status: 500,
  headers: {
    'content-type': 'application/json; charset=utf-8',
  },
})

export const createApiServer = (app: ApiApp = createApiApp()): Server => {
  const handleRequest = createNodeAdapter(app)
  return createServer((request, response) => {
    void handleRequest(request, response).catch(async () => {
      if (response.headersSent) {
        response.destroy()
        return
      }
      for (const name of response.getHeaderNames()) response.removeHeader(name)
      const error = internalError()
      response.statusCode = error.status
      error.headers.forEach((value, name) => response.setHeader(name, value))
      response.end(await error.text())
    })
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
    return { app: createApiApp({ config, auth }), database }
  } catch (error) {
    if (database.isOpen) database.close()
    throw error
  }
}

export const startServer = (): Server => {
  const config = readServerConfig()
  const resources = createProductionResources(config)
  let server: Server
  try {
    server = createApiServer(resources.app)
  } catch (error) {
    if (resources.database.isOpen) resources.database.close()
    throw error
  }
  let shutdownStarted = false
  let databaseClosed = false

  const closeDatabase = (): void => {
    if (databaseClosed) return
    databaseClosed = true
    if (resources.database.isOpen) resources.database.close()
  }
  const removeSignals = (): void => {
    process.off('SIGINT', shutdown)
    process.off('SIGTERM', shutdown)
  }
  const shutdown = (): void => {
    if (shutdownStarted) return
    shutdownStarted = true
    if (!server.listening) {
      closeDatabase()
      removeSignals()
      return
    }
    server.close(() => {
      closeDatabase()
      removeSignals()
    })
  }

  process.once('SIGINT', shutdown)
  process.once('SIGTERM', shutdown)
  server.once('close', () => {
    closeDatabase()
    removeSignals()
  })
  server.once('error', () => {
    if (!server.listening) {
      closeDatabase()
      removeSignals()
    }
  })
  try {
    server.listen(config.port, config.host, () => {
      console.log(`SQL Buddy API listening on http://${config.host}:${config.port}`)
    })
  } catch (error) {
    closeDatabase()
    removeSignals()
    throw error
  }
  return server
}

const isMainModule = process.argv[1] !== undefined
  && resolve(fileURLToPath(import.meta.url)) === resolve(process.argv[1])

if (isMainModule) startServer()
