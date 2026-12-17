import type { SqlBuddyDatabase } from './database.js'

export type ProgressImportChoice = 'local' | 'cloud'

export interface ProgressSnapshotRecord {
  readonly userId: string
  readonly schemaVersion: number
  readonly revision: number
  readonly payloadJson: string
  readonly importChoice: ProgressImportChoice | null
  readonly importDecidedAt: string | null
  readonly updatedAt: string
}

export interface ProgressRepository {
  findByUser(userId: string): ProgressSnapshotRecord | null
  insertInitial(snapshot: ProgressSnapshotRecord): boolean
  updateGuarded(snapshot: ProgressSnapshotRecord, expectedRevision: number): boolean
  decideImportGuarded(snapshot: ProgressSnapshotRecord, expectedRevision: number): boolean
}

const columns = `
  user_id, schema_version, revision, payload_json,
  import_choice, import_decided_at, updated_at
`

const requiredText = (row: Record<string, unknown>, column: string): string => {
  const value = row[column]
  if (typeof value !== 'string' || value.length === 0) throw new Error(`invalid_progress_row:${column}`)
  return value
}

const nullableText = (row: Record<string, unknown>, column: string): string | null => {
  const value = row[column]
  if (value !== null && typeof value !== 'string') throw new Error(`invalid_progress_row:${column}`)
  return value
}

const safeInteger = (row: Record<string, unknown>, column: string): number => {
  const value = row[column]
  if (!Number.isSafeInteger(value) || (value as number) < 0) {
    throw new Error(`invalid_progress_row:${column}`)
  }
  return value as number
}

const importChoice = (row: Record<string, unknown>): ProgressImportChoice | null => {
  const value = row.import_choice
  if (value !== null && value !== 'local' && value !== 'cloud') {
    throw new Error('invalid_progress_row:import_choice')
  }
  return value
}

export const mapProgressSnapshotRow = (row: Record<string, unknown>): ProgressSnapshotRecord => ({
  userId: requiredText(row, 'user_id'),
  schemaVersion: safeInteger(row, 'schema_version'),
  revision: safeInteger(row, 'revision'),
  payloadJson: requiredText(row, 'payload_json'),
  importChoice: importChoice(row),
  importDecidedAt: nullableText(row, 'import_decided_at'),
  updatedAt: requiredText(row, 'updated_at'),
})

const changes = (result: { readonly changes: number | bigint }): boolean => Number(result.changes) > 0

export const createProgressRepository = (database: SqlBuddyDatabase): ProgressRepository => {
  const findStatement = database.prepare(`
    SELECT ${columns}
    FROM progress_snapshots
    WHERE user_id = ?
  `)
  const insertInitialStatement = database.prepare(`
    INSERT INTO progress_snapshots (
      user_id, schema_version, revision, payload_json,
      import_choice, import_decided_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(user_id) DO NOTHING
  `)
  const updateGuardedStatement = database.prepare(`
    UPDATE progress_snapshots
    SET schema_version = ?,
        revision = ?,
        payload_json = ?,
        import_choice = ?,
        import_decided_at = ?,
        updated_at = ?
    WHERE user_id = ? AND revision = ?
  `)
  const decideImportGuardedStatement = database.prepare(`
    UPDATE progress_snapshots
    SET schema_version = ?,
        revision = ?,
        payload_json = ?,
        import_choice = ?,
        import_decided_at = ?,
        updated_at = ?
    WHERE user_id = ? AND revision = ? AND import_choice IS NULL
  `)

  return {
    findByUser(userId) {
      const row = findStatement.get(userId)
      return row === undefined ? null : mapProgressSnapshotRow(row)
    },

    insertInitial(snapshot) {
      return changes(insertInitialStatement.run(
        snapshot.userId,
        snapshot.schemaVersion,
        snapshot.revision,
        snapshot.payloadJson,
        snapshot.importChoice,
        snapshot.importDecidedAt,
        snapshot.updatedAt,
      ))
    },

    updateGuarded(snapshot, expectedRevision) {
      return changes(updateGuardedStatement.run(
        snapshot.schemaVersion,
        snapshot.revision,
        snapshot.payloadJson,
        snapshot.importChoice,
        snapshot.importDecidedAt,
        snapshot.updatedAt,
        snapshot.userId,
        expectedRevision,
      ))
    },

    decideImportGuarded(snapshot, expectedRevision) {
      return changes(decideImportGuardedStatement.run(
        snapshot.schemaVersion,
        snapshot.revision,
        snapshot.payloadJson,
        snapshot.importChoice,
        snapshot.importDecidedAt,
        snapshot.updatedAt,
        snapshot.userId,
        expectedRevision,
      ))
    },
  }
}

export const buildProgressRepository = createProgressRepository
