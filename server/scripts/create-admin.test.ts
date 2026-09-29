import { describe, expect, it } from 'vitest'
import { readSecret } from './create-admin'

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
})
