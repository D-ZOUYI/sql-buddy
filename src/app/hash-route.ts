export type ExerciseSource = 'practice' | 'mistakes'

export type AppRoute =
  | { readonly kind: 'auth' }
  | { readonly kind: 'admin' }
  | { readonly kind: 'learn' }
  | { readonly kind: 'practice' }
  | { readonly kind: 'mistakes' }
  | { readonly kind: 'stats' }
  | { readonly kind: 'exercise'; readonly chapterId: string; readonly questionId: string; readonly source?: ExerciseSource }
  | { readonly kind: 'challenge'; readonly chapterId: string }

const simpleRoutes = new Set(['auth', 'admin', 'learn', 'practice', 'mistakes', 'stats'])

const decodeSegment = (segment: string): string | null => {
  if (!segment) return null
  try {
    const decoded = decodeURIComponent(segment)
    return decoded.trim() && !decoded.includes('/') ? decoded : null
  } catch {
    return null
  }
}

export const parseHashRoute = (hash: string): AppRoute | null => {
  if (!hash.startsWith('#/')) return null
  const parts = hash.slice(2).split('/')
  if (parts.length === 1 && simpleRoutes.has(parts[0])) return { kind: parts[0] as 'auth' | 'admin' | 'learn' | 'practice' | 'mistakes' | 'stats' }
  const entry = parts[0]
  if ((entry === 'exercise' || entry === 'practice' || entry === 'mistakes') && parts.length === 3) {
    const chapterId = decodeSegment(parts[1])
    const questionId = decodeSegment(parts[2])
    return chapterId && questionId
      ? { kind: 'exercise', chapterId, questionId, ...(entry === 'exercise' ? {} : { source: entry }) }
      : null
  }
  if (parts[0] === 'challenge' && parts.length === 2) {
    const chapterId = decodeSegment(parts[1])
    return chapterId ? { kind: 'challenge', chapterId } : null
  }
  return null
}

export const formatRoute = (route: AppRoute): string => {
  switch (route.kind) {
    case 'exercise': return `#/${route.source ?? 'exercise'}/${encodeURIComponent(route.chapterId)}/${encodeURIComponent(route.questionId)}`
    case 'challenge': return `#/challenge/${encodeURIComponent(route.chapterId)}`
    default: return `#/${route.kind}`
  }
}

export const readHashRoute = (): AppRoute | null => typeof window === 'undefined' ? null : parseHashRoute(window.location.hash)

export const navigateToRoute = (route: AppRoute, replace = false): void => {
  if (typeof window === 'undefined') return
  const hash = formatRoute(route)
  if (replace) {
    if (window.location.hash === hash) return
    const oldURL = window.location.href
    window.history.replaceState(null, '', hash)
    window.dispatchEvent(new HashChangeEvent('hashchange', { oldURL, newURL: window.location.href }))
  } else window.location.hash = hash
}

export const subscribeToHashRoute = (listener: (route: AppRoute | null) => void): (() => void) => {
  let lastHash = window.location.hash
  const handler = () => {
    const hash = window.location.hash
    if (hash === lastHash) return
    lastHash = hash
    listener(readHashRoute())
  }
  window.addEventListener('hashchange', handler)
  return () => window.removeEventListener('hashchange', handler)
}
