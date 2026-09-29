import type { SqlBuddyDatabase } from './database'

const MIGRATION_VERSION = 1

const migrationTables = {
  users: [
    'id', 'username_display', 'username_key', 'password_salt', 'password_hash',
    'role', 'status', 'application_reason', 'rejection_reason', 'created_at',
    'application_submitted_at', 'status_updated_at', 'updated_at',
  ],
  sessions: ['id', 'user_id', 'token_hash', 'created_at', 'expires_at', 'revoked_at'],
  progress_snapshots: [
    'user_id', 'schema_version', 'revision', 'payload_json', 'import_choice',
    'import_decided_at', 'updated_at',
  ],
  review_audit: ['id', 'actor_user_id', 'target_user_id', 'action', 'reason', 'created_at'],
} as const

const migrationIndexes = ['sessions_user_id_idx', 'review_audit_target_idx'] as const

const tableExists = (database: SqlBuddyDatabase, name: string): boolean => {
  const row = database.prepare(`
    SELECT 1 AS present
    FROM sqlite_master
    WHERE type = 'table' AND name = ?
  `).get(name)
  return row !== undefined
}

const schemaIsComplete = (database: SqlBuddyDatabase): boolean => {
  for (const [table, columns] of Object.entries(migrationTables)) {
    if (!tableExists(database, table)) return false

    const actualColumns = database.prepare(`PRAGMA table_info(${table})`).all().map((row) => row.name)
    if (!columns.every((column) => actualColumns.includes(column))) return false
  }

  return migrationIndexes.every((index) => database.prepare(`
    SELECT 1 AS present
    FROM sqlite_master
    WHERE type = 'index' AND name = ?
  `).get(index) !== undefined)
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

    const versions = database.prepare('SELECT version FROM schema_migrations ORDER BY version').all()
      .map((row) => row.version)
    if (versions.some((version) => version !== MIGRATION_VERSION)) {
      throw new Error('unsupported_schema_migration')
    }

    if (versions.includes(MIGRATION_VERSION)) {
      if (!schemaIsComplete(database)) throw new Error('incomplete_schema')
      database.exec('COMMIT')
      return
    }

    if (Object.keys(migrationTables).some((table) => tableExists(database, table))) {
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
