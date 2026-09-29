export type RequestLimitBucket = 'login' | 'register'

export interface RequestLimiter {
  consume(bucket: RequestLimitBucket, clientIp: string, usernameKey: string): boolean
  readonly size?: number
}

export type LimiterClock = () => number

const MAX_ENTRIES = 10_000

interface Entry {
  bucket: RequestLimitBucket
  clientIp: string
  usernameKey: string
  count: number
  expiresAt: number
  active: boolean
}

const pushExpiry = (heap: Entry[], entry: Entry): void => {
  heap.push(entry)
  let index = heap.length - 1
  while (index > 0) {
    const parent = Math.floor((index - 1) / 2)
    if (heap[parent].expiresAt <= heap[index].expiresAt) break
    ;[heap[parent], heap[index]] = [heap[index], heap[parent]]
    index = parent
  }
}

const popExpiry = (heap: Entry[]): Entry | undefined => {
  const first = heap[0]
  const last = heap.pop()
  if (last !== undefined && heap.length > 0) {
    heap[0] = last
    let index = 0
    while (true) {
      const left = index * 2 + 1
      const right = left + 1
      let smallest = index
      if (left < heap.length && heap[left].expiresAt < heap[smallest].expiresAt) smallest = left
      if (right < heap.length && heap[right].expiresAt < heap[smallest].expiresAt) smallest = right
      if (smallest === index) break
      ;[heap[index], heap[smallest]] = [heap[smallest], heap[index]]
      index = smallest
    }
  }
  return first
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
  const insertionOrder = new Map<Entry, undefined>()
  const expirationHeap: Entry[] = []
  let entryCount = 0

  const removeEntry = (entry: Entry): void => {
    if (!entry.active) return
    entry.active = false
    const byIp = entries.get(entry.bucket)
    const byUsername = byIp?.get(entry.clientIp)
    if (byUsername?.get(entry.usernameKey) === entry) {
      byUsername.delete(entry.usernameKey)
      if (byUsername.size === 0) byIp?.delete(entry.clientIp)
      if (byIp?.size === 0) entries.delete(entry.bucket)
    }
    insertionOrder.delete(entry)
    entryCount -= 1
  }

  const removeExpired = (current: number): void => {
    while (expirationHeap[0]?.expiresAt <= current) {
      const entry = popExpiry(expirationHeap)
      if (entry !== undefined) removeEntry(entry)
    }
  }

  const compactExpirationHeap = (): void => {
    if (expirationHeap.length < MAX_ENTRIES * 2) return
    const activeEntries = expirationHeap.filter((entry) => entry.active)
    expirationHeap.length = 0
    for (const entry of activeEntries) pushExpiry(expirationHeap, entry)
  }

  const evictOldest = (): void => {
    const first = insertionOrder.keys().next()
    if (!first.done) removeEntry(first.value)
  }

  const consume = (bucket: RequestLimitBucket, clientIp: string, usernameKey: string): boolean => {
    const current = now()
    if (!Number.isFinite(current)) throw new Error('invalid_clock_value')
    removeExpired(current)
    compactExpirationHeap()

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
    const entry: Entry = {
      bucket,
      clientIp,
      usernameKey: canonicalUsernameKey,
      count: 1,
      expiresAt: current + windowMs,
      active: true,
    }
    byUsername.set(canonicalUsernameKey, entry)
    insertionOrder.set(entry, undefined)
    pushExpiry(expirationHeap, entry)
    return true
  }

  return {
    consume,
    get size() {
      return entryCount
    },
  }
}
