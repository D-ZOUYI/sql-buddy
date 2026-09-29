import { createServer } from 'node:http'
import { createApiApp } from './app.js'
import { readServerConfig } from './config.js'
import { handleNodeRequest } from './http/node-adapter.js'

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

const config = readServerConfig()
const app = createApiApp()

const server = createServer((request, response) => {
  void handleNodeRequest(app, request, response).catch(async () => {
    if (response.headersSent) {
      response.destroy()
      return
    }
    const error = internalError()
    response.statusCode = error.status
    error.headers.forEach((value, name) => response.setHeader(name, value))
    response.end(await error.text())
  })
})

server.listen(config.port, config.host, () => {
  console.log(`SQL Buddy API listening on http://${config.host}:${config.port}`)
})
