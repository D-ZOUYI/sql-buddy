import { act, render, screen } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import { TokenWall } from './TokenWall'

type ObserverCallback = (entries: { isIntersecting: boolean }[]) => void

type ObserverRecord = {
  callback: ObserverCallback
  observe: ReturnType<typeof vi.fn>
  disconnect: ReturnType<typeof vi.fn>
}

const installMatchMedia = (matches: boolean) => {
  const listeners: (() => void)[] = []
  const media = {
    matches,
    media: '(prefers-reduced-motion: reduce)',
    addEventListener: vi.fn((event: string, listener: () => void) => {
      if (event === 'change') listeners.push(listener)
    }),
    removeEventListener: vi.fn(),
  }
  vi.stubGlobal('matchMedia', vi.fn(() => media))
  const setMatches = (next: boolean) => {
    media.matches = next
    listeners.forEach(listener => listener())
  }
  return { media, setMatches }
}

const installObservers = () => {
  const records: ObserverRecord[] = []
  class ObserverStub {
    observe = vi.fn()
    unobserve = vi.fn()
    disconnect = vi.fn()
    takeRecords = vi.fn(() => [])

    constructor(callback: ObserverCallback) {
      records.push({ callback, observe: this.observe, disconnect: this.disconnect })
    }
  }
  vi.stubGlobal('IntersectionObserver', ObserverStub)
  vi.stubGlobal('ResizeObserver', ObserverStub)
  return records
}

afterEach(() => {
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

it('renders a decorative token wall resting on the correct query when motion is unavailable', () => {
  render(<TokenWall />)
  const wall = screen.getByTestId('token-wall')
  expect(wall).toHaveAttribute('aria-hidden', 'true')
  expect(wall).toHaveAttribute('data-phase', 'static')
  expect(wall.querySelectorAll('.wall-token').length).toBeGreaterThan(28)
  expect(wall.textContent).toContain('SELECT')
  expect(wall.textContent).toContain('FROM')
  expect(wall.querySelector('.token-wall__answer')?.textContent).toContain('students')
  expect(wall.querySelector('.token-wall__check svg')).not.toBeNull()
  expect(wall.querySelector('.token-wall__cursor')).not.toBeNull()
})

it('switches to three columns on mobile widths', () => {
  const original = window.innerWidth
  Object.defineProperty(window, 'innerWidth', { configurable: true, value: 390 })
  try {
    render(<TokenWall />)
    expect(screen.getByTestId('token-wall').querySelectorAll('.token-wall__column')).toHaveLength(3)
  } finally {
    Object.defineProperty(window, 'innerWidth', { configurable: true, value: original })
  }
})

it('keeps the wall non-interactive and repeats the tokens across four copies', () => {
  render(<TokenWall />)
  const wall = screen.getByTestId('token-wall')
  expect(wall.querySelectorAll('a[href], button, input, select, textarea, [tabindex]')).toHaveLength(0)
  expect(wall.querySelectorAll('.wall-token[data-token-copy="primary"]')).toHaveLength(28)
  expect(wall.querySelectorAll('.wall-token[data-token-copy="secondary"]').length).toBeGreaterThan(0)
  expect(wall.querySelectorAll('.wall-token[data-token]')).toHaveLength(28 * 4)
})

it('updates the column count when the window resizes', () => {
  const original = window.innerWidth
  Object.defineProperty(window, 'innerWidth', { configurable: true, value: 1024 })
  try {
    render(<TokenWall />)
    const wall = screen.getByTestId('token-wall')
    expect(wall.querySelectorAll('.token-wall__column')).toHaveLength(6)
    Object.defineProperty(window, 'innerWidth', { configurable: true, value: 600 })
    act(() => {
      window.dispatchEvent(new Event('resize'))
    })
    expect(wall.querySelectorAll('.token-wall__column')).toHaveLength(3)
  } finally {
    Object.defineProperty(window, 'innerWidth', { configurable: true, value: original })
  }
})

it('stays static when reduced motion is preferred', () => {
  installMatchMedia(true)
  render(<TokenWall />)
  const wall = screen.getByTestId('token-wall')
  expect(wall).toHaveAttribute('data-phase', 'static')
  expect(wall).toHaveAttribute('data-paused', 'true')
})

it('animates when motion is allowed and waits for visibility before playing', () => {
  installMatchMedia(false)
  const observers = installObservers()
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null)

  const { unmount } = render(<TokenWall />)
  const wall = screen.getByTestId('token-wall')
  expect(wall).toHaveAttribute('data-phase', 'scroll')
  expect(wall).toHaveAttribute('data-paused', 'true')
  expect(observers).toHaveLength(1)

  act(() => {
    observers[0]!.callback([{ isIntersecting: true }])
  })
  expect(wall).toHaveAttribute('data-paused', 'false')
  expect(['scroll', 'clicking']).toContain(wall.getAttribute('data-phase'))

  expect(() => unmount()).not.toThrow()
})

it('follows reduced-motion changes without leaving a stale static phase', () => {
  const { setMatches } = installMatchMedia(true)
  const observers = installObservers()
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null)

  const { unmount } = render(<TokenWall />)
  const wall = screen.getByTestId('token-wall')
  expect(wall).toHaveAttribute('data-phase', 'static')

  act(() => {
    setMatches(false)
  })
  expect(wall).toHaveAttribute('data-phase', 'scroll')
  expect(wall).toHaveAttribute('data-paused', 'true')

  act(() => {
    observers[0]!.callback([{ isIntersecting: true }])
  })
  expect(wall).toHaveAttribute('data-paused', 'false')

  act(() => {
    setMatches(true)
  })
  expect(wall).toHaveAttribute('data-phase', 'static')
  expect(wall).toHaveAttribute('data-paused', 'true')

  expect(() => unmount()).not.toThrow()
})

it('pauses and resumes with intersection and page visibility changes', () => {
  installMatchMedia(false)
  const observers = installObservers()
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null)
  Object.defineProperty(document, 'hidden', { configurable: true, value: false })
  try {
    render(<TokenWall />)
    const wall = screen.getByTestId('token-wall')
    const observer = observers[0]!

    expect(wall).toHaveAttribute('data-paused', 'true')

    act(() => {
      observer.callback([{ isIntersecting: false }])
    })
    expect(wall).toHaveAttribute('data-paused', 'true')

    act(() => {
      observer.callback([{ isIntersecting: true }])
    })
    expect(wall).toHaveAttribute('data-paused', 'false')

    act(() => {
      observer.callback([{ isIntersecting: false }])
    })
    expect(wall).toHaveAttribute('data-paused', 'true')

    act(() => {
      observer.callback([{ isIntersecting: true }])
    })
    expect(wall).toHaveAttribute('data-paused', 'false')

    Object.defineProperty(document, 'hidden', { configurable: true, value: true })
    act(() => {
      document.dispatchEvent(new Event('visibilitychange'))
    })
    expect(wall).toHaveAttribute('data-paused', 'true')

    Object.defineProperty(document, 'hidden', { configurable: true, value: false })
    act(() => {
      document.dispatchEvent(new Event('visibilitychange'))
    })
    expect(wall).toHaveAttribute('data-paused', 'false')
  } finally {
    Reflect.deleteProperty(document, 'hidden')
  }
})

it('disconnects observers and removes listeners on unmount', () => {
  const { media } = installMatchMedia(false)
  const observers = installObservers()
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null)
  const addListener = vi.spyOn(document, 'addEventListener')
  const removeListener = vi.spyOn(document, 'removeEventListener')

  const { unmount } = render(<TokenWall />)
  const visibilityAdd = addListener.mock.calls.find(([type]) => type === 'visibilitychange')
  expect(visibilityAdd).toBeDefined()

  unmount()

  expect(observers[0]!.disconnect).toHaveBeenCalledTimes(1)
  expect(media.removeEventListener).toHaveBeenCalledWith('change', expect.any(Function))
  expect(removeListener).toHaveBeenCalledWith('visibilitychange', visibilityAdd![1])
})
