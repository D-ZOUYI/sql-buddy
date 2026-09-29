import type { SqlBuddyDatabase } from './database'

const MIGRATION_VERSION = 1

interface ColumnContract {
  readonly name: string
  readonly type: string
  readonly notnull: number
  readonly pk: number
  readonly defaultValue: string | null
}

interface ForeignKeyContract {
  readonly table: string
  readonly from: string
  readonly to: string
  readonly onUpdate: string
  readonly onDelete: string
  readonly match: string
}

interface NamedIndexContract {
  readonly table: string
  readonly name: string
  readonly columns: readonly string[]
}

const column = (
  name: string,
  type: string,
  notnull: number,
  pk: number,
  defaultValue: string | null = null,
): ColumnContract => ({ name, type, notnull, pk, defaultValue })

const migrationTables: Record<string, readonly ColumnContract[]> = {
  schema_migrations: [
    column('version', 'INTEGER', 0, 1),
    column('applied_at', 'TEXT', 1, 0),
  ],
  users: [
    column('id', 'TEXT', 1, 1),
    column('username_display', 'TEXT', 1, 0),
    column('username_key', 'TEXT', 1, 0),
    column('password_salt', 'TEXT', 1, 0),
    column('password_hash', 'TEXT', 1, 0),
    column('role', 'TEXT', 1, 0),
    column('status', 'TEXT', 1, 0),
    column('application_reason', 'TEXT', 1, 0),
    column('rejection_reason', 'TEXT', 0, 0),
    column('created_at', 'TEXT', 1, 0),
    column('application_submitted_at', 'TEXT', 1, 0),
    column('status_updated_at', 'TEXT', 1, 0),
    column('updated_at', 'TEXT', 1, 0),
  ],
  sessions: [
    column('id', 'TEXT', 1, 1),
    column('user_id', 'TEXT', 1, 0),
    column('token_hash', 'TEXT', 1, 0),
    column('created_at', 'TEXT', 1, 0),
    column('expires_at', 'TEXT', 1, 0),
    column('revoked_at', 'TEXT', 0, 0),
  ],
  progress_snapshots: [
    column('user_id', 'TEXT', 1, 1),
    column('schema_version', 'INTEGER', 1, 0),
    column('revision', 'INTEGER', 1, 0),
    column('payload_json', 'TEXT', 1, 0),
    column('import_choice', 'TEXT', 0, 0),
    column('import_decided_at', 'TEXT', 0, 0),
    column('updated_at', 'TEXT', 1, 0),
  ],
  review_audit: [
    column('id', 'TEXT', 1, 1),
    column('actor_user_id', 'TEXT', 1, 0),
    column('target_user_id', 'TEXT', 1, 0),
    column('action', 'TEXT', 1, 0),
    column('reason', 'TEXT', 0, 0),
    column('created_at', 'TEXT', 1, 0),
  ],
}

const namedIndexes: readonly NamedIndexContract[] = [
  { table: 'sessions', name: 'sessions_user_id_idx', columns: ['user_id'] },
  { table: 'review_audit', name: 'review_audit_target_idx', columns: ['target_user_id', 'created_at'] },
]

const expectedForeignKeys: Record<string, readonly ForeignKeyContract[]> = {
  schema_migrations: [],
  users: [],
  sessions: [{
    table: 'users', from: 'user_id', to: 'id', onUpdate: 'NO ACTION', onDelete: 'CASCADE', match: 'NONE',
  }],
  progress_snapshots: [{
    table: 'users', from: 'user_id', to: 'id', onUpdate: 'NO ACTION', onDelete: 'CASCADE', match: 'NONE',
  }],
  review_audit: [
    { table: 'users', from: 'actor_user_id', to: 'id', onUpdate: 'NO ACTION', onDelete: 'NO ACTION', match: 'NONE' },
    { table: 'users', from: 'target_user_id', to: 'id', onUpdate: 'NO ACTION', onDelete: 'NO ACTION', match: 'NONE' },
  ],
}

const requiredCheckFragments: Record<string, readonly string[]> = {
  schema_migrations: [],
  users: [
    "check(rolein('learner','admin'))",
    "check(statusin('pending','approved','rejected','suspended'))",
  ],
  sessions: [],
  progress_snapshots: ["check(import_choicein('local','cloud'))"],
  review_audit: ["check(actionin('applied','resubmitted','approved','rejected','suspended','restored'))"],
}

const tableExists = (database: SqlBuddyDatabase, name: string): boolean => {
  const row = database.prepare(`
    SELECT 1 AS present
    FROM sqlite_master
    WHERE type = 'table' AND name = ?
  `).get(name)
  return row !== undefined
}

const readString = (row: Record<string, unknown>, key: string): string | null => {
  const value = row[key]
  return typeof value === 'string' ? value : null
}

const readNumber = (row: Record<string, unknown>, key: string): number | null => {
  const value = row[key]
  return typeof value === 'number' ? value : null
}

const columnsMatch = (database: SqlBuddyDatabase, table: string, expected: readonly ColumnContract[]): boolean => {
  const actual = database.prepare(`PRAGMA table_info(${table})`).all().map((row) => ({
    name: readString(row, 'name'),
    type: readString(row, 'type'),
    notnull: readNumber(row, 'notnull'),
    pk: readNumber(row, 'pk'),
    defaultValue: row.dflt_value === null || typeof row.dflt_value === 'string' ? row.dflt_value : undefined,
  }))

  if (actual.length !== expected.length) return false
  return expected.every((column, index) => {
    const candidate = actual[index]
    return candidate !== undefined
      && candidate.name === column.name
      && candidate.type?.toUpperCase() === column.type
      && candidate.notnull === column.notnull
      && candidate.pk === column.pk
      && candidate.defaultValue === column.defaultValue
  })
}

const indexInfo = (database: SqlBuddyDatabase, name: string): readonly string[] | null => {
  const columns = database.prepare(`PRAGMA index_info(${name})`).all().map((row) => readString(row, 'name'))
  return columns.every((column): column is string => column !== null) ? columns : null
}

const hasUniqueIndex = (database: SqlBuddyDatabase, table: string, columns: readonly string[]): boolean => {
  const indexes = database.prepare(`PRAGMA index_list(${table})`).all()
  return indexes.some((row) => {
    if (readNumber(row, 'unique') !== 1 || readNumber(row, 'partial') !== 0) return false
    const name = readString(row, 'name')
    return name !== null && JSON.stringify(indexInfo(database, name)) === JSON.stringify(columns)
  })
}

const namedIndexMatches = (database: SqlBuddyDatabase, contract: NamedIndexContract): boolean => {
  const index = database.prepare(`PRAGMA index_list(${contract.table})`).all().find(
    (row) => readString(row, 'name') === contract.name,
  )
  if (index === undefined) return false
  if (readNumber(index, 'unique') !== 0 || readNumber(index, 'partial') !== 0 || readString(index, 'origin') !== 'c') return false
  return JSON.stringify(indexInfo(database, contract.name)) === JSON.stringify(contract.columns)
}

const foreignKeysMatch = (database: SqlBuddyDatabase, table: string): boolean => {
  const actual = database.prepare(`PRAGMA foreign_key_list(${table})`).all().map((row) => ({
    table: readString(row, 'table'),
    from: readString(row, 'from'),
    to: readString(row, 'to'),
    onUpdate: readString(row, 'on_update'),
    onDelete: readString(row, 'on_delete'),
    match: readString(row, 'match'),
  })).sort((left, right) => `${left.from}:${left.to}`.localeCompare(`${right.from}:${right.to}`))
  const expected = [...(expectedForeignKeys[table] ?? [])].sort((left, right) => `${left.from}:${left.to}`.localeCompare(`${right.from}:${right.to}`))
  return JSON.stringify(actual) === JSON.stringify(expected)
}

const normalizedTableSql = (database: SqlBuddyDatabase, table: string): string | null => {
  const row = database.prepare(`
    SELECT sql FROM sqlite_master WHERE type = 'table' AND name = ?
  `).get(table)
  const sql = row?.sql
  if (typeof sql !== 'string') return null
  return sql
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/--[^\r\n]*/g, '')
    .toLowerCase()
    .replace(/\s+/g, '')
}

const checksMatch = (database: SqlBuddyDatabase, table: string): boolean => {
  const sql = normalizedTableSql(database, table)
  if (sql === null) return false
  return (requiredCheckFragments[table] ?? []).every((fragment) => sql.includes(fragment))
}

const schemaIsComplete = (database: SqlBuddyDatabase): boolean => {
  for (const [table, columns] of Object.entries(migrationTables)) {
    if (!tableExists(database, table)) return false
    if (!columnsMatch(database, table, columns)) return false
    if (!foreignKeysMatch(database, table)) return false
    if (!checksMatch(database, table)) return false
  }

  return hasUniqueIndex(database, 'users', ['username_key'])
    && hasUniqueIndex(database, 'sessions', ['token_hash'])
    && namedIndexes.every((index) => namedIndexMatches(database, index))
}

const createSchema = (database: SqlBuddyDatabase): void => {
  database.exec(`
    CREATE TABLE users (
      id TEXT PRIMARY KEY NOT NULL,
      username_display TEXT NOT NULL,
      username_key TEXT NOT NULL UNIQUE,
      password_salt TEXT NOT NULL,
      password_hash TEXT NOT NULL,
      role TEXT NOT NULL CHECK (role IN ('learner', 'admin')),
      status TEXT NOT NULL CHECK (status IN ('pending', 'approved', 'rejected', 'suspended')),
      application_reason TEXT NOT NULL,
      rejection_reason TEXT,
      created_at TEXT NOT NULL,
      application_submitted_at TEXT NOT NULL,
      status_updated_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE sessions (
      id TEXT PRIMARY KEY NOT NULL,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      token_hash TEXT NOT NULL UNIQUE,
      created_at TEXT NOT NULL,
      expires_at TEXT NOT NULL,
      revoked_at TEXT
    );

    CREATE TABLE progress_snapshots (
      user_id TEXT PRIMARY KEY NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      schema_version INTEGER NOT NULL,
      revision INTEGER NOT NULL,
      payload_json TEXT NOT NULL,
      import_choice TEXT CHECK (import_choice IN ('local', 'cloud')),
      import_decided_at TEXT,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE review_audit (
      id TEXT PRIMARY KEY NOT NULL,
      actor_user_id TEXT NOT NULL REFERENCES users(id),
      target_user_id TEXT NOT NULL REFERENCES users(id),
      action TEXT NOT NULL CHECK (action IN ('applied', 'resubmitted', 'approved', 'rejected', 'suspended', 'restored')),
      reason TEXT,
      created_at TEXT NOT NULL
    );

    CREATE INDEX sessions_user_id_idx ON sessions(user_id);
    CREATE INDEX review_audit_target_idx ON review_audit(target_user_id, created_at);
  `)
}

export const migrateDatabase = (database: SqlBuddyDatabase): void => {
  database.exec('BEGIN IMMEDIATE')

  try {
    database.exec(`
      CREATE TABLE IF NOT EXISTS schema_migrations (
        version INTEGER PRIMARY KEY,
        applied_at TEXT NOT NULL
      )
    `)

    if (!columnsMatch(database, 'schema_migrations', migrationTables.schema_migrations)) {
      throw new Error('incomplete_schema')
    }

    const migrationRows = database.prepare('SELECT version, applied_at FROM schema_migrations ORDER BY version').all()
    if (migrationRows.some((row) => (
      typeof row.version !== 'number'
      || typeof row.applied_at !== 'string'
      || row.applied_at.trim() === ''
    ))) {
      throw new Error('incomplete_schema')
    }

    const versions = migrationRows.map((row) => row.version)
    if (versions.some((version) => version !== MIGRATION_VERSION)) {
      throw new Error('unsupported_schema_migration')
    }

    if (versions.includes(MIGRATION_VERSION)) {
      if (!schemaIsComplete(database)) throw new Error('incomplete_schema')
      database.exec('COMMIT')
      return
    }

    if (Object.keys(migrationTables).some((table) => table !== 'schema_migrations' && tableExists(database, table))) {
      throw new Error('incomplete_schema')
    }

    createSchema(database)
    database.prepare(`
      INSERT INTO schema_migrations(version, applied_at)
      VALUES (?, ?)
    `).run(MIGRATION_VERSION, new Date().toISOString())
    database.exec('COMMIT')
  } catch (error) {
    if (database.isTransaction) database.exec('ROLLBACK')
    throw error
  }
}
