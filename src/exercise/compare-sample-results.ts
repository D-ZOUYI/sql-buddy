import type { SampleQueryRows } from './sample-query'

type Row = SampleQueryRows['rows'][number]

const sameValues = (left: Row, right: Row) => left.length === right.length && left.every((value, index) => value === right[index])

export const compareSampleResults = (actual: SampleQueryRows, expected: SampleQueryRows, ordered: boolean): 'matched' | 'different' | 'incomplete' => {
  if (!sameValues(actual.columns, expected.columns) || actual.truncated !== expected.truncated || actual.rows.length !== expected.rows.length) {
    return 'different'
  }

  if (ordered && !actual.rows.every((row, index) => sameValues(row, expected.rows[index]))) return 'different'
  if (actual.truncated) return 'incomplete'
  if (ordered) return 'matched'

  const unmatched = [...expected.rows]
  for (const row of actual.rows) {
    const index = unmatched.findIndex((candidate) => sameValues(row, candidate))
    if (index === -1) return 'different'
    unmatched.splice(index, 1)
  }
  return 'matched'
}
