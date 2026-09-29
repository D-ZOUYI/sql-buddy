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
})
