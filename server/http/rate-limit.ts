export type RequestLimitBucket = 'login' | 'register'

export interface RequestLimiter {
  consume(bucket: RequestLimitBucket, clientIp: string, usernameKey: string): boolean
  readonly size?: number
}

export type LimiterClock = () => number

const MAX_ENTRIES = 10_000

interface Entry {
  count: number
  expiresAt: number
}

const validatePositiveInteger = (value: number, name: string): void => {
  if (!Number.isSafeInteger(value) || value <= 0) throw new Error(`invalid_${name}`)
}

export const createRequestLimiter = (
  limit: number,
  windowMs: number,
  now: LimiterClock = Date.now,
): RequestLimiter => {
  validatePositiveInteger(limit, 'limit')
  validatePositiveInteger(windowMs, 'window')
  if (typeof now !== 'function') throw new Error('invalid_clock')

  const entries = new Map<RequestLimitBucket, Map<string, Map<string, Entry>>>()
  let entryCount = 0

  const removeExpired = (current: number): void => {
    for (const [bucket, byIp] of entries) {
      for (const [ip, byUsername] of byIp) {
        for (const [username, entry] of byUsername) {
          if (current >= entry.expiresAt) {
            byUsername.delete(username)
            entryCount -= 1
          }
        }
        if (byUsername.size === 0) byIp.delete(ip)
      }
      if (byIp.size === 0) entries.delete(bucket)
    }
  }

  const evictOldest = (): void => {
    for (const [bucket, byIp] of entries) {
      for (const [ip, byUsername] of byIp) {
        const first = byUsername.keys().next()
        if (!first.done) {
          byUsername.delete(first.value)
          entryCount -= 1
          if (byUsername.size === 0) byIp.delete(ip)
          if (byIp.size === 0) entries.delete(bucket)
          return
        }
      }
    }
  }

  const consume = (bucket: RequestLimitBucket, clientIp: string, usernameKey: string): boolean => {
    const current = now()
    if (!Number.isFinite(current)) throw new Error('invalid_clock_value')
    removeExpired(current)

    const canonicalUsernameKey = usernameKey.normalize('NFKC').replace(/[A-Z]/g, (letter) => letter.toLowerCase())
    let byIp = entries.get(bucket)
    if (byIp === undefined) {
      byIp = new Map()
      entries.set(bucket, byIp)
    }
    let byUsername = byIp.get(clientIp)
    if (byUsername === undefined) {
      byUsername = new Map()
      byIp.set(clientIp, byUsername)
    }
    const existing = byUsername.get(canonicalUsernameKey)
    if (existing !== undefined) {
      if (existing.count >= limit) return false
      existing.count += 1
      return true
    }

    while (entryCount >= MAX_ENTRIES) evictOldest()
    entryCount += 1
    byUsername.set(canonicalUsernameKey, { count: 1, expiresAt: current + windowMs })
    return true
  }

  return {
    consume,
    get size() {
      return entryCount
    },
  }
}
