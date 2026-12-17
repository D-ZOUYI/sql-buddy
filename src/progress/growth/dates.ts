const DAY_MS = 86_400_000
const formatter = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'Asia/Shanghai', year: 'numeric', month: '2-digit', day: '2-digit',
})

export const isDate = (value: unknown): value is string => {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false
  const timestamp = Date.parse(`${value}T00:00:00.000Z`)
  return Number.isFinite(timestamp) && new Date(timestamp).toISOString().slice(0, 10) === value
}

const timestamp = (date: string): number => {
  if (!isDate(date)) throw new Error('invalid-date')
  return Date.parse(`${date}T00:00:00.000Z`)
}

export const addDays = (date: string, days: number): string => {
  if (!Number.isSafeInteger(days)) throw new Error('invalid-date-offset')
  const value = new Date(timestamp(date) + days * DAY_MS)
  if (!Number.isFinite(value.getTime())) throw new Error('invalid-date')
  const result = value.toISOString().slice(0, 10)
  if (!isDate(result)) throw new Error('invalid-date')
  return result
}

export const dayDifference = (left: string, right: string): number =>
  (timestamp(left) - timestamp(right)) / DAY_MS

export const beijingDate = (instant: Date): string => {
  if (!Number.isFinite(instant.getTime())) throw new Error('invalid-date')
  const parts = formatter.formatToParts(instant)
  const part = (type: Intl.DateTimeFormatPartTypes) => parts.find((entry) => entry.type === type)?.value ?? ''
  const result = `${part('year')}-${part('month')}-${part('day')}`
  if (!isDate(result)) throw new Error('invalid-date')
  return result
}

export const millisecondsToMidnight = (instant: Date): number => {
  const tomorrow = addDays(beijingDate(instant), 1)
  return Date.parse(`${tomorrow}T00:00:00.000+08:00`) - instant.getTime()
}
