import { describe, expect, it } from 'vitest'
import {
  buildColumns,
  clickPath,
  columnsForWidth,
  correctSqlTokens,
  timing,
  wallTokens,
} from './token-wall'

describe('token wall data', () => {
  it('exposes pill tokens from the SQL token bank', () => {
    expect(wallTokens.length).toBeGreaterThanOrEqual(24)
    expect(wallTokens.map(token => token.text)).toEqual(
      expect.arrayContaining(['SELECT', 'FROM', 'WHERE', 'GROUP BY', 'JOIN', 'OVER()']),
    )
    expect(new Set(wallTokens.map(token => token.id)).size).toBe(wallTokens.length)
  })

  it('splits tokens into columns and uses 3 columns on mobile', () => {
    expect(columnsForWidth(390)).toBe(3)
    expect(columnsForWidth(767)).toBe(3)
    expect(columnsForWidth(768)).toBe(6)
    expect(columnsForWidth(1280)).toBe(6)

    const columns = buildColumns(wallTokens, 6)
    expect(columns).toHaveLength(6)
    expect(columns.every(column => column.length > 0)).toBe(true)
    const flat = columns.flat()
    expect(flat).toHaveLength(wallTokens.length)
    expect(new Set(flat.map(token => token.id)).size).toBe(wallTokens.length)
  })

  it('clicks from top to bottom and ends with a correct SQL sentence', () => {
    for (let index = 1; index < clickPath.length; index += 1) {
      expect(clickPath[index]!.y).toBeGreaterThan(clickPath[index - 1]!.y)
    }
    expect(clickPath.length).toBeGreaterThanOrEqual(6)
    expect(clickPath.every(point => point.x >= 0 && point.x <= 1 && point.y >= 0 && point.y <= 1)).toBe(true)
    expect(correctSqlTokens.join(' ')).toBe('SELECT name FROM students WHERE score > 90')
    expect(Object.values(timing).every(value => value > 0)).toBe(true)
  })
})
