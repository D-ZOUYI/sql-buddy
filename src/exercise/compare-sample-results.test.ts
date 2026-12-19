import { describe, expect, it } from 'vitest'
import { compareSampleResults } from './compare-sample-results'
import type { SampleQueryRows } from './sample-query'

const result = (rows: SampleQueryRows['rows'], columns = ['order_id']): SampleQueryRows => ({ kind: 'rows', columns, rows, truncated: false })

describe('sample result comparison', () => {
  it('compares unordered results without losing duplicate counts or confusing NULL and text', () => {
    const expected = result([['A102'], [null], ['A102']])
    expect(compareSampleResults(result([['A102'], ['A102'], [null]]), expected, false)).toBe('matched')
    expect(compareSampleResults(result([['A102'], ['NULL'], [null]]), expected, false)).toBe('different')
  })

  it('compares column names even when row values match', () => {
    expect(compareSampleResults(result([[1]], ['value']), result([[1]], ['total']), false)).toBe('different')
  })

  it('checks order only when the question requires it', () => {
    const actual = result([['A102'], ['A104']])
    const expected = result([['A104'], ['A102']])
    expect(compareSampleResults(actual, expected, true)).toBe('different')
    expect(compareSampleResults(actual, expected, false)).toBe('matched')
  })

  it('does not report a match from only part of each result', () => {
    const actual = { ...result([['A102']]), truncated: true }
    const complete = result([['A102']])
    expect(compareSampleResults(actual, actual, false)).toBe('incomplete')
    expect(compareSampleResults(actual, complete, false)).toBe('different')
  })
})
