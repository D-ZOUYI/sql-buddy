import { waitFor } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { formatRoute, navigateToRoute, parseHashRoute, subscribeToHashRoute } from './hash-route'

describe('hash route', () => {
  it('parses and formats only the supported exact paths', () => {
    expect(parseHashRoute('#/learn')).toEqual({ kind: 'learn' })
    expect(parseHashRoute('#/auth')).toEqual({ kind: 'auth' })
    expect(parseHashRoute('#/admin')).toEqual({ kind: 'admin' })
    expect(formatRoute({ kind: 'auth' })).toBe('#/auth')
    expect(formatRoute({ kind: 'admin' })).toBe('#/admin')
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

  it('pushes and replaces hashes while delivering one event per browser navigation', async () => {
    window.history.replaceState(null, '', '/#/learn')
    const listener = vi.fn()
    const unsubscribe = subscribeToHashRoute(listener)
    const startLength = window.history.length

    navigateToRoute({ kind: 'stats' })
    await waitFor(() => expect(listener).toHaveBeenCalledTimes(1))
    expect(window.history.length).toBe(startLength + 1)
    expect(listener).toHaveBeenLastCalledWith({ kind: 'stats' })

    navigateToRoute({ kind: 'practice' }, true)
    expect(window.location.hash).toBe('#/practice')
    expect(window.history.length).toBe(startLength + 1)
    expect(listener).toHaveBeenCalledTimes(2)
    expect(listener).toHaveBeenLastCalledWith({ kind: 'practice' })

    navigateToRoute({ kind: 'practice' }, true)
    expect(listener).toHaveBeenCalledTimes(2)

    window.history.back()
    await waitFor(() => expect(window.location.hash).toBe('#/learn'))
    expect(listener).toHaveBeenCalledTimes(3)
    unsubscribe()
    window.history.forward()
    await waitFor(() => expect(window.location.hash).toBe('#/practice'))
    expect(listener).toHaveBeenCalledTimes(3)
  })
})
