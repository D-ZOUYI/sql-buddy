import { EventEmitter } from 'node:events'
import { describe, expect, it } from 'vitest'
import { createAuditRepository } from '../db/audit'
import { openDatabase } from '../db/database'
import { migrateDatabase } from '../db/migrations'
import { createUserRepository } from '../db/users'
import { insertBootstrapAdmin, readSecret } from './create-admin'

const bootstrapInput = {
  id: 'admin-1',
  usernameDisplay: 'AdminOne',
  usernameKey: 'adminone',
  passwordSalt: 'salt',
  passwordHash: 'hash',
  applicationReason: 'Local administrator bootstrap',
  now: '2026-09-28T08:00:00.000Z',
}

describe('create-admin bootstrap helpers', () => {
  it('fails safely instead of echoing a secret when no interactive TTY is available', async () => {
    const input = process.stdin as NodeJS.ReadStream & { isTTY?: boolean }
    const descriptor = Object.getOwnPropertyDescriptor(input, 'isTTY')
    Object.defineProperty(input, 'isTTY', { configurable: true, value: false })
    try {
      await expect(readSecret('Password: ')).rejects.toMatchObject({ message: 'interactive_tty_required' })
    } finally {
      if (descriptor === undefined) delete (input as { isTTY?: boolean }).isTTY
      else Object.defineProperty(input, 'isTTY', descriptor)
    }
  })

  it('preserves a split UTF-8 character and masks it once', async () => {
    const rawModes: boolean[] = []
    const input = Object.assign(new EventEmitter(), {
      isTTY: true,
      isRaw: false,
      isPaused: () => false,
      resume: () => undefined,
      pause: () => undefined,
      setRawMode: (mode: boolean) => {
        rawModes.push(mode)
        return input
      },
    })
    const writes: string[] = []
    const output = {
      isTTY: true,
      write(value: string): boolean {
        writes.push(value)
        return true
      },
    }

    const reading = readSecret('Password: ', { input, output })
    input.emit('data', Buffer.from([0xf0, 0x9f]))
    input.emit('data', Buffer.from([0x98, 0x80, 0x0a]))

    await expect(reading).resolves.toBe('😀')
    expect(writes.join('')).toBe('Password: *\n')
    expect(writes.join('')).not.toContain('😀')
    expect(input.listenerCount('data')).toBe(0)
    expect(input.listenerCount('end')).toBe(0)
    expect(rawModes).toEqual([true, false])
  })

  it('maps a username unique race to username_taken and rolls back all writes', () => {
    const database = openDatabase(':memory:')
    try {
      migrateDatabase(database)
      const users = createUserRepository(database)
      const audit = createAuditRepository(database)
      const racingUsers = {
        ...users,
        insert(candidate: Parameters<typeof users.insert>[0]): void {
          users.insert({
            ...candidate,
            id: 'racing-user',
            usernameDisplay: 'RacingUser',
            role: 'learner',
            status: 'pending',
          })
          users.insert(candidate)
        },
      }

      expect(() => insertBootstrapAdmin({ database, users: racingUsers, audit }, bootstrapInput)).toThrow('username_taken')
      expect(database.prepare('SELECT COUNT(*) AS count FROM users').get()).toEqual({ count: 0 })
      expect(database.prepare('SELECT COUNT(*) AS count FROM review_audit').get()).toEqual({ count: 0 })
    } finally {
      database.close()
    }
  })

  it('rechecks an existing normalized username inside the transaction', () => {
    const database = openDatabase(':memory:')
    try {
      migrateDatabase(database)
      const users = createUserRepository(database)
      const audit = createAuditRepository(database)
      users.insert({ ...bootstrapInput, role: 'learner', status: 'pending' })

      expect(() => insertBootstrapAdmin({ database, users, audit }, bootstrapInput)).toThrow('username_taken')
      expect(database.prepare('SELECT COUNT(*) AS count FROM users').get()).toEqual({ count: 1 })
      expect(database.prepare('SELECT COUNT(*) AS count FROM review_audit').get()).toEqual({ count: 0 })
    } finally {
      database.close()
    }
  })
})
