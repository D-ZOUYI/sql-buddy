import { resolve } from 'node:path'
import { createServer, type Server } from 'node:http'
import { fileURLToPath } from 'node:url'
import { createApiApp, type ApiApp } from './app.js'
import { readServerConfig } from './config.js'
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

export const startServer = (): Server => {
  const config = readServerConfig()
  const server = createApiServer()
  server.listen(config.port, config.host, () => {
    console.log(`SQL Buddy API listening on http://${config.host}:${config.port}`)
  })
  return server
}

const isMainModule = process.argv[1] !== undefined
  && resolve(fileURLToPath(import.meta.url)) === resolve(process.argv[1])

if (isMainModule) startServer()
