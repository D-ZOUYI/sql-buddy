import { describe, expect, it } from 'vitest'
import { normalizeUsername } from './username'

describe('normalizeUsername', () => {
  it('accepts the baseline usernames and returns normalized display/key values', () => {
    expect(normalizeUsername('张三')).toEqual({ display: '张三', key: '张三' })
    expect(normalizeUsername('SQL搭子2026')).toEqual({ display: 'SQL搭子2026', key: 'sql搭子2026' })
    expect(normalizeUsername('abc123')).toEqual({ display: 'abc123', key: 'abc123' })
  })

  it('accepts the two- and twenty-code-point boundaries', () => {
    expect(normalizeUsername('ab').display).toBe('ab')
    expect(normalizeUsername('a'.repeat(20)).display).toHaveLength(20)
  })

  it('normalizes compatibility characters before validating and keying', () => {
    expect(normalizeUsername('ＡＢＣ１２３')).toEqual({ display: 'ABC123', key: 'abc123' })
  })

  it('lowercases ASCII letters in the key without changing Han characters', () => {
    expect(normalizeUsername('SQL搭子').key).toBe('sql搭子')
  })

  it.each([
    'A',
    'a'.repeat(21),
    '有 空格',
    'name_',
    '🙂用户',
    '用户！',
    '\u0301',
    'пример',
  ])('rejects invalid username %j with the exact error', (input) => {
    expect(() => normalizeUsername(input)).toThrowError(new Error('invalid_username'))
  })
})
