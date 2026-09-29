import { randomUUID } from 'node:crypto'
import { createInterface } from 'node:readline/promises'
import { stdin, stdout } from 'node:process'
import { resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { readServerConfig } from '../config.js'
import { hashPassword, validatePassword } from '../auth/password.js'
import { normalizeUsername } from '../auth/username.js'
import { openDatabase } from '../db/database.js'
import { migrateDatabase } from '../db/migrations.js'
import { createUserRepository } from '../db/users.js'
import { createAuditRepository } from '../db/audit.js'

type InteractiveInput = NodeJS.ReadStream & {
  readonly isRaw?: boolean
  setRawMode?(mode: boolean): InteractiveInput
}

const interactiveInput = (): InteractiveInput => stdin as InteractiveInput

/** Read a password without ever writing its characters to the terminal. */
export const readSecret = async (prompt: string): Promise<string> => {
  const input = interactiveInput()
  if (input.isTTY !== true || typeof input.setRawMode !== 'function' || stdout.isTTY !== true) {
    throw new Error('interactive_tty_required')
  }

  stdout.write(prompt)
  const wasRaw = input.isRaw === true
  const wasPaused = input.isPaused()
  let rawModeChanged = false
  let text = ''

  let onData: (chunk: Buffer | string) => void
  const result = new Promise<string>((resolveResult, rejectResult) => {
    onData = (chunk: Buffer | string): void => {
      const value = typeof chunk === 'string' ? chunk : chunk.toString('utf8')
      for (const character of value) {
        if (character === '\u0003') {
          stdout.write('\n')
          rejectResult(new Error('interrupted'))
          return
        }
        if (character === '\r' || character === '\n') {
          stdout.write('\n')
          resolveResult(text)
          return
        }
        if (character === '\u007f' || character === '\b') {
          const codePoints = Array.from(text)
          if (codePoints.length > 0) {
            codePoints.pop()
            text = codePoints.join('')
            stdout.write('\b \b')
          }
          continue
        }
        if (character >= ' ') {
          text += character
          stdout.write('*')
        }
      }
    }

    input.on('data', onData)
    try {
      input.setRawMode?.(true)
      rawModeChanged = true
      input.resume()
    } catch (error) {
      input.off('data', onData)
      rejectResult(error)
    }
  })

  result.finally(() => {
    input.off('data', onData)
    if (rawModeChanged) input.setRawMode?.(wasRaw)
    if (wasPaused) input.pause()
  }).catch(() => undefined)

  return result
}

const askUsername = async (): Promise<string> => {
  const readline = createInterface({ input: stdin, output: stdout })
  try {
    return await readline.question('Username: ')
  } finally {
    readline.close()
  }
}

const withTransaction = <T>(database: ReturnType<typeof openDatabase>, operation: () => T): T => {
  database.exec('BEGIN IMMEDIATE')
  try {
    const value = operation()
    database.exec('COMMIT')
    return value
  } catch (error) {
    if (database.isTransaction) database.exec('ROLLBACK')
    throw error
  }
}

const normalizeBootstrapUsername = (value: string): ReturnType<typeof normalizeUsername> => {
  try {
    return normalizeUsername(value.trim())
  } catch {
    throw new Error('invalid_username')
  }
}

const validateBootstrapPassword = (value: string): string => {
  try {
    return validatePassword(value)
  } catch {
    throw new Error('invalid_password')
  }
}

export const createAdminAccount = async (): Promise<void> => {
  if (stdin.isTTY !== true || stdout.isTTY !== true) throw new Error('interactive_tty_required')
  const config = readServerConfig()
  const database = openDatabase(config.databasePath)
  try {
    migrateDatabase(database)
    const users = createUserRepository(database)
    const audit = createAuditRepository(database)
    const normalized = normalizeBootstrapUsername(await askUsername())
    if (users.findByUsernameKey(normalized.key) !== null) throw new Error('username_taken')

    const password = await readSecret('Password: ')
    const confirmation = await readSecret('Confirm password: ')
    if (password !== confirmation) throw new Error('password_mismatch')
    const validatedPassword = validateBootstrapPassword(password)
    const storedPassword = await hashPassword(validatedPassword)
    const now = new Date().toISOString()
    const userId = randomUUID()
    const applicationReason = 'Local administrator bootstrap'

    withTransaction(database, () => {
      users.insert({
        id: userId,
        usernameDisplay: normalized.display,
        usernameKey: normalized.key,
        passwordSalt: storedPassword.salt,
        passwordHash: storedPassword.hash,
        role: 'admin',
        status: 'approved',
        applicationReason,
        now,
      })
      audit.append({
        id: randomUUID(),
        actorUserId: userId,
        targetUserId: userId,
        action: 'applied',
        reason: applicationReason,
        createdAt: now,
      })
      audit.append({
        id: randomUUID(),
        actorUserId: userId,
        targetUserId: userId,
        action: 'approved',
        reason: null,
        createdAt: now,
      })
    })

    console.log(`Created administrator: ${normalized.display}`)
    console.log(`Database: ${config.databasePath}`)
  } finally {
    if (database.isOpen) database.close()
  }
}

const isMainModule = process.argv[1] !== undefined
  && resolve(fileURLToPath(import.meta.url)) === resolve(process.argv[1])

if (isMainModule) {
  void createAdminAccount().catch((error: unknown) => {
    const message = error instanceof Error ? error.message : 'internal_error'
    console.error(message)
    process.exitCode = 1
  })
}
