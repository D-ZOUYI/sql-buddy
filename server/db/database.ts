import { mkdirSync } from 'node:fs'
import { dirname } from 'node:path'
import { DatabaseSync } from 'node:sqlite'

export type SqlBuddyDatabase = DatabaseSync

export const openDatabase = (path: string): SqlBuddyDatabase => {
  if (path !== ':memory:') mkdirSync(dirname(path), { recursive: true })

  const database = new DatabaseSync(path)
  try {
    database.exec('PRAGMA foreign_keys = ON; PRAGMA busy_timeout = 5000;')
    if (path !== ':memory:') database.exec('PRAGMA journal_mode = WAL;')
    return database
  } catch (error) {
    if (database.isOpen) database.close()
    throw error
  }
}
