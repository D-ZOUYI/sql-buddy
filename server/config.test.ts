import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'
import { readServerConfig } from './config'
import { getApiProxyTarget } from '../vite.config'

describe('readServerConfig', () => {
  it('reads the SQL Buddy environment and applies defaults', () => {
    expect(readServerConfig({})).toEqual({
      host: '127.0.0.1',
      port: 8787,
      databasePath: resolve('data/sql-buddy.sqlite'),
      allowedOrigin: 'http://127.0.0.1:5173',
      production: false,
    })

    expect(readServerConfig({
      SQL_BUDDY_HOST: '0.0.0.0',
      SQL_BUDDY_PORT: '8788',
      SQL_BUDDY_DB_PATH: 'tmp/sql-buddy.sqlite',
      SQL_BUDDY_ALLOWED_ORIGIN: 'https://example.test',
      NODE_ENV: 'production',
    })).toEqual({
      host: '0.0.0.0',
      port: 8788,
      databasePath: resolve('tmp/sql-buddy.sqlite'),
      allowedOrigin: 'https://example.test',
      production: true,
    })
  })

  it('does not consume incidental generic hosting variables', () => {
    expect(readServerConfig({
      HOST: '0.0.0.0',
      PORT: '8788',
      DATABASE_PATH: 'tmp/other.sqlite',
      ALLOWED_ORIGIN: 'https://other.example',
    })).toEqual(readServerConfig({}))
  })

  it.each(['', '   '])('rejects a blank SQL_BUDDY_HOST (%j)', (host) => {
    expect(() => readServerConfig({ SQL_BUDDY_HOST: host })).toThrow('invalid_server_host')
  })

  it('accepts an explicitly configured non-empty host', () => {
    expect(readServerConfig({ SQL_BUDDY_HOST: '0.0.0.0' }).host).toBe('0.0.0.0')
  })

  it.each(['0', '65536', '1.5', 'not-a-port'])('rejects an invalid port (%j)', (port) => {
    expect(() => readServerConfig({ SQL_BUDDY_PORT: port })).toThrow('invalid_server_port')
  })

  it.each(['not-a-url', 'http://127.0.0.1:5173/path'])('rejects an invalid allowed origin (%j)', (origin) => {
    expect(() => readServerConfig({ SQL_BUDDY_ALLOWED_ORIGIN: origin })).toThrow('invalid_allowed_origin')
  })
})

describe('getApiProxyTarget', () => {
  it('uses the same effective SQL Buddy port as the API server', () => {
    expect(getApiProxyTarget({ SQL_BUDDY_PORT: '8788' })).toBe('http://127.0.0.1:8788')
  })
})
