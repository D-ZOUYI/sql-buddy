import { randomUUID } from 'node:crypto'
import { createInterface } from 'node:readline/promises'
import { stdin, stdout } from 'node:process'
import { resolve } from 'node:path'
import { StringDecoder } from 'node:string_decoder'
import { fileURLToPath } from 'node:url'
import { readServerConfig } from '../config.js'
import { hashPassword, validatePassword } from '../auth/password.js'
import { normalizeUsername } from '../auth/username.js'
import { openDatabase } from '../db/database.js'
import { migrateDatabase } from '../db/migrations.js'
import { createUserRepository } from '../db/users.js'
import { createAuditRepository } from '../db/audit.js'

export interface SecretInput {
  readonly isTTY?: boolean
  readonly isRaw?: boolean
  isPaused(): boolean
  setRawMode?(mode: boolean): unknown
  on(event: 'data' | 'end', listener: (chunk?: Buffer | string) => void): unknown
  off(event: 'data' | 'end', listener: (chunk?: Buffer | string) => void): unknown
  resume(): unknown
  pause(): unknown
}

export interface SecretOutput {
  readonly isTTY?: boolean
  write(value: string): unknown
}

export interface SecretIO {
  readonly input: SecretInput
  readonly output: SecretOutput
}

const defaultSecretIO = (): SecretIO => ({
  input: stdin as SecretInput,
  output: stdout,
})

/** Read a password without ever writing its characters to the terminal. */
export const readSecret = async (prompt: string, io: SecretIO = defaultSecretIO()): Promise<string> => {
  const { input, output } = io
  if (input.isTTY !== true || typeof input.setRawMode !== 'function' || output.isTTY !== true) {
    throw new Error('interactive_tty_required')
  }

  output.write(prompt)
  const wasRaw = input.isRaw === true
  const wasPaused = input.isPaused()
  let rawModeChanged = false
  let done = false
  let text = ''
  const decoder = new StringDecoder('utf8')

  let onData: (chunk?: Buffer | string) => void
  let onEnd: (chunk?: Buffer | string) => void
  const result = new Promise<string>((resolveResult, rejectResult) => {
    const finish = (): void => {
      if (done) return
      done = true
      output.write('\n')
      resolveResult(text)
    }

    const consume = (value: string): void => {
      for (const character of value) {
        if (done) return
        if (character === '\u0003') {
          done = true
          output.write('\n')
          rejectResult(new Error('interrupted'))
          return
        }
        if (character === '\r' || character === '\n') {
          consume(decoder.end())
          finish()
          return
        }
        if (character === '\u007f' || character === '\b') {
          const codePoints = Array.from(text)
          if (codePoints.length > 0) {
            codePoints.pop()
            text = codePoints.join('')
            output.write('\b \b')
          }
          continue
        }
        if (character >= ' ') {
          text += character
          output.write('*')
        }
      }
    }

    onData = (chunk?: Buffer | string): void => {
      if (done) return
      const value = typeof chunk === 'string'
        ? decoder.write(Buffer.from(chunk, 'utf8'))
        : decoder.write(chunk ?? Buffer.alloc(0))
      consume(value)
    }
    onEnd = (): void => {
      if (done) return
      consume(decoder.end())
      finish()
    }

    input.on('data', onData)
    input.on('end', onEnd)
    try {
      input.setRawMode?.(true)
      rawModeChanged = true
      input.resume()
    } catch (error) {
      input.off('data', onData)
      input.off('end', onEnd)
      rejectResult(error)
    }
  })

  result.finally(() => {
    input.off('data', onData)
    input.off('end', onEnd)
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

export interface BootstrapAdminRepositories {
  readonly database: ReturnType<typeof openDatabase>
  readonly users: ReturnType<typeof createUserRepository>
  readonly audit: ReturnType<typeof createAuditRepository>
}

export interface BootstrapAdminInput {
  readonly id: string
  readonly usernameDisplay: string
  readonly usernameKey: string
  readonly passwordSalt: string
  readonly passwordHash: string
  readonly applicationReason: string
  readonly now: string
}

const isUsernameUniqueViolation = (error: unknown): boolean => {
  const message = error instanceof Error ? error.message : String(error)
  return /unique constraint failed:\s*users\.username_key/i.test(message)
}

export const insertBootstrapAdmin = (
  dependencies: BootstrapAdminRepositories,
  input: BootstrapAdminInput,
): void => {
  withTransaction(dependencies.database, () => {
    if (dependencies.users.findByUsernameKey(input.usernameKey) !== null) {
      throw new Error('username_taken')
    }

    try {
      dependencies.users.insert({
        ...input,
        role: 'admin',
        status: 'approved',
      })
    } catch (error) {
      if (isUsernameUniqueViolation(error)) throw new Error('username_taken')
      throw error
    }

    dependencies.audit.append({
      id: randomUUID(),
      actorUserId: input.id,
      targetUserId: input.id,
      action: 'applied',
      reason: input.applicationReason,
      createdAt: input.now,
    })
    dependencies.audit.append({
      id: randomUUID(),
      actorUserId: input.id,
      targetUserId: input.id,
      action: 'approved',
      reason: null,
      createdAt: input.now,
    })
  })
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

    insertBootstrapAdmin({ database, users, audit }, {
      id: userId,
      usernameDisplay: normalized.display,
      usernameKey: normalized.key,
      passwordSalt: storedPassword.salt,
      passwordHash: storedPassword.hash,
      applicationReason,
      now,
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
