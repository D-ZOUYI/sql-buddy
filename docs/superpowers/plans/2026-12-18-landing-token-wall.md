# 落地页令牌墙 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 重做落地页：上下分栏 Hero 下方展示一面斜向滚动的 SQL 令牌墙，背后铺 WebGL shader，GSAP 驱动"鼠标从上往下乱点 → 正确 SQL → 绿勾"循环动画。

**Architecture:** 数据与节奏参数集中在 `token-wall.ts`；`TokenWallShader.tsx` 是独立的 WebGL2 着色器背景层（继承 `ShowcaseLight` 的降级/暂停模式）；`TokenWall.tsx` 用 DOM 胶囊令牌 + CSS 3D 倾斜 + 无限滚动，GSAP 只编排光标/点击/阶段切换；`LandingPage.tsx` 按 DESIGN.md 重写结构与样式。

**Tech Stack:** React 19 + TypeScript、GSAP（已有）、WebGL2、CSS 3D/animation、Vitest + Testing Library、Playwright。

**约定：** 工作区已有大量未提交改动；除非用户明确要求，不执行 `git commit`。每个任务以对应测试通过为检查点。

**Spec:** `docs/superpowers/specs/2026-12-18-landing-token-wall-design.md`

---

## 文件结构

- Create `src/landing/token-wall.ts` — 令牌数据、列分配、点击路径、时间参数。
- Create `src/landing/token-wall.test.ts` — 数据层单测。
- Create `src/landing/TokenWallShader.tsx` — 着色器背景层（WebGL2 fragment shader，CSS 渐变兜底）。
- Create `src/landing/TokenWallShader.test.tsx` — 渲染测试。
- Create `src/landing/TokenWall.tsx` — 斜令牌墙、光标、GSAP 时间线、阶段状态。
- Create `src/landing/token-wall.css` — 令牌墙样式。
- Create `src/landing/TokenWall.test.tsx` — 静态与结构测试。
- Modify `src/landing/LandingPage.tsx` — 新页面结构。
- Modify `src/landing/LandingPage.test.tsx` — 新断言。
- Modify `src/landing/landing.css` — 重写页面样式。
- Modify `src/landing-preview/LandingPreview.tsx` — 去掉旧组件引用，welcome 变体改用 `TokenWall`。
- Delete `src/landing/WelcomeShowcase.tsx`、`src/landing/ShowcaseLight.tsx`。
- Modify `e2e/landing-page.spec.ts` — 新标题/令牌墙断言 + reduced-motion 用例。

---

### Task 1: 令牌墙数据层

**Files:**
- Create: `src/landing/token-wall.ts`
- Test: `src/landing/token-wall.test.ts`

- [ ] **Step 1: Write the failing test**

```ts
// src/landing/token-wall.test.ts
import { describe, expect, it } from 'vitest'
import {
  buildColumns,
  clickPath,
  columnsForWidth,
  correctSqlTokens,
  timing,
  wallTokens,
} from './token-wall'

describe('token wall data', () => {
  it('exposes pill tokens from the SQL token bank', () => {
    expect(wallTokens.length).toBeGreaterThanOrEqual(24)
    expect(wallTokens.map(token => token.text)).toEqual(
      expect.arrayContaining(['SELECT', 'FROM', 'WHERE', 'GROUP BY', 'JOIN', 'OVER()']),
    )
    expect(new Set(wallTokens.map(token => token.id)).size).toBe(wallTokens.length)
  })

  it('splits tokens into columns and uses 3 columns on mobile', () => {
    expect(columnsForWidth(390)).toBe(3)
    expect(columnsForWidth(767)).toBe(3)
    expect(columnsForWidth(768)).toBe(6)
    expect(columnsForWidth(1280)).toBe(6)

    const columns = buildColumns(wallTokens, 6)
    expect(columns).toHaveLength(6)
    expect(columns.every(column => column.length > 0)).toBe(true)
    const flat = columns.flat()
    expect(flat).toHaveLength(wallTokens.length)
    expect(new Set(flat.map(token => token.id)).size).toBe(wallTokens.length)
  })

  it('clicks from top to bottom and ends with a correct SQL sentence', () => {
    for (let index = 1; index < clickPath.length; index += 1) {
      expect(clickPath[index]!.y).toBeGreaterThan(clickPath[index - 1]!.y)
    }
    expect(clickPath.length).toBeGreaterThanOrEqual(6)
    expect(clickPath.every(point => point.x >= 0 && point.x <= 1 && point.y >= 0 && point.y <= 1)).toBe(true)
    expect(correctSqlTokens.join(' ')).toBe('SELECT name FROM students WHERE score > 90')
    expect(Object.values(timing).every(value => value > 0)).toBe(true)
  })
})
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run src/landing/token-wall.test.ts`
Expected: FAIL — cannot resolve `./token-wall`.

- [ ] **Step 3: Write minimal implementation**

```ts
// src/landing/token-wall.ts
export type TokenTone = 'plain' | 'blue' | 'purple'

export type WallToken = {
  readonly id: string
  readonly text: string
  readonly tone: TokenTone
}

const tokenBank: readonly (readonly [string, TokenTone])[] = [
  ['SELECT', 'blue'], ['FROM', 'plain'], ['WHERE', 'plain'], ['AND', 'purple'],
  ['OR', 'plain'], ['ORDER BY', 'plain'], ['GROUP BY', 'blue'], ['HAVING', 'plain'],
  ['JOIN', 'plain'], ['ON', 'purple'], ['LIMIT', 'plain'], ['AS', 'plain'],
  ['DISTINCT', 'blue'], ['COUNT(*)', 'plain'], ['SUM(amount)', 'plain'], ['AVG(score)', 'purple'],
  ['OVER()', 'plain'], ['PARTITION BY', 'blue'], ['ROW_NUMBER()', 'plain'], ['CASE WHEN', 'plain'],
  ['END', 'purple'], ['DESC', 'plain'], ['ASC', 'plain'], ['VALUES', 'plain'],
  ['LEFT JOIN', 'blue'], ['NOT NULL', 'plain'], ['BETWEEN', 'plain'], ['INSERT INTO', 'plain'],
]

export const wallTokens: readonly WallToken[] = tokenBank.map(([text, tone], index) => ({
  id: `token-${index}`,
  text,
  tone,
}))

export const columnsForWidth = (width: number): number => (width <= 767 ? 3 : 6)

export const buildColumns = (
  tokens: readonly WallToken[],
  columns: number,
): readonly (readonly WallToken[])[] => {
  const grouped = Array.from({ length: columns }, () => [] as WallToken[])
  tokens.forEach((token, index) => {
    grouped[index % columns]!.push(token)
  })
  return grouped
}

export const correctSqlTokens: readonly string[] = [
  'SELECT', 'name', 'FROM', 'students', 'WHERE', 'score', '>', '90',
]

export type ClickPoint = {
  readonly x: number
  readonly y: number
}

/** 随机感的点击落点（相对令牌墙的 0~1 比例），y 严格递增 = 从上往下。 */
export const clickPath: readonly ClickPoint[] = [
  { x: 0.62, y: 0.08 },
  { x: 0.18, y: 0.2 },
  { x: 0.82, y: 0.33 },
  { x: 0.42, y: 0.46 },
  { x: 0.1, y: 0.59 },
  { x: 0.7, y: 0.72 },
  { x: 0.32, y: 0.85 },
]

export const timing = {
  moveSeconds: 0.36,
  clickSeconds: 0.12,
  clickGapSeconds: 0.12,
  rippleSeconds: 0.42,
  convergeSeconds: 0.3,
  checkHoldSeconds: 1.8,
  resetSeconds: 0.4,
  cursorLeadSeconds: 0.25,
} as const
```

- [ ] **Step 4: Run test to verify it passes**

Run: `npx vitest run src/landing/token-wall.test.ts`
Expected: PASS（3 tests）。

---

### Task 2: 着色器背景层

**Files:**
- Create: `src/landing/TokenWallShader.tsx`
- Test: `src/landing/TokenWallShader.test.tsx`

参考现有 `src/landing/ShowcaseLight.tsx` 的 WebGL2 生命周期（低帧率、`IntersectionObserver`、`visibilitychange`、`prefers-reduced-motion` 直接跳过）。**先读它再写本任务。**

- [ ] **Step 1: Write the failing test**

```tsx
// src/landing/TokenWallShader.test.tsx
import { render } from '@testing-library/react'
import { expect, it } from 'vitest'
import { TokenWallShader } from './TokenWallShader'

it('renders the shader canvas over a CSS gradient fallback', () => {
  const { container } = render(<TokenWallShader />)
  const layer = container.querySelector('.token-wall__shader')
  expect(layer).not.toBeNull()
  expect(layer?.querySelector('canvas')).not.toBeNull()
  expect(layer?.querySelector('canvas')).toHaveAttribute('aria-hidden', 'true')
})
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run src/landing/TokenWallShader.test.tsx`
Expected: FAIL — cannot resolve `./TokenWallShader`.

- [ ] **Step 3: Write minimal implementation**

```tsx
// src/landing/TokenWallShader.tsx
import { useEffect, useRef } from 'react'

const cycleDuration = 18_000

const vertexSource = `#version 300 es
void main() {
  vec2 corner = vec2((gl_VertexID << 1) & 2, gl_VertexID & 2);
  gl_Position = vec4(corner * 2.0 - 1.0, 0.0, 1.0);
}`

const fragmentSource = `#version 300 es
precision mediump float;

uniform vec2 resolution;
uniform float phase;
out vec4 fragmentColor;

float hash(vec2 p) {
  return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453);
}

void main() {
  vec2 uv = gl_FragCoord.xy / resolution;
  vec2 a = vec2(0.26 + 0.08 * sin(phase * 0.7), 0.62 + 0.06 * cos(phase * 0.5));
  vec2 b = vec2(0.76 + 0.07 * cos(phase * 0.6), 0.36 + 0.08 * sin(phase * 0.8));
  float da = exp(-6.5 * dot(uv - a, uv - a));
  float db = exp(-5.5 * dot(uv - b, uv - b));
  vec3 paper = vec3(1.0, 1.0, 1.0);
  vec3 blueWash = vec3(0.914, 0.949, 0.996);
  vec3 purpleWash = vec3(0.973, 0.933, 0.996);
  vec3 cobalt = vec3(0.60, 0.78, 0.98);
  vec3 color = mix(paper, blueWash, da * 0.9);
  color = mix(color, purpleWash, db * 0.85);
  color += cobalt * 0.08 * da * db;
  color += (hash(gl_FragCoord.xy + phase) - 0.5) * 0.025;
  fragmentColor = vec4(color, 1.0);
}`

const createProgram = (gl: WebGL2RenderingContext) => {
  const program = gl.createProgram()
  if (!program) return null
  const sources = [[gl.VERTEX_SHADER, vertexSource], [gl.FRAGMENT_SHADER, fragmentSource]] as const
  for (const [type, source] of sources) {
    const shader = gl.createShader(type)
    if (!shader) {
      gl.deleteProgram(program)
      return null
    }
    gl.shaderSource(shader, source)
    gl.compileShader(shader)
    gl.attachShader(program, shader)
    gl.deleteShader(shader)
  }
  gl.linkProgram(program)
  if (gl.getProgramParameter(program, gl.LINK_STATUS)) return program
  gl.deleteProgram(program)
  return null
}

export const TokenWallShader = () => {
  const canvasRef = useRef<HTMLCanvasElement>(null)

  useEffect(() => {
    const canvas = canvasRef.current
    const reduceMotion = window.matchMedia?.('(prefers-reduced-motion: reduce)')
    if (!canvas || !reduceMotion || reduceMotion.matches
      || typeof ResizeObserver === 'undefined' || typeof IntersectionObserver === 'undefined') return

    const gl = canvas.getContext('webgl2', { antialias: false, depth: false, powerPreference: 'low-power' })
    if (!gl) return
    const program = createProgram(gl)
    if (!program) return
    gl.useProgram(program)

    const resolution = gl.getUniformLocation(program, 'resolution')
    const phase = gl.getUniformLocation(program, 'phase')
    let frame = 0
    let lastDraw = 0
    let inView = false

    const draw = (time: number) => {
      gl.uniform1f(phase, (time % cycleDuration) * (2 * Math.PI / cycleDuration))
      gl.drawArrays(gl.TRIANGLES, 0, 3)
    }
    const tick = (time: number) => {
      if (time - lastDraw >= 1000 / 30) {
        draw(time)
        lastDraw = time
      }
      frame = requestAnimationFrame(tick)
    }
    const sync = () => {
      if (inView && !document.hidden && !reduceMotion.matches && !gl.isContextLost()) {
        if (!frame) frame = requestAnimationFrame(tick)
      } else {
        cancelAnimationFrame(frame)
        frame = 0
      }
    }
    const resize = new ResizeObserver(([{ contentRect }]) => {
      const { width, height } = contentRect
      if (!width || !height || gl.isContextLost()) return
      const scale = Math.min(0.7, 420 / Math.max(width, height))
      canvas.width = Math.max(1, Math.round(width * scale))
      canvas.height = Math.max(1, Math.round(height * scale))
      gl.viewport(0, 0, canvas.width, canvas.height)
      gl.uniform2f(resolution, canvas.width, canvas.height)
      draw(performance.now())
    })
    const intersection = new IntersectionObserver(([entry]) => {
      inView = entry.isIntersecting
      sync()
    })
    resize.observe(canvas)
    intersection.observe(canvas)
    document.addEventListener('visibilitychange', sync)
    reduceMotion.addEventListener('change', sync)
    canvas.addEventListener('webglcontextlost', sync)
    return () => {
      cancelAnimationFrame(frame)
      resize.disconnect()
      intersection.disconnect()
      document.removeEventListener('visibilitychange', sync)
      reduceMotion.removeEventListener('change', sync)
      canvas.removeEventListener('webglcontextlost', sync)
      gl.deleteProgram(program)
    }
  }, [])

  return <div className="token-wall__shader" aria-hidden="true">
    <canvas className="token-wall__shader-canvas" ref={canvasRef} width={1} height={1} />
  </div>
}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `npx vitest run src/landing/TokenWallShader.test.tsx`
Expected: PASS。

---

### Task 3: 令牌墙组件与动画

**Files:**
- Create: `src/landing/TokenWall.tsx`
- Create: `src/landing/token-wall.css`
- Test: `src/landing/TokenWall.test.tsx`

- [ ] **Step 1: Write the failing test**

```tsx
// src/landing/TokenWall.test.tsx
import { render, screen } from '@testing-library/react'
import { expect, it } from 'vitest'
import { TokenWall } from './TokenWall'

it('renders a decorative token wall resting on the correct query when motion is unavailable', () => {
  render(<TokenWall />)
  const wall = screen.getByTestId('token-wall')
  expect(wall).toHaveAttribute('aria-hidden', 'true')
  expect(wall).toHaveAttribute('data-phase', 'static')
  expect(wall.querySelectorAll('.wall-token').length).toBeGreaterThan(28)
  expect(wall.textContent).toContain('SELECT')
  expect(wall.textContent).toContain('FROM')
  expect(wall.querySelector('.token-wall__answer')?.textContent).toContain('students')
  expect(wall.querySelector('.token-wall__check')?.textContent).toBe('✓')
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
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run src/landing/TokenWall.test.tsx`
Expected: FAIL — cannot resolve `./TokenWall`。

- [ ] **Step 3: Write minimal implementation**

`src/landing/TokenWall.tsx`：

```tsx
import { useEffect, useRef, useState, type CSSProperties } from 'react'
import gsap from 'gsap'
import { TokenWallShader } from './TokenWallShader'
import {
  buildColumns,
  clickPath,
  columnsForWidth,
  correctSqlTokens,
  timing,
  wallTokens,
  type ClickPoint,
} from './token-wall'
import './token-wall.css'

type Phase = 'scroll' | 'clicking' | 'correct' | 'static'

const motionQuery = () => (typeof window !== 'undefined' && typeof window.matchMedia === 'function'
  ? window.matchMedia('(prefers-reduced-motion: reduce)')
  : null)

const initialPhase = (): Phase => {
  const query = motionQuery()
  return !query || query.matches ? 'static' : 'scroll'
}

const nearestToken = (root: HTMLElement, point: ClickPoint) => {
  const bounds = root.getBoundingClientRect()
  const px = bounds.left + bounds.width * point.x
  const py = bounds.top + bounds.height * point.y
  let best: HTMLElement | null = null
  let bestDistance = Number.POSITIVE_INFINITY
  root.querySelectorAll<HTMLElement>('[data-token-copy="primary"]').forEach(element => {
    const rect = element.getBoundingClientRect()
    if (!rect.width || !rect.height) return
    const distance = Math.hypot(rect.left + rect.width / 2 - px, rect.top + rect.height / 2 - py)
    if (distance < bestDistance) {
      bestDistance = distance
      best = element
    }
  })
  return best
}

const pointFor = (root: HTMLElement, point: ClickPoint) => {
  const bounds = root.getBoundingClientRect()
  const token = nearestToken(root, point)
  if (!token) return { x: bounds.width * point.x, y: bounds.height * point.y, token: null }
  const rect = token.getBoundingClientRect()
  return {
    x: rect.left + rect.width / 2 - bounds.left,
    y: rect.top + rect.height / 2 - bounds.top,
    token,
  }
}

export const TokenWall = () => {
  const rootRef = useRef<HTMLElement>(null)
  const cursorRef = useRef<HTMLSpanElement>(null)
  const rippleRef = useRef<HTMLSpanElement>(null)
  const [phase, setPhase] = useState<Phase>(initialPhase)
  const [columns, setColumns] = useState(() =>
    columnsForWidth(typeof window === 'undefined' ? 1280 : window.innerWidth))

  useEffect(() => {
    const onResize = () => setColumns(columnsForWidth(window.innerWidth))
    window.addEventListener('resize', onResize)
    return () => window.removeEventListener('resize', onResize)
  }, [])

  useEffect(() => {
    const root = rootRef.current
    const cursor = cursorRef.current
    const ripple = rippleRef.current
    const query = motionQuery()
    if (!root || !cursor || !ripple) return
    if (!query || query.matches) {
      setPhase('static')
      return
    }

    let inView = true
    const timeline = gsap.timeline({ repeat: -1, repeatRefresh: true, paused: true })
    timeline.set(cursor, { opacity: 0, scale: 1, x: 4, y: 4 })
    timeline.call(() => setPhase('scroll'), undefined, 0)
    timeline.to(cursor, { opacity: 1, duration: timing.cursorLeadSeconds }, 0.1)

    let cursorTime = 0.1 + timing.cursorLeadSeconds
    clickPath.forEach(point => {
      timeline.to(cursor, {
        x: () => pointFor(root, point).x,
        y: () => pointFor(root, point).y,
        duration: timing.moveSeconds,
        ease: 'power2.inOut',
      }, cursorTime)
      cursorTime += timing.moveSeconds
      timeline.call(() => setPhase('clicking'), undefined, cursorTime)
      timeline.to(cursor, {
        scale: 0.78,
        duration: timing.clickSeconds,
        yoyo: true,
        repeat: 1,
      }, cursorTime)
      timeline.fromTo(ripple, { scale: 0.2, opacity: 0.85 }, {
        scale: 2.4,
        opacity: 0,
        duration: timing.rippleSeconds,
        ease: 'power2.out',
      }, cursorTime)
      timeline.call(() => {
        const { token } = pointFor(root, point)
        if (!token) return
        gsap.fromTo(token, {
          scale: 0.93,
          boxShadow: '0 0 0 3px rgba(24, 104, 219, 0.55)',
        }, {
          scale: 1,
          boxShadow: '0 0 0 0 rgba(24, 104, 219, 0)',
          duration: 0.45,
          clearProps: 'transform,boxShadow',
        })
      }, undefined, cursorTime)
      cursorTime += timing.clickSeconds * 2 + timing.clickGapSeconds
    })

    cursorTime += 0.2
    timeline.to(cursor, { opacity: 0, duration: timing.convergeSeconds }, cursorTime)
    const correctAt = cursorTime + timing.convergeSeconds
    timeline.call(() => setPhase('correct'), undefined, correctAt)
    const resetAt = correctAt + timing.checkHoldSeconds
    timeline.call(() => setPhase('scroll'), undefined, resetAt)
    timeline.to({}, { duration: timing.resetSeconds + 0.05 }, resetAt)

    const sync = () => {
      if (query.matches) {
        timeline.pause()
        setPhase('static')
        return
      }
      if (inView && !document.hidden) timeline.play()
      else timeline.pause()
    }
    const intersection = typeof IntersectionObserver === 'undefined' ? null : new IntersectionObserver(([entry]) => {
      inView = entry.isIntersecting
      sync()
    })
    intersection?.observe(root)
    document.addEventListener('visibilitychange', sync)
    query.addEventListener('change', sync)
    sync()

    return () => {
      timeline.kill()
      intersection?.disconnect()
      document.removeEventListener('visibilitychange', sync)
      query.removeEventListener('change', sync)
    }
  }, [columns])

  return <figure
    ref={rootRef}
    className="token-wall"
    data-testid="token-wall"
    data-phase={phase}
    aria-hidden="true"
  >
    <TokenWallShader />
    <div className="token-wall__scene">
      <div className="token-wall__wall">
        {buildColumns(wallTokens, columns).map((tokens, columnIndex) => (
          <div
            className="token-wall__column"
            key={columnIndex}
            style={{
              '--column-duration': `${20 + columnIndex * 3}s`,
              '--column-delay': `${-columnIndex * 4}s`,
            } as CSSProperties}
          >
            <div className="token-wall__track">
              {[0, 1].map(copy => tokens.map(token => (
                <span
                  key={`${copy}-${token.id}`}
                  className={`wall-token wall-token--${token.tone}`}
                  data-token-copy={copy === 0 ? 'primary' : 'secondary'}
                >
                  {token.text}
                </span>
              )))}
            </div>
          </div>
        ))}
      </div>
    </div>
    <div className="token-wall__answer">
      <p className="token-wall__answer-label">查询正确</p>
      <p className="token-wall__answer-sql">
        {correctSqlTokens.map((text, index) => (
          <span
            className={`wall-token ${index === 0 ? 'wall-token--blue' : 'wall-token--plain'}`}
            key={`${text}-${index}`}
          >
            {text}
          </span>
        ))}
      </p>
    </div>
    <span className="token-wall__check">✓</span>
    <span className="token-wall__cursor" ref={cursorRef}>
      <span className="token-wall__pointer" />
      <span className="token-wall__ripple" ref={rippleRef} />
    </span>
  </figure>
}
```

`src/landing/token-wall.css`：

```css
.token-wall {
  position: relative;
  isolation: isolate;
  height: clamp(440px, 56vw, 640px);
  border-radius: 44px;
  overflow: hidden;
  background: linear-gradient(140deg, #e9f2fe 0%, #f8eefe 55%, #ffffff 100%);
  box-shadow: 0 2px 6px rgba(0, 0, 0, .04), 0 5px 18px rgba(0, 0, 0, .06), 0 24px 83px rgba(0, 0, 0, .1);
}

.token-wall__shader { position: absolute; inset: 0; z-index: 0; }
.token-wall__shader-canvas { display: block; width: 100%; height: 100%; }

.token-wall__scene {
  position: absolute;
  inset: -18% 0 -18%;
  z-index: 1;
  display: flex;
  justify-content: center;
  perspective: 1100px;
  overflow: hidden;
}

.token-wall__wall {
  display: flex;
  gap: 16px;
  width: 118%;
  transform: rotateX(32deg) rotateZ(-8deg);
  transform-origin: center top;
}

.token-wall__column { flex: 1; min-width: 0; overflow: hidden; }

.token-wall__track {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 16px;
  padding-bottom: 16px;
  animation: wall-scroll var(--column-duration, 24s) linear infinite;
  animation-delay: var(--column-delay, 0s);
}

@keyframes wall-scroll {
  from { transform: translateY(-50%); }
  to { transform: translateY(0); }
}

.wall-token {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  flex: none;
  padding: 10px 18px;
  border-radius: 9999px;
  font-family: "Cascadia Code", "SFMono-Regular", Consolas, monospace;
  font-size: 15px;
  font-weight: 600;
  white-space: nowrap;
  color: #292a2e;
  background: #ffffff;
  box-shadow: 0 4px 6.4px rgba(0, 0, 0, .03), 0 1px 2px rgba(0, 0, 0, .05);
}

.wall-token--blue { color: #1868db; background: #e9f2fe; }
.wall-token--purple { color: #964ac0; background: #f8eefe; }

.token-wall__answer {
  position: absolute;
  z-index: 2;
  left: 50%;
  top: 64%;
  width: min(92%, 620px);
  padding: 24px;
  border-radius: 24px;
  text-align: center;
  background: rgba(255, 255, 255, .94);
  box-shadow: 0 2px 6px rgba(0, 0, 0, .04), 0 5px 18px rgba(0, 0, 0, .06), 0 24px 83px rgba(0, 0, 0, .1);
  opacity: 0;
  pointer-events: none;
  transform: translate(-50%, -44%) scale(.96);
  transition: opacity .45s ease, transform .45s ease;
}

.token-wall__answer-label {
  margin: 0;
  color: #7d818a;
  font-size: 13px;
  font-weight: 700;
  letter-spacing: .08em;
}

.token-wall__answer-sql {
  display: flex;
  flex-wrap: wrap;
  justify-content: center;
  gap: 8px;
  margin: 12px 0 0;
}

.token-wall__check {
  position: absolute;
  z-index: 3;
  left: 50%;
  top: 36%;
  display: grid;
  place-items: center;
  width: 88px;
  height: 88px;
  border-radius: 9999px;
  color: #ffffff;
  background: #22a35a;
  font-size: 44px;
  font-weight: 700;
  line-height: 1;
  opacity: 0;
  transform: translate(-50%, -50%) scale(.4);
  transition: opacity .25s ease, transform .25s ease;
}

.token-wall[data-phase="correct"] .token-wall__answer,
.token-wall[data-phase="static"] .token-wall__answer {
  opacity: 1;
  transform: translate(-50%, -50%) scale(1);
}

.token-wall[data-phase="correct"] .token-wall__check,
.token-wall[data-phase="static"] .token-wall__check {
  opacity: 1;
  transform: translate(-50%, -50%) scale(1);
  transition: opacity .25s ease, transform .55s cubic-bezier(.34, 1.56, .64, 1) .1s;
}

.token-wall__cursor {
  position: absolute;
  z-index: 4;
  left: 0;
  top: 0;
  width: 28px;
  height: 28px;
  opacity: 0;
  pointer-events: none;
  transform-origin: top left;
}

.token-wall__pointer {
  position: absolute;
  inset: 0;
  background: #292a2e;
  clip-path: polygon(0 0, 0 82%, 24% 64%, 40% 100%, 54% 92%, 38% 58%, 68% 56%);
  filter: drop-shadow(0 2px 3px rgba(0, 0, 0, .25));
}

.token-wall__ripple {
  position: absolute;
  left: 10px;
  top: 10px;
  width: 26px;
  height: 26px;
  margin: -13px 0 0 -13px;
  border: 2px solid #1868db;
  border-radius: 9999px;
  background: rgba(24, 104, 219, .18);
  opacity: 0;
}

.token-wall[data-phase="static"] .token-wall__track { animation-play-state: paused; }
.token-wall[data-phase="static"] .token-wall__cursor { display: none; }

@media (prefers-reduced-motion: reduce) {
  .token-wall__track { animation-play-state: paused; }
  .token-wall__cursor { display: none; }
}

@media (max-width: 767px) {
  .token-wall { height: 420px; border-radius: 32px; }
  .token-wall__scene { inset: -22% 0 -22%; }
  .token-wall__wall { gap: 10px; width: 132%; transform: rotateX(28deg) rotateZ(-7deg); }
  .token-wall__track { gap: 10px; padding-bottom: 10px; }
  .wall-token { padding: 8px 14px; font-size: 13px; }
  .token-wall__check { width: 68px; height: 68px; font-size: 34px; }
  .token-wall__answer { padding: 16px; }
}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `npx vitest run src/landing/TokenWall.test.tsx`
Expected: PASS（2 tests）。

---

### Task 4: 重写落地页与样式，清理旧组件

**Files:**
- Modify: `src/landing/LandingPage.tsx`
- Modify: `src/landing/LandingPage.test.tsx`
- Modify: `src/landing/landing.css`
- Modify: `src/landing-preview/LandingPreview.tsx`
- Delete: `src/landing/WelcomeShowcase.tsx`, `src/landing/ShowcaseLight.tsx`

- [ ] **Step 1: Write the failing test**

```tsx
// src/landing/LandingPage.test.tsx
import { render, screen, within } from '@testing-library/react'
import { expect, it } from 'vitest'
import { LandingPage } from './LandingPage'

it('presents the token wall hero and links into the learning app', () => {
  render(<LandingPage />)

  expect(screen.getByRole('heading', { level: 1, name: '学 SQL，点着拼就会。' })).toBeVisible()
  expect(screen.getByRole('link', { name: '进入学习路径' })).toHaveAttribute('href', '/#/learn')
  expect(screen.getByRole('link', { name: '去网站练 SQL' })).toHaveAttribute('href', '/#/exercise/filtering/filter-1')

  const features = within(screen.getByRole('region', { name: '练 SQL，比你以为的更有意思' }))
  expect(features.getByRole('heading', { name: '点选拼 SQL，不用背语法' })).toBeVisible()
  expect(features.getByRole('heading', { name: '错了马上有反馈，还会帮你复习' })).toBeVisible()
  expect(features.getByRole('heading', { name: '看得见的成长进度' })).toBeVisible()

  expect(screen.getByRole('link', { name: '开始练习' })).toHaveAttribute('href', '/#/learn')
  const wall = screen.getByTestId('token-wall')
  expect(wall).toHaveAttribute('data-phase', 'static')
  expect(wall.textContent).toContain('SELECT')
  expect(wall.textContent).toContain('FROM')
})
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run src/landing/LandingPage.test.tsx`
Expected: FAIL — 找不到新标题/令牌墙。

- [ ] **Step 3: Rewrite `LandingPage.tsx`**

```tsx
// src/landing/LandingPage.tsx
import { formatRoute } from '../app/hash-route'
import { filteringChapter } from '../course/chapters/filtering'
import { TokenWall } from './TokenWall'

const learningHref = `/${formatRoute({ kind: 'learn' })}`
const welcomeExercise = {
  chapterId: filteringChapter.id,
  questionId: filteringChapter.questions[0].id,
}
const exerciseHref = `/${formatRoute({ kind: 'exercise', ...welcomeExercise })}`

const features = [
  {
    title: '点选拼 SQL，不用背语法',
    body: '把 SELECT、WHERE、JOIN 当成积木，点一下拼进编辑器，每一步都知道自己在写什么。',
  },
  {
    title: '错了马上有反馈，还会帮你复习',
    body: '提交后逐个子句告诉你哪里不对；做错的题会进入智能复习，隔几天再练一遍。',
  },
  {
    title: '看得见的成长进度',
    body: '经验值、连续学习天数、每日任务，让每次练习都留下清楚的记录。',
  },
] as const

export const LandingPage = () => <>
  <header className="wrap masthead">
    <a className="brand" href="#top">
      <span className="brand-mark" aria-hidden="true"><i /><i /><i /></span>
      SQL搭子
    </a>
    <nav aria-label="网站导航">
      <a className="button button-primary" href={learningHref}>进入学习路径 <span aria-hidden="true">→</span></a>
    </nav>
  </header>
  <main id="top">
    <section className="hero" aria-labelledby="hero-title">
      <div className="wrap hero-inner">
        <p className="hero-eyebrow">交互式 SQL 练习</p>
        <h1 id="hero-title">学 SQL，点着拼就会。</h1>
        <p className="hero-description">像搭积木一样点选 SQL 令牌，边练边懂每个子句。</p>
        <div className="hero-actions">
          <a className="button button-primary" href={exerciseHref}>去网站练 SQL <span aria-hidden="true">→</span></a>
          <a className="button button-secondary" href="#topics">看看练什么</a>
        </div>
      </div>
      <div className="wrap hero-stage"><TokenWall /></div>
    </section>
    <section id="topics" className="features wrap" aria-labelledby="features-title">
      <p className="section-eyebrow">WHY SQL 搭子</p>
      <h2 id="features-title">练 SQL，比你以为的更有意思</h2>
      <ol className="feature-list">
        {features.map(({ title, body }, index) => (
          <li className={`feature-card feature-card--${index % 2 === 0 ? 'blue' : 'purple'}`} key={title}>
            <h3>{title}</h3>
            <p>{body}</p>
          </li>
        ))}
      </ol>
    </section>
    <section className="cta-band wrap" aria-labelledby="cta-title">
      <div className="cta-band__inner">
        <h2 id="cta-title">从第一条查询开始练起</h2>
        <a className="button button-dark" href={learningHref}>开始练习 <span aria-hidden="true">→</span></a>
      </div>
    </section>
  </main>
  <footer className="wrap footer">
    <p>SQL搭子 · 交互式 SQL 练习网站</p>
  </footer>
</>
```

- [ ] **Step 4: Rewrite `src/landing/landing.css`**

```css
:root {
  color-scheme: light;
  --primary: #1868db;
  --primary-soft: #e9f2fe;
  --primary-light: #4d8ced;
  --purple: #964ac0;
  --purple-soft: #f8eefe;
  --canvas: #ffffff;
  --canvas-soft: #f0f1f2;
  --ink: #292a2e;
  --muted: #7d818a;
  --faint: #8c8f97;
  --hairline: #e4e2e7;
  --dark: #1f1f21;
  font-family: "Plus Jakarta Sans Variable", "Microsoft YaHei UI", "PingFang SC", "Noto Sans CJK SC", sans-serif;
  color: var(--ink);
  background: var(--canvas);
  font-synthesis: none;
  line-height: 1.5;
}

*, *::before, *::after { box-sizing: border-box; }
body, h1, h2, h3, p, figure { margin: 0; }
a { color: inherit; text-decoration: none; }
a:focus-visible { outline: 3px solid var(--primary); outline-offset: 4px; }

.wrap { width: min(1200px, calc(100% - 64px)); margin-inline: auto; }

.masthead {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 20px;
  min-height: 80px;
}

.brand {
  display: inline-flex;
  align-items: center;
  gap: 10px;
  min-height: 44px;
  font-size: 22px;
  font-weight: 700;
  letter-spacing: -.03em;
}

.brand-mark {
  display: grid;
  place-content: center;
  width: 36px;
  height: 36px;
  border-radius: 9999px;
  color: #ffffff;
  background: var(--primary);
}

.brand-mark i {
  width: 16px;
  height: 7px;
  border: 1.5px solid currentColor;
  border-radius: 50%;
}

.brand-mark i + i { margin-top: -2px; border-top-color: transparent; }

.button {
  display: inline-flex;
  justify-content: center;
  align-items: center;
  gap: 8px;
  min-height: 48px;
  padding: 12px 24px;
  border-radius: 9999px;
  font-size: 16px;
  font-weight: 600;
  letter-spacing: .01em;
}

.button-primary { color: #ffffff; background: var(--primary); }
.button-primary:active { transform: translateY(1px); }
.button-secondary {
  color: var(--ink);
  background: var(--canvas);
  box-shadow: 0 4px 6.4px rgba(0, 0, 0, .03), inset 0 0 0 1px var(--hairline);
}
.button-dark { color: #ffffff; background: var(--dark); }

.hero { padding: 32px 0 40px; overflow: hidden; }

.hero-inner {
  display: flex;
  flex-direction: column;
  align-items: center;
  max-width: 820px;
  margin-inline: auto;
  text-align: center;
}

.hero-eyebrow {
  color: var(--muted);
  font-size: 13px;
  font-weight: 700;
  letter-spacing: .08em;
  text-transform: uppercase;
}

.hero h1 {
  margin-top: 16px;
  font-size: clamp(40px, 7vw, 70px);
  font-weight: 700;
  line-height: 1.03;
  letter-spacing: -.02em;
}

.hero-description {
  margin-top: 20px;
  color: var(--muted);
  font-size: 19px;
  line-height: 1.65;
}

.hero-actions {
  display: flex;
  flex-wrap: wrap;
  justify-content: center;
  gap: 12px;
  margin-top: 28px;
}

.hero-stage { margin-top: 40px; }

.features { padding: 88px 0 40px; }

.section-eyebrow {
  color: var(--muted);
  font-size: 13px;
  font-weight: 700;
  letter-spacing: .08em;
  text-transform: uppercase;
}

.features h2 {
  margin-top: 12px;
  font-size: clamp(30px, 4vw, 48px);
  font-weight: 700;
  line-height: 1.14;
}

.feature-list {
  display: grid;
  grid-template-columns: repeat(3, 1fr);
  gap: 24px;
  margin: 40px 0 0;
  padding: 0;
  list-style: none;
}

.feature-card { padding: 36px 28px; border-radius: 72px; }
.feature-card--blue { background: var(--primary-soft); }
.feature-card--purple { background: var(--purple-soft); }
.feature-card h3 { font-size: 24px; font-weight: 700; line-height: 1.3; }
.feature-card p { margin-top: 12px; font-size: 16px; line-height: 1.6; opacity: .78; }

.cta-band { padding: 64px 0 72px; }

.cta-band__inner {
  display: flex;
  flex-wrap: wrap;
  justify-content: space-between;
  align-items: center;
  gap: 24px;
  padding: 40px;
  border-radius: 44px;
  color: #ffffff;
  background: var(--primary);
}

.cta-band h2 { font-size: clamp(28px, 4vw, 35px); font-weight: 700; line-height: 1.27; }

.footer { padding: 32px 0 40px; color: var(--muted); font-size: 15px; }

@media (max-width: 900px) {
  .feature-list { grid-template-columns: 1fr; }
  .feature-card { padding: 32px 24px; border-radius: 48px; }
  .cta-band__inner { padding: 32px 24px; border-radius: 32px; }
}

@media (max-width: 600px) {
  .wrap { width: calc(100% - 40px); }
  .hero h1 { font-size: 40px; }
  .hero-actions { width: 100%; }
  .hero-actions .button { flex: 1 1 100%; }
}
```

- [ ] **Step 5: Update `src/landing-preview/LandingPreview.tsx` and delete old components**

1. 第 3–4 行改为：

```tsx
import { filteringChapter } from '../course/chapters/filtering'
import { TokenWall } from '../landing/TokenWall'
```

2. 在 `const learningHref = '/#/learn'` 上方加：

```tsx
const welcomeExercise = {
  chapterId: filteringChapter.id,
  questionId: filteringChapter.questions[0].id,
}
```

3. 删除第 68 行 `{welcome && <ShowcaseLight />}`；第 85 行 `{welcome ? <WelcomeShowcase /> : <div className="demo-frame">` 改为 `{welcome ? <TokenWall /> : <div className="demo-frame">`。
4. 删除旧文件：

```bash
rm src/landing/WelcomeShowcase.tsx src/landing/ShowcaseLight.tsx
```

- [ ] **Step 6: Run landing tests to verify they pass**

Run: `npx vitest run src/landing`
Expected: PASS（`token-wall.test.ts`、`TokenWallShader.test.tsx`、`TokenWall.test.tsx`、`LandingPage.test.tsx` 全部通过）。

---

### Task 5: E2E 更新与整体验证

**Files:**
- Modify: `e2e/landing-page.spec.ts`

- [ ] **Step 1: Rewrite the E2E spec**

```ts
// e2e/landing-page.spec.ts
import { expect, test } from '@playwright/test'

test('the public landing shows the token wall and opens the exercise and learning path for an approved learner', async ({ page }) => {
  await page.goto('/')
  const landingTitle = page.getByRole('heading', { level: 1, name: '学 SQL，点着拼就会。' })
  await expect(landingTitle).toBeVisible()
  const wall = page.getByTestId('token-wall')
  await expect(wall).toBeVisible()
  await expect(wall).toHaveAttribute('data-phase', /scroll|clicking|correct/)
  await expect(wall).toContainText('SELECT')
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(await page.evaluate(() => innerWidth))

  await page.getByRole('link', { name: '去网站练 SQL' }).click()
  await expect(page).toHaveURL(/#\/exercise\/filtering\/filter-1$/)
  await expect(page.getByRole('heading', { level: 1, name: '找出高薪员工' })).toBeVisible()

  await page.goBack()
  await expect(landingTitle).toBeVisible()
  await page.getByRole('link', { name: '进入学习路径' }).click()
  await expect(page.getByRole('heading', { level: 1, name: '学习路径' })).toBeVisible()
})

test('reduced motion rests the token wall on the correct query', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.goto('/')
  const wall = page.getByTestId('token-wall')
  await expect(wall).toHaveAttribute('data-phase', 'static')
  await expect(wall.locator('.token-wall__answer')).toContainText('students')
  await expect(wall.locator('.token-wall__check')).toHaveCSS('opacity', '1')
})

test.describe('signed-out users', () => {
  test.use({ storageState: { cookies: [], origins: [] } })

  test('the landing is public and entering the exercise opens sign-in', async ({ page }) => {
    await page.goto('/')
    await expect(page.getByRole('heading', { level: 1, name: '学 SQL，点着拼就会。' })).toBeVisible()
    await page.getByRole('link', { name: '去网站练 SQL' }).click()
    await expect(page).toHaveURL(/#\/auth$/)
    await expect(page.getByRole('heading', { level: 1, name: '登录 SQL 搭子' })).toBeVisible()
  })
})
```

- [ ] **Step 2: Run full unit tests**

Run: `npm test`
Expected: 客户端与服务端测试全部 PASS；若有旧落地页测试引用旧文案，一并修掉。

- [ ] **Step 3: Run build**

Run: `npm run build`
Expected: TypeScript 检查与 Vite 打包成功（包括 `landing-preview/*.html` 入口）。

- [ ] **Step 4: Run landing E2E on desktop and mobile**

Run: `npx playwright test e2e/landing-page.spec.ts --config playwright.v3.config.ts`
（若测试库/状态未准备，先跑 `npm run e2e:prepare`。）
Expected: `desktop-chromium` 与 `mobile-chromium` 两个项目均 PASS，无横向溢出。

- [ ] **Step 5: 人工验收**

Run: `npm run dev`，打开 `http://127.0.0.1:5173/`：
- 斜令牌墙从上往下无缝滚动，6 列（390px 宽 3 列）；
- shader 背景柔和流动、不抢文字；
- 光标从上往下乱点 7 次，有按下 + 涟漪 + 令牌亮圈，随后浮出正确 SQL 和绿色对勾，停留约 1.8 秒后重置循环；
- 模拟 reduced motion 时静止在"正确 SQL + 绿勾"。

---

## 自检记录

- Spec 覆盖：页面结构（Task 4）、令牌墙结构/令牌/移动端列数（Task 1/3）、着色器与回退（Task 2 + Task 3 CSS 渐变底）、三段动画与循环（Task 3）、离屏/切后台暂停与 reduced motion（Task 3）、aria-hidden（Task 3）、文件清理（Task 4）、测试与 E2E（Task 4/5）均有对应任务。
- 命名一致性：`timing` 字段（`moveSeconds`、`clickSeconds`、`clickGapSeconds`、`rippleSeconds`、`convergeSeconds`、`checkHoldSeconds`、`resetSeconds`、`cursorLeadSeconds`）、`Phase` 值（`scroll`/`clicking`/`correct`/`static`）、`data-phase`、`data-testid="token-wall"` 在各任务中一致。
- 无占位符。
