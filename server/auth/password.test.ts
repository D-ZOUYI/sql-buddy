import { describe, expect, it, vi } from 'vitest'
import { hashPassword, validatePassword, verifyPassword } from './password'

describe('validatePassword', () => {
  it('accepts eight-code-point multilingual passwords unchanged', () => {
    const password = '纯中文密码也可以'
    expect(Array.from(password)).toHaveLength(8)
    expect(validatePassword(password)).toBe(password)
    expect(validatePassword('12345678')).toBe('12345678')
  })

  it('rejects passwords shorter than eight code points', () => {
    const password = '密码密码密码吗'
    expect(Array.from(password)).toHaveLength(7)
    expect(() => validatePassword(password)).toThrowError(new Error('invalid_password'))
    expect(() => validatePassword('1234567')).toThrowError(new Error('invalid_password'))
  })
})

describe('hashPassword and verifyPassword', () => {
  it('returns distinct salted base64url hashes for separate calls', async () => {
    const first = await hashPassword('12345678')
    const second = await hashPassword('12345678')

    expect(first.salt).not.toBe(second.salt)
    expect(first.hash).not.toBe(second.hash)
    expect(Buffer.from(first.salt, 'base64url')).toHaveLength(16)
    expect(Buffer.from(first.hash, 'base64url')).toHaveLength(64)
  })

  it('verifies the correct password and rejects an incorrect password', async () => {
    const stored = await hashPassword('纯中文密码也可以')

    await expect(verifyPassword('纯中文密码也可以', stored)).resolves.toBe(true)
    await expect(verifyPassword('另一组错误密码', stored)).resolves.toBe(false)
  })

  it('does not apply registration length validation to login attempts', async () => {
    const stored = await hashPassword('12345678')

    await expect(verifyPassword('short', stored)).resolves.toBe(false)
  })

  it('returns false for a malformed stored hash instead of throwing', async () => {
    const stored = await hashPassword('12345678')
    const malformed = { ...stored, hash: Buffer.alloc(63).toString('base64url') }

    await expect(verifyPassword('12345678', malformed)).resolves.toBe(false)
  })

  it('rejects an oversized salt before decoding either stored field', async () => {
    const stored = await hashPassword('12345678')
    const fromSpy = vi.spyOn(Buffer, 'from')
    let decodeCalls = 0

    try {
      await expect(verifyPassword('12345678', {
        ...stored,
        salt: `${stored.salt}A`,
      })).resolves.toBe(false)
    } finally {
      decodeCalls = fromSpy.mock.calls.length
      fromSpy.mockRestore()
    }

    expect(decodeCalls).toBe(0)
  })

  it('rejects an oversized hash before decoding that field', async () => {
    const stored = await hashPassword('12345678')
    const fromSpy = vi.spyOn(Buffer, 'from')
    let decodeCalls = 0

    try {
      await expect(verifyPassword('12345678', {
        ...stored,
        hash: `${stored.hash}A`,
      })).resolves.toBe(false)
    } finally {
      decodeCalls = fromSpy.mock.calls.length
      fromSpy.mockRestore()
    }

    expect(decodeCalls).toBe(1)
  })

  it.each([
    { field: 'salt', value: '!'.repeat(22) },
    { field: 'hash', value: '!'.repeat(86) },
  ])('rejects invalid base64url alphabet in the stored $field', async ({ field, value }) => {
    const stored = await hashPassword('12345678')
    const malformed = { ...stored, [field]: value }

    await expect(verifyPassword('12345678', malformed)).resolves.toBe(false)
  })

  it('rejects a wrong-length stored salt and hash', async () => {
    const stored = await hashPassword('12345678')

    await expect(verifyPassword('12345678', {
      ...stored,
      salt: Buffer.alloc(15).toString('base64url'),
    })).resolves.toBe(false)

    await expect(verifyPassword('12345678', {
      ...stored,
      hash: Buffer.alloc(63).toString('base64url'),
    })).resolves.toBe(false)
  })
})
