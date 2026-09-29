import type { SqlBuddyDatabase } from './database'
import type { AuditAction, AuditRecord, NewAuditRecord } from './types'
import { isAuditAction } from './types'

const auditColumns = 'id, actor_user_id, target_user_id, action, reason, created_at'

const requiredText = (row: Record<string, unknown>, column: string): string => {
  const value = row[column]
  if (typeof value !== 'string') throw new Error(`invalid_audit_row:${column}`)
  return value
}

const nullableText = (row: Record<string, unknown>, column: string): string | null => {
  const value = row[column]
  if (value !== null && typeof value !== 'string') throw new Error(`invalid_audit_row:${column}`)
  return value
}

const mapAuditRow = (row: Record<string, unknown>): AuditRecord => {
  const action = requiredText(row, 'action')
  if (!isAuditAction(action)) throw new Error('invalid_audit_row:action')

  return {
    id: requiredText(row, 'id'),
    actorUserId: requiredText(row, 'actor_user_id'),
    targetUserId: requiredText(row, 'target_user_id'),
    action,
    reason: nullableText(row, 'reason'),
    createdAt: requiredText(row, 'created_at'),
  }
}

export interface AuditRepository {
  append(input: NewAuditRecord): void
  listForTarget(targetUserId: string): readonly AuditRecord[]
}

export const createAuditRepository = (database: SqlBuddyDatabase): AuditRepository => {
  const appendStatement = database.prepare(`
    INSERT INTO review_audit (id, actor_user_id, target_user_id, action, reason, created_at)
    VALUES (?, ?, ?, ?, ?, ?)
  `)
  const listStatement = database.prepare(`
    SELECT ${auditColumns}
    FROM review_audit
    WHERE target_user_id = ?
    ORDER BY created_at ASC, rowid ASC
  `)

  return {
    append(input) {
      if (!isAuditAction(input.action as AuditAction)) throw new Error('invalid_audit_action')
      appendStatement.run(
        input.id,
        input.actorUserId,
        input.targetUserId,
        input.action,
        input.reason ?? null,
        input.createdAt,
      )
    },

    listForTarget(targetUserId) {
      return listStatement.all(targetUserId).map(mapAuditRow)
    },
  }
}
