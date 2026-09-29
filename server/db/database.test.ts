import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { openDatabase, type SqlBuddyDatabase } from './database'
import { migrateDatabase } from './migrations'

describe('SQLite database foundation', () => {
  const openDatabases: SqlBuddyDatabase[] = []

  afterEach(() => {
    for (const database of openDatabases.splice(0)) {
      if (database.isOpen) database.close()
    }
  })

  it('creates the schema, enables foreign keys, and is idempotent', () => {
    const database = openDatabase(':memory:')
    openDatabases.push(database)

    migrateDatabase(database)
    migrateDatabase(database)

    const tables = database.prepare(`
      SELECT name FROM sqlite_master
      WHERE type = 'table' AND name NOT LIKE 'sqlite_%'
      ORDER BY name
    `).all().map((row) => row.name)

    expect(tables).toEqual([
      'progress_snapshots',
      'review_audit',
      'schema_migrations',
      'sessions',
      'users',
    ])
    expect(database.prepare('SELECT foreign_keys FROM pragma_foreign_keys').get()).toEqual({
      foreign_keys: 1,
    })
    expect(database.prepare('SELECT COUNT(*) AS count FROM schema_migrations').get()).toEqual({
      count: 1,
    })
    expect(database.prepare(`
      SELECT name FROM sqlite_master
      WHERE type = 'index' AND name IN ('sessions_user_id_idx', 'review_audit_target_idx')
      ORDER BY name
    `).all().map((row) => row.name)).toEqual([
      'review_audit_target_idx',
      'sessions_user_id_idx',
    ])
  })

  it('creates parent directories and enables WAL for file databases', () => {
    const root = mkdtempSync(join(tmpdir(), 'sql-buddy-db-'))
    const path = join(root, 'nested', 'sql-buddy.sqlite')

    try {
      const database = openDatabase(path)
      openDatabases.push(database)
      migrateDatabase(database)

      expect(existsSync(dirname(path))).toBe(true)
      expect(existsSync(path)).toBe(true)
      expect(database.prepare('PRAGMA journal_mode').get()).toEqual({ journal_mode: 'wal' })
      expect(database.prepare('PRAGMA busy_timeout').get()).toEqual({ timeout: 5000 })

      database.close()
      expect(readFileSync(path).length).toBeGreaterThan(0)
    } finally {
      rmSync(root, { recursive: true, force: true })
    }
  })

  it('does not mark a partially-created schema as migrated', () => {
    const database = openDatabase(':memory:')
    openDatabases.push(database)
    database.exec('CREATE TABLE users (id TEXT PRIMARY KEY)')

    expect(() => migrateDatabase(database)).toThrow()
    expect(database.prepare(`
      SELECT COUNT(*) AS count FROM sqlite_master
      WHERE type = 'table' AND name = 'schema_migrations'
    `).get()).toEqual({ count: 0 })
  })

  it('rejects a deceptive v1 marker when constraints and index columns are malformed', () => {
    const database = openDatabase(':memory:')
    openDatabases.push(database)
    database.exec(`
      CREATE TABLE schema_migrations (
        version INTEGER PRIMARY KEY,
        applied_at TEXT NOT NULL
      );
      CREATE TABLE users (
        id TEXT PRIMARY KEY NOT NULL,
        username_display TEXT NOT NULL,
        username_key TEXT NOT NULL,
        password_salt TEXT NOT NULL,
        password_hash TEXT NOT NULL,
        role TEXT NOT NULL,
        status TEXT NOT NULL,
        application_reason TEXT NOT NULL,
        rejection_reason TEXT,
        created_at TEXT NOT NULL,
        application_submitted_at TEXT NOT NULL,
        status_updated_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );
      CREATE TABLE sessions (
        id TEXT PRIMARY KEY NOT NULL,
        user_id TEXT NOT NULL,
        token_hash TEXT NOT NULL,
        created_at TEXT NOT NULL,
        expires_at TEXT NOT NULL,
        revoked_at TEXT
      );
      CREATE TABLE progress_snapshots (
        user_id TEXT PRIMARY KEY NOT NULL,
        schema_version INTEGER NOT NULL,
        revision INTEGER NOT NULL,
        payload_json TEXT NOT NULL,
        import_choice TEXT,
        import_decided_at TEXT,
        updated_at TEXT NOT NULL
      );
      CREATE TABLE review_audit (
        id TEXT PRIMARY KEY NOT NULL,
        actor_user_id TEXT NOT NULL,
        target_user_id TEXT NOT NULL,
        action TEXT NOT NULL,
        reason TEXT,
        created_at TEXT NOT NULL
      );
      CREATE INDEX sessions_user_id_idx ON sessions(token_hash);
      CREATE INDEX review_audit_target_idx ON review_audit(created_at);
      INSERT INTO schema_migrations(version, applied_at)
      VALUES (1, '2026-09-28T08:00:00.000Z');
    `)

    expect(() => migrateDatabase(database)).toThrow('incomplete_schema')
    expect(database.prepare('SELECT COUNT(*) AS count FROM schema_migrations').get()).toEqual({ count: 1 })
    expect(database.prepare('PRAGMA index_info(sessions_user_id_idx)').all().map((row) => row.name)).toEqual(['token_hash'])
  })
})
