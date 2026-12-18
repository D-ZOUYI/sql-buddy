import { render } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { TokenWallShader } from './TokenWallShader'

type ObserverCallback = (entries: unknown[]) => void

type ObserverRecord = {
  callback: ObserverCallback
  observe: ReturnType<typeof vi.fn>
  disconnect: ReturnType<typeof vi.fn>
}

const installMatchMedia = (matches: boolean) => {
  const media = {
    matches,
    media: '(prefers-reduced-motion: reduce)',
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
  }
  vi.stubGlobal('matchMedia', vi.fn(() => media))
  return media
}

const installObserver = (name: 'ResizeObserver' | 'IntersectionObserver') => {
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
  vi.stubGlobal(name, ObserverStub)
  return records
}

const installRaf = () => {
  let nextId = 0
  const requestAnimationFrame = vi.fn((_callback: FrameRequestCallback) => ++nextId)
  const cancelAnimationFrame = vi.fn()
  vi.stubGlobal('requestAnimationFrame', requestAnimationFrame)
  vi.stubGlobal('cancelAnimationFrame', cancelAnimationFrame)
  return { requestAnimationFrame, cancelAnimationFrame }
}

const createFakeGl = () => ({
  VERTEX_SHADER: 0x8b31,
  FRAGMENT_SHADER: 0x8b30,
  LINK_STATUS: 0x8b82,
  TRIANGLES: 4,
  createProgram: vi.fn(() => ({})),
  createShader: vi.fn(() => ({})),
  shaderSource: vi.fn(),
  compileShader: vi.fn(),
  attachShader: vi.fn(),
  deleteShader: vi.fn(),
  linkProgram: vi.fn(),
  getProgramParameter: vi.fn(() => true),
  getUniformLocation: vi.fn(() => ({})),
  useProgram: vi.fn(),
  uniform1f: vi.fn(),
  uniform2f: vi.fn(),
  viewport: vi.fn(),
  drawArrays: vi.fn(),
  deleteProgram: vi.fn(),
  isContextLost: vi.fn(() => false),
})

const setup = (matches = false) => {
  const media = installMatchMedia(matches)
  const resizeObservers = installObserver('ResizeObserver')
  const intersectionObservers = installObserver('IntersectionObserver')
  const gl = createFakeGl()
  const getContext = vi
    .spyOn(HTMLCanvasElement.prototype, 'getContext')
    .mockImplementation(() => gl as unknown as RenderingContext)
  const { requestAnimationFrame, cancelAnimationFrame } = installRaf()
  const view = render(<TokenWallShader />)
  return {
    media,
    resizeObservers,
    intersectionObservers,
    gl,
    getContext,
    requestAnimationFrame,
    cancelAnimationFrame,
    ...view,
  }
}

afterEach(() => {
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

describe('TokenWallShader', () => {
  it('renders the shader canvas as a decorative layer', () => {
    const { container } = render(<TokenWallShader />)
    const layer = container.querySelector('.token-wall__shader')
    expect(layer).not.toBeNull()
    expect(layer?.querySelector('canvas')).not.toBeNull()
    expect(layer?.querySelector('canvas')).toHaveAttribute('aria-hidden', 'true')
  })

  it('does not create a WebGL context when reduced motion is preferred', () => {
    const { getContext, requestAnimationFrame } = setup(true)
    expect(getContext).not.toHaveBeenCalled()
    expect(requestAnimationFrame).not.toHaveBeenCalled()
  })

  it('renders without throwing when WebGL2 is unavailable', () => {
    installMatchMedia(false)
    installObserver('ResizeObserver')
    installObserver('IntersectionObserver')
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null)
    const { requestAnimationFrame, cancelAnimationFrame } = installRaf()
    expect(() => render(<TokenWallShader />)).not.toThrow()
    expect(requestAnimationFrame).not.toHaveBeenCalled()
    expect(cancelAnimationFrame).not.toHaveBeenCalled()
  })

  it('starts and stops animation with visibility and cleans up on unmount', () => {
    const {
      gl,
      resizeObservers,
      intersectionObservers,
      requestAnimationFrame,
      cancelAnimationFrame,
      unmount,
    } = setup()
    const canvas = document.querySelector('canvas')
    expect(canvas).not.toBeNull()
    expect(resizeObservers[0].observe).toHaveBeenCalledWith(canvas)
    expect(intersectionObservers[0].observe).toHaveBeenCalledWith(canvas)
    expect(gl.useProgram).toHaveBeenCalledTimes(1)
    expect(requestAnimationFrame).not.toHaveBeenCalled()

    intersectionObservers[0].callback([{ isIntersecting: true }])
    expect(requestAnimationFrame).toHaveBeenCalledTimes(1)
    const tick = requestAnimationFrame.mock.calls[0][0]

    tick(1000)
    expect(gl.uniform1f).toHaveBeenLastCalledWith(expect.anything(), 1000 * (2 * Math.PI / 18000))
    tick(20000)
    // Continuous phase: no modulo wrap at the 18s cycle boundary.
    expect(gl.uniform1f.mock.calls.at(-1)?.[1]).toBeCloseTo(20000 * (2 * Math.PI / 18000))

    const scheduledBeforeLeaving = requestAnimationFrame.mock.results.at(-1)?.value
    intersectionObservers[0].callback([{ isIntersecting: false }])
    expect(cancelAnimationFrame).toHaveBeenLastCalledWith(scheduledBeforeLeaving)

    intersectionObservers[0].callback([{ isIntersecting: true }])
    const scheduledBeforeUnmount = requestAnimationFrame.mock.results.at(-1)?.value
    unmount()
    expect(cancelAnimationFrame).toHaveBeenLastCalledWith(scheduledBeforeUnmount)
    expect(resizeObservers[0].disconnect).toHaveBeenCalledTimes(1)
    expect(intersectionObservers[0].disconnect).toHaveBeenCalledTimes(1)
    expect(gl.deleteProgram).toHaveBeenCalledTimes(1)
  })

  it('sizes the canvas from ResizeObserver and updates the viewport', () => {
    const { gl, resizeObservers, media } = setup()
    const canvas = document.querySelector('canvas')
    if (!canvas) throw new Error('canvas not rendered')
    const resize = resizeObservers[0].callback

    resize([{ contentRect: { width: 3000, height: 1000 } }])
    expect(canvas.width).toBe(420)
    expect(canvas.height).toBe(140)
    expect(gl.viewport).toHaveBeenLastCalledWith(0, 0, 420, 140)
    expect(gl.uniform2f.mock.calls.at(-1)?.slice(1)).toEqual([420, 140])
    expect(gl.drawArrays).toHaveBeenCalledWith(gl.TRIANGLES, 0, 3)

    resize([{ contentRect: { width: 10, height: 10 } }])
    expect(canvas.width).toBe(7)
    expect(canvas.height).toBe(7)
    expect(gl.viewport).toHaveBeenLastCalledWith(0, 0, 7, 7)

    resize([{ contentRect: { width: 1, height: 1 } }])
    expect(canvas.width).toBeGreaterThanOrEqual(1)
    expect(canvas.height).toBeGreaterThanOrEqual(1)

    const viewportCalls = gl.viewport.mock.calls.length
    resize([{ contentRect: { width: 0, height: 0 } }])
    expect(gl.viewport).toHaveBeenCalledTimes(viewportCalls)
    expect(media.addEventListener).toHaveBeenCalledWith('change', expect.any(Function))
  })
})
