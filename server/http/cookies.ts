import type { ServerConfig } from '../config.js'
import { SESSION_COOKIE } from '../auth/session.js'

export const SESSION_TOKEN_PATTERN = /^[A-Za-z0-9_-]+$/

type ProductionConfig = Pick<ServerConfig, 'production'> | boolean

const isProduction = (config: ProductionConfig): boolean => (
  typeof config === 'boolean' ? config : config.production
)

export const serializeSessionCookie = (token: string, config: ProductionConfig): string => {
  const secure = isProduction(config) ? '; Secure' : ''
  return `${SESSION_COOKIE}=${token}; HttpOnly; SameSite=Lax; Path=/; Max-Age=604800${secure}`
}

export const serializeClearedSessionCookie = (config: ProductionConfig): string => {
  const secure = isProduction(config) ? '; Secure' : ''
  return `${SESSION_COOKIE}=; HttpOnly; SameSite=Lax; Path=/; Max-Age=0${secure}`
}

export const parseSessionCookie = (header: string | null | undefined): string | null => {
  if (typeof header !== 'string') return null

  for (const pair of header.split(';')) {
    const separator = pair.indexOf('=')
    if (separator < 0) continue
    const name = pair.slice(0, separator).trim()
    if (name !== SESSION_COOKIE) continue
    const value = pair.slice(separator + 1).trim()
    if (SESSION_TOKEN_PATTERN.test(value)) return value
  }
  return null
}

export const sessionCookie = serializeSessionCookie
export const clearSessionCookie = serializeClearedSessionCookie
export const readSessionCookie = parseSessionCookie
