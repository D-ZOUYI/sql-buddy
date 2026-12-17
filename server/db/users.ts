import type { SqlBuddyDatabase } from './database'
import type { NewUserRecord, UserRecord, UserRole, UserStatus } from './types'
import { isUserRole, isUserStatus } from './types'

const userColumns = `
  id, username_display, username_key, password_salt, password_hash,
  role, status, application_reason, rejection_reason, created_at,
  application_submitted_at, status_updated_at, updated_at
`

const requiredText = (row: Record<string, unknown>, column: string): string => {
  const value = row[column]
  if (typeof value !== 'string') throw new Error(`invalid_user_row:${column}`)
  return value
}

const nullableText = (row: Record<string, unknown>, column: string): string | null => {
  const value = row[column]
  if (value !== null && typeof value !== 'string') throw new Error(`invalid_user_row:${column}`)
  return value
}

const mapUserRow = (row: Record<string, unknown>): UserRecord => {
  const role = requiredText(row, 'role')
  const status = requiredText(row, 'status')
  if (!isUserRole(role)) throw new Error('invalid_user_row:role')
  if (!isUserStatus(status)) throw new Error('invalid_user_row:status')

  return {
    id: requiredText(row, 'id'),
    usernameDisplay: requiredText(row, 'username_display'),
    usernameKey: requiredText(row, 'username_key'),
    passwordSalt: requiredText(row, 'password_salt'),
    passwordHash: requiredText(row, 'password_hash'),
    role,
    status,
    applicationReason: requiredText(row, 'application_reason'),
    rejectionReason: nullableText(row, 'rejection_reason'),
    createdAt: requiredText(row, 'created_at'),
    applicationSubmittedAt: requiredText(row, 'application_submitted_at'),
    statusUpdatedAt: requiredText(row, 'status_updated_at'),
    updatedAt: requiredText(row, 'updated_at'),
  }
}

const mapUsers = (rows: readonly Record<string, unknown>[]): readonly UserRecord[] => rows.map(mapUserRow)

const assertRole = (value: UserRole): void => {
  if (!isUserRole(value)) throw new Error('invalid_user_role')
}

const assertStatus = (value: UserStatus): void => {
  if (!isUserStatus(value)) throw new Error('invalid_user_status')
}

export interface UserRepository {
  insert(input: NewUserRecord): void
  findById(id: string): UserRecord | null
  findByUsernameKey(usernameKey: string): UserRecord | null
  listByStatus(status?: UserStatus): readonly UserRecord[]
  updateApplication(id: string, reason: string, now: string): boolean
  transition(id: string, from: readonly UserStatus[], to: UserStatus, reason: string | null, now: string): boolean
}

export const createUserRepository = (database: SqlBuddyDatabase): UserRepository => {
  const insertStatement = database.prepare(`
    INSERT INTO users (
      id, username_display, username_key, password_salt, password_hash,
      role, status, application_reason, rejection_reason, created_at,
      application_submitted_at, status_updated_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `)
  const findByIdStatement = database.prepare(`SELECT ${userColumns} FROM users WHERE id = ?`)
  const findByUsernameKeyStatement = database.prepare(`SELECT ${userColumns} FROM users WHERE username_key = ?`)
  const listStatement = database.prepare(`
    SELECT ${userColumns}
    FROM users
    WHERE status = ?
    ORDER BY application_submitted_at ASC, id ASC
  `)
  const listAllStatement = database.prepare(`
    SELECT ${userColumns}
    FROM users
    ORDER BY application_submitted_at ASC, id ASC
  `)
  const updateApplicationStatement = database.prepare(`
    UPDATE users
    SET application_reason = ?,
        status = 'pending',
        rejection_reason = NULL,
        application_submitted_at = ?,
        status_updated_at = ?,
        updated_at = ?
    WHERE id = ? AND status = 'rejected'
  `)
  const transitionStatement = database.prepare(`
    UPDATE users
    SET status = ?,
        rejection_reason = ?,
        status_updated_at = ?,
        updated_at = ?
    WHERE id = ?
      AND status IN (?, ?, ?, ?)
  `)

  return {
    insert(input) {
      assertRole(input.role)
      assertStatus(input.status)
      insertStatement.run(
        input.id,
        input.usernameDisplay,
        input.usernameKey,
        input.passwordSalt,
        input.passwordHash,
        input.role,
        input.status,
        input.applicationReason,
        null,
        input.now,
        input.now,
        input.now,
        input.now,
      )
    },

    findById(id) {
      const row = findByIdStatement.get(id)
      return row === undefined ? null : mapUserRow(row)
    },

    findByUsernameKey(usernameKey) {
      const row = findByUsernameKeyStatement.get(usernameKey)
      return row === undefined ? null : mapUserRow(row)
    },

    listByStatus(status) {
      if (status !== undefined) {
        assertStatus(status)
        return mapUsers(listStatement.all(status))
      }
      return mapUsers(listAllStatement.all())
    },

    updateApplication(id, reason, now) {
      return Number(updateApplicationStatement.run(reason, now, now, now, id).changes) > 0
    },

    transition(id, from, to, reason, now) {
      if (from.length === 0) return false
      assertStatus(to)

      const statuses = [...new Set(from)]
      statuses.forEach(assertStatus)
      const allowed: Array<UserStatus | null> = [...statuses]
      while (allowed.length < 4) allowed.push(null)

      return Number(transitionStatement.run(to, reason, now, now, id, ...allowed).changes) > 0
    },
  }
}
