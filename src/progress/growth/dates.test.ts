import { describe, expect, it } from 'vitest'
import { addDays, beijingDate, dayDifference, isDate, millisecondsToMidnight } from './dates'

describe('Beijing calendar boundary', () => {
  it.each([
    ['2026-09-03T15:59:59.999Z', '2026-09-03'],
    ['2026-09-03T16:00:00.000Z', '2026-09-04'],
    ['2026-12-31T16:00:00.000Z', '2027-01-01'],
  ])('formats %s without the device time zone', (instant, expected) => {
    expect(beijingDate(new Date(instant))).toBe(expected)
  })
  it.each(['2026-02-29', '2026-13-01', '2026-9-01', '', 'x'])('rejects %s', (date) => {
    expect(isDate(date)).toBe(false)
  })
  it('crosses leap days, month ends and year ends', () => {
    expect(addDays('2028-02-28', 1)).toBe('2028-02-29')
    expect(addDays('2028-02-29', 1)).toBe('2028-03-01')
    expect(addDays('2026-01-01', -1)).toBe('2025-12-31')
    expect(dayDifference('2028-03-01', '2028-02-28')).toBe(2)
    expect(dayDifference('2028-02-28', '2028-03-01')).toBe(-2)
  })
  it('returns the next Beijing midnight, not machine-local midnight', () => {
    expect(millisecondsToMidnight(new Date('2026-09-03T15:59:59.999Z'))).toBe(1)
    expect(millisecondsToMidnight(new Date('2026-09-03T16:00:00.000Z'))).toBe(86_400_000)
    expect(() => beijingDate(new Date('invalid'))).toThrow('invalid-date')
  })
})
