import type { SqlBuddyDatabase } from './database'
import type { NewSessionRecord, SessionRecord } from './types'

const sessionColumns = 'id, user_id, token_hash, created_at, expires_at, revoked_at'

const requiredText = (row: Record<string, unknown>, column: string): string => {
  const value = row[column]
  if (typeof value !== 'string') throw new Error(`invalid_session_row:${column}`)
  return value
}

const nullableText = (row: Record<string, unknown>, column: string): string | null => {
  const value = row[column]
  if (value !== null && typeof value !== 'string') throw new Error(`invalid_session_row:${column}`)
  return value
}

const mapSessionRow = (row: Record<string, unknown>): SessionRecord => ({
  id: requiredText(row, 'id'),
  userId: requiredText(row, 'user_id'),
  tokenHash: requiredText(row, 'token_hash'),
  createdAt: requiredText(row, 'created_at'),
  expiresAt: requiredText(row, 'expires_at'),
  revokedAt: nullableText(row, 'revoked_at'),
})

export interface SessionRepository {
  insert(input: NewSessionRecord): void
  findActiveByTokenHash(tokenHash: string, now: string): SessionRecord | null
  revoke(id: string, now: string): boolean
  revokeAllForUser(userId: string, now: string): number
}

export const createSessionRepository = (database: SqlBuddyDatabase): SessionRepository => {
  const insertStatement = database.prepare(`
    INSERT INTO sessions (id, user_id, token_hash, created_at, expires_at, revoked_at)
    VALUES (?, ?, ?, ?, ?, ?)
  `)
  const findActiveStatement = database.prepare(`
    SELECT ${sessionColumns}
    FROM sessions
    WHERE token_hash = ? AND revoked_at IS NULL AND expires_at > ?
  `)
  const revokeStatement = database.prepare(`
    UPDATE sessions
    SET revoked_at = ?
    WHERE id = ? AND revoked_at IS NULL
  `)
  const revokeAllStatement = database.prepare(`
    UPDATE sessions
    SET revoked_at = ?
    WHERE user_id = ? AND revoked_at IS NULL
  `)

  return {
    insert(input) {
      insertStatement.run(
        input.id,
        input.userId,
        input.tokenHash,
        input.createdAt,
        input.expiresAt,
        input.revokedAt ?? null,
      )
    },

    findActiveByTokenHash(tokenHash, now) {
      const row = findActiveStatement.get(tokenHash, now)
      return row === undefined ? null : mapSessionRow(row)
    },

    revoke(id, now) {
      return Number(revokeStatement.run(now, id).changes) > 0
    },

    revokeAllForUser(userId, now) {
      return Number(revokeAllStatement.run(now, userId).changes)
    },
  }
}
