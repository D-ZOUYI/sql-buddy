import { useEffect, useRef, useState, type CSSProperties } from 'react'
import gsap from 'gsap'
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

type Phase = 'scroll' | 'clicking' | 'answer' | 'correct' | 'static'
type Tween = ReturnType<typeof gsap.fromTo>

const COPY_COUNT = 4

const motionQuery = () => (typeof window !== 'undefined' && typeof window.matchMedia === 'function'
  ? window.matchMedia('(prefers-reduced-motion: reduce)')
  : null)

const initialMotionAllowed = () => {
  const query = motionQuery()
  return query ? !query.matches : false
}

const initialPhase = (): Phase => (initialMotionAllowed() ? 'scroll' : 'static')

const nearestVisibleToken = (root: HTMLElement, px: number, py: number) => {
  const bounds = root.getBoundingClientRect()
  if (!bounds.width || !bounds.height) return null
  let best: HTMLElement | null = null
  let bestDistance = Number.POSITIVE_INFINITY
  for (const element of root.querySelectorAll<HTMLElement>('.wall-token[data-token]')) {
    const rect = element.getBoundingClientRect()
    if (!rect.width || !rect.height) continue
    const cx = rect.left + rect.width / 2
    const cy = rect.top + rect.height / 2
    if (cx < bounds.left || cx > bounds.right || cy < bounds.top || cy > bounds.bottom) continue
    const distance = Math.hypot(cx - px, cy - py)
    if (distance < bestDistance) {
      bestDistance = distance
      best = element
    }
  }
  return best
}

const pointFor = (root: HTMLElement, point: ClickPoint) => {
  const bounds = root.getBoundingClientRect()
  const token = nearestVisibleToken(
    root,
    bounds.left + bounds.width * point.x,
    bounds.top + bounds.height * point.y,
  )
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
  const tokenTweensRef = useRef<Tween[]>([])
  const [phase, setPhase] = useState<Phase>(initialPhase)
  const [motionAllowed, setMotionAllowed] = useState<boolean>(initialMotionAllowed)
  const [paused, setPaused] = useState(() => !initialMotionAllowed()
    || typeof IntersectionObserver !== 'undefined'
    || (typeof document !== 'undefined' && document.hidden))
  const [columns, setColumns] = useState(() =>
    columnsForWidth(typeof window === 'undefined' ? 1280 : window.innerWidth))

  useEffect(() => {
    const onResize = () => setColumns(columnsForWidth(window.innerWidth))
    window.addEventListener('resize', onResize)
    return () => window.removeEventListener('resize', onResize)
  }, [])

  useEffect(() => {
    const query = motionQuery()
    if (!query) return
    const onChange = () => setMotionAllowed(!query.matches)
    query.addEventListener('change', onChange)
    return () => query.removeEventListener('change', onChange)
  }, [])

  useEffect(() => {
    const root = rootRef.current
    const cursor = cursorRef.current
    const ripple = rippleRef.current
    if (!root || !cursor || !ripple) return
    if (!motionAllowed) {
      setPhase('static')
      setPaused(true)
      return
    }

    setPhase('scroll')
    let inView = typeof IntersectionObserver === 'undefined'
    const timeline = gsap.timeline({ repeat: -1, repeatRefresh: true, paused: true })
    timeline.set(cursor, { opacity: 0, scale: 1, x: 4, y: 4 })
    timeline.call(() => setPhase('scroll'), undefined, 0)
    timeline.to(cursor, { opacity: 1, duration: timing.cursorLeadSeconds }, 0.1)

    const highlightToken = (point: ClickPoint) => {
      const bounds = root.getBoundingClientRect()
      const cursorRect = cursor.getBoundingClientRect()
      const hasCursorRect = cursorRect.width > 0 || cursorRect.height > 0
      const px = hasCursorRect
        ? cursorRect.left + cursorRect.width / 2
        : bounds.left + bounds.width * point.x
      const py = hasCursorRect
        ? cursorRect.top + cursorRect.height / 2
        : bounds.top + bounds.height * point.y
      const token = nearestVisibleToken(root, px, py)
      if (!token) return
      let tween: Tween
      tween = gsap.fromTo(token, {
        scale: 0.93,
        boxShadow: '0 0 0 3px rgba(24, 104, 219, 0.55)',
      }, {
        scale: 1,
        boxShadow: '0 0 0 0 rgba(24, 104, 219, 0)',
        duration: 0.45,
        clearProps: 'transform,boxShadow',
        onComplete: () => {
          const index = tokenTweensRef.current.indexOf(tween)
          if (index >= 0) tokenTweensRef.current.splice(index, 1)
        },
      })
      tokenTweensRef.current.push(tween)
    }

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
      timeline.call(() => highlightToken(point), undefined, cursorTime)
      cursorTime += timing.clickSeconds * 2 + timing.clickGapSeconds
    })

    cursorTime += 0.2
    timeline.to(cursor, { opacity: 0, duration: timing.convergeSeconds }, cursorTime)
    const answerAt = cursorTime + timing.convergeSeconds
    timeline.call(() => setPhase('answer'), undefined, answerAt)
    const checkAt = answerAt + timing.answerDelaySeconds
    timeline.call(() => setPhase('correct'), undefined, checkAt)
    const resetAt = checkAt + timing.checkHoldSeconds
    timeline.call(() => setPhase('scroll'), undefined, resetAt)
    timeline.to({}, { duration: timing.resetSeconds + 0.05 }, resetAt)

    const sync = () => {
      const shouldPause = !inView || document.hidden
      setPaused(shouldPause)
      if (shouldPause) timeline.pause()
      else timeline.play()
    }
    const intersection = typeof IntersectionObserver === 'undefined' ? null : new IntersectionObserver(([entry]) => {
      inView = Boolean(entry?.isIntersecting)
      sync()
    })
    intersection?.observe(root)
    document.addEventListener('visibilitychange', sync)
    sync()

    return () => {
      timeline.kill()
      const tweens = tokenTweensRef.current
      tokenTweensRef.current = []
      tweens.forEach(tween => {
        const targets = tween.targets()
        tween.kill()
        targets.forEach(target => {
          if (target instanceof HTMLElement) gsap.set(target, { clearProps: 'all' })
        })
      })
      gsap.killTweensOf([cursor, ripple])
      gsap.set(cursor, { clearProps: 'all' })
      gsap.set(ripple, { clearProps: 'all' })
      intersection?.disconnect()
      document.removeEventListener('visibilitychange', sync)
    }
  }, [columns, motionAllowed])

  return <figure
    ref={rootRef}
    className="token-wall"
    data-testid="token-wall"
    data-phase={phase}
    data-paused={paused ? 'true' : 'false'}
    aria-hidden="true"
  >
    <div className="token-wall__scene">
      <div className="token-wall__wall">
        {buildColumns(wallTokens, columns).map((tokens, columnIndex) => (
          <div
            className="token-wall__column"
            key={columnIndex}
            style={{
              '--column-duration': `${10 + columnIndex * 1.5}s`,
              '--column-delay': `${-columnIndex * 2}s`,
            } as CSSProperties}
          >
            <div className="token-wall__track">
              {Array.from({ length: COPY_COUNT }, (_, copy) => tokens.map(token => (
                <span
                  key={`${copy}-${token.id}`}
                  className={`wall-token wall-token--${token.tone}`}
                  data-token={token.id}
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
    <span className="token-wall__check">
      <svg viewBox="0 0 24 24" aria-hidden="true" focusable="false">
        <path d="M5 12.5 10 17.5 19 7.5" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
    </span>
    <span className="token-wall__cursor" ref={cursorRef}>
      <span className="token-wall__pointer" />
      <span className="token-wall__ripple" ref={rippleRef} />
    </span>
  </figure>
}
