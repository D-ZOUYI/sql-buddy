import { createHash, randomBytes, randomUUID } from 'node:crypto'

export const SESSION_COOKIE = 'sql_buddy_session'
export const SESSION_TTL_MS = 7 * 24 * 60 * 60 * 1000

export const hashSessionToken = (token: string): string => createHash('sha256')
  .update(token)
  .digest('base64url')

export interface SessionMaterial {
  readonly id: string
  readonly token: string
  readonly tokenHash: string
  readonly createdAt: string
  readonly expiresAt: string
}

export const createSessionMaterial = (now: Date): SessionMaterial => {
  const token = randomBytes(32).toString('base64url')
  return {
    id: randomUUID(),
    token,
    tokenHash: hashSessionToken(token),
    createdAt: now.toISOString(),
    expiresAt: new Date(now.getTime() + SESSION_TTL_MS).toISOString(),
  }
}
