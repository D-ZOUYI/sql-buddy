import { resolve } from 'node:path'

export interface ServerConfig {
  readonly host: string
  readonly port: number
  readonly databasePath: string
  readonly allowedOrigin: string
  readonly production: boolean
}

const DEFAULT_HOST = '127.0.0.1'
const DEFAULT_PORT = 8787
const DEFAULT_DATABASE_PATH = 'data/sql-buddy.sqlite'
const DEFAULT_ALLOWED_ORIGIN = 'http://127.0.0.1:5173'

const parseHost = (value: string | undefined): string => {
  const host = value ?? DEFAULT_HOST
  if (host.trim() === '') {
    throw new Error('invalid_server_host')
  }
  return host
}

const parsePort = (value: string | undefined): number => {
  const port = Number(value)
  if (!Number.isInteger(port) || port < 1 || port > 65535) {
    throw new Error('invalid_server_port')
  }
  return port
}

const parseAllowedOrigin = (value: string): string => {
  try {
    if (new URL(value).origin !== value) throw new Error('origin_mismatch')
  } catch {
    throw new Error('invalid_allowed_origin')
  }
  return value
}

export const loadConfig = (env: NodeJS.ProcessEnv = process.env): ServerConfig => ({
  host: parseHost(env.SQL_BUDDY_HOST),
  port: parsePort(env.SQL_BUDDY_PORT ?? String(DEFAULT_PORT)),
  databasePath: resolve(env.SQL_BUDDY_DB_PATH ?? DEFAULT_DATABASE_PATH),
  allowedOrigin: parseAllowedOrigin(
    env.SQL_BUDDY_ALLOWED_ORIGIN ?? DEFAULT_ALLOWED_ORIGIN,
  ),
  production: env.NODE_ENV === 'production',
})

export const readServerConfig = loadConfig
export const createServerConfig = loadConfig
