import type { ApiTransport } from './client'

/** Capture the owner, not a mutable current-user ref: queued work keeps its identity. */
export const createAccountTransport = (transport: ApiTransport, userId: string): ApiTransport => ({
  request<T>(path: string, init: RequestInit = {}) {
    const headers = new Headers(init.headers)
    headers.set('x-sql-buddy-user', userId)
    return transport.request<T>(path, { ...init, headers })
  },
  onAuthInvalidated: (listener) => transport.onAuthInvalidated(listener),
})
