import { promisify } from 'node:util'
import { randomBytes, scrypt, timingSafeEqual } from 'node:crypto'

export interface StoredPassword {
  readonly salt: string
  readonly hash: string
}

const scryptAsync = promisify(scrypt) as (
  password: string,
  salt: Buffer,
  keylen: number,
) => Promise<Buffer>

export const validatePassword = (password: string): string => {
  if (typeof password !== 'string' || Array.from(password).length < 8) {
    throw new Error('invalid_password')
  }
  return password
}

const decodeBase64Url = (value: unknown, encodedLength: number, byteLength: number): Buffer | null => {
  if (typeof value !== 'string' || value.length !== encodedLength || !/^[A-Za-z0-9_-]+$/.test(value)) return null

  try {
    const decoded = Buffer.from(value, 'base64url')
    return decoded.length === byteLength && decoded.toString('base64url') === value ? decoded : null
  } catch {
    return null
  }
}

export const hashPassword = async (password: string): Promise<StoredPassword> => {
  const validatedPassword = validatePassword(password)
  const salt = randomBytes(16)
  const hash = await scryptAsync(validatedPassword, salt, 64)

  return {
    salt: salt.toString('base64url'),
    hash: Buffer.from(hash).toString('base64url'),
  }
}

export const verifyPassword = async (password: string, stored: StoredPassword): Promise<boolean> => {
  if (typeof password !== 'string') return false

  const salt = decodeBase64Url(stored?.salt, 22, 16)
  if (salt === null) return false

  const expectedHash = decodeBase64Url(stored?.hash, 86, 64)
  if (expectedHash === null) return false

  try {
    const actualHash = await scryptAsync(password, salt, 64)
    const actualBuffer = Buffer.from(actualHash)
    if (actualBuffer.length !== expectedHash.length) return false
    return timingSafeEqual(actualBuffer, expectedHash)
  } catch {
    return false
  }
}
