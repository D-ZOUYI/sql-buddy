import { describe, expect, it, vi } from 'vitest'
import { formatRoute, parseHashRoute, subscribeToHashRoute } from './hash-route'

describe('hash route', () => {
  it('parses and formats only the supported exact paths', () => {
    expect(parseHashRoute('#/learn')).toEqual({ kind: 'learn' })
    expect(parseHashRoute('#/exercise/filtering/filter-1')).toEqual({ kind: 'exercise', chapterId: 'filtering', questionId: 'filter-1' })
    expect(formatRoute({ kind: 'challenge', chapterId: 'filtering' })).toBe('#/challenge/filtering')
    expect(parseHashRoute('#/practice/extra')).toBeNull()
    expect(parseHashRoute('#/exercise/filtering/')).toBeNull()
  })

  it('rejects malformed or encoded path values without throwing', () => {
    expect(parseHashRoute('#/exercise/%E0%A4%A/filter-1')).toBeNull()
    expect(parseHashRoute('#/exercise/filtering%2Fbad/filter-1')).toBeNull()
    expect(parseHashRoute('#/challenge/%20')).toBeNull()
    expect(parseHashRoute('#/unknown')).toBeNull()
  })

  it('subscribes to hash changes and removes its listener', () => {
    const listener = vi.fn()
    const unsubscribe = subscribeToHashRoute(listener)
    window.location.hash = '#/stats'
    window.dispatchEvent(new HashChangeEvent('hashchange'))
    expect(listener).toHaveBeenLastCalledWith({ kind: 'stats' })
    unsubscribe()
    window.location.hash = '#/practice'
    window.dispatchEvent(new HashChangeEvent('hashchange'))
    expect(listener).toHaveBeenCalledTimes(1)
  })
})
