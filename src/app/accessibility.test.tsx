import { fireEvent, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'
import { App } from './App'
import { createApprovedAuthClient } from './test-auth'
import { createTestProgressApi } from './test-progress'
import { DatabaseBuddy } from '../ui/DatabaseBuddy'
import { ClauseBoard } from '../exercise/ClauseBoard'
import { addToken, emptyAnswer } from '../composer/composer'
import { course } from '../course'

const globalCss = readFileSync('src/styles/global.css', 'utf8')

describe('accessible learning shell', () => {
  const renderApp = () => render(<App authClient={createApprovedAuthClient()} progressApi={createTestProgressApi()} />)

  it('moves focus into the reset confirmation dialog and returns it after cancel', async () => {
    const user = userEvent.setup()
    window.history.replaceState(null, '', '/#/stats')
    renderApp()

    const reset = await screen.findByRole('button', { name: '重置学习进度' })
    await user.click(reset)

    const dialog = screen.getByRole('dialog', { name: '确认重置学习进度' })
    expect(dialog).toContainElement(document.activeElement as HTMLElement)

    await user.click(screen.getByRole('button', { name: '取消' }))
    expect(reset).toHaveFocus()
  })

  it('closes the reset confirmation with Escape and restores the trigger focus', async () => {
    const user = userEvent.setup()
    window.history.replaceState(null, '', '/#/stats')
    renderApp()

    const reset = await screen.findByRole('button', { name: '重置学习进度' })
    await user.click(reset)
    fireEvent.keyDown(window, { key: 'Escape' })

    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(reset).toHaveFocus()
  })

  it('labels both navigation landmarks and exposes numeric course progress', async () => {
    window.history.replaceState(null, '', '/#/stats')
    renderApp()

    expect(await screen.findByRole('navigation', { name: '桌面主导航' })).toBeInTheDocument()
    expect(screen.getByRole('navigation', { name: '移动主导航' })).toBeInTheDocument()
    for (const progress of screen.getAllByRole('progressbar')) expect(progress).toHaveAttribute('aria-valuenow')
  })

  it('keeps placed token labels, delete controls, and feedback announcements accessible', async () => {
    const user = userEvent.setup()
    window.history.replaceState(null, '', '/#/exercise/filtering/filter-1')
    renderApp()

    expect(await screen.findByLabelText('答案反馈')).toHaveAttribute('aria-live', 'polite')
    const select = course.chapters[0].questions[0].tokens.find((token) => token.label === 'SELECT')!
    render(<ClauseBoard answer={addToken(emptyAnswer(), select)} feedback={null} selectedSlot={null} onReorder={() => undefined} onRemove={() => undefined} onSelectSlot={() => undefined} />)
    const token = screen.getByRole('button', { name: 'SELECT，SELECT 子句，第 1 个' })
    expect(token).toHaveAttribute('aria-pressed', 'false')
    token.focus()
    await user.keyboard('{Enter}')
    const remove = screen.getByRole('button', { name: /^删除 SELECT，/ })
    await user.tab()
    expect(remove).toHaveFocus()
    await user.keyboard('{Escape}')
    expect(token).toHaveFocus()
    expect(token).toHaveAttribute('aria-pressed', 'false')
    expect(remove).not.toBeInTheDocument()
  })

  it('exposes exactly one main landmark on exercise routes', async () => {
    window.history.replaceState(null, '', '/#/exercise/filtering/filter-1')
    renderApp()

    await screen.findByRole('heading', { name: '找出高薪员工' })
    expect(screen.getAllByRole('main')).toHaveLength(1)
  })

  it('uses visible focus, minimum target and reduced-motion CSS safeguards', () => {
    expect(globalCss).toContain('min-height: 44px')
    expect(globalCss).toContain(':focus-visible')
    expect(globalCss).toContain('@media (prefers-reduced-motion: reduce)')
  })

  it('keeps account status copy safe from narrow-screen overflow', () => {
    expect(globalCss).toContain('.auth-card, .auth-status-panel, .auth-status-panel__reason { overflow-wrap: anywhere; }')
  })

  it('keeps growth and clause motion contracts available to the shared stylesheet', () => {
    expect(globalCss).toContain('@keyframes buddy-idle')
    expect(globalCss).toContain('@keyframes buddy-reward')
    expect(globalCss).toContain('@keyframes clause-error')
    expect(globalCss).toContain('[data-growth-motion="reward"]')
    expect(globalCss).toContain('[data-error-motion="clause"]')
    expect(globalCss).toContain('animation-duration: .01ms !important')
  })

  it('keeps the approved motion timing and reduced-motion contracts', () => {
    expect(globalCss).toContain('[data-growth-motion="idle"] { animation: buddy-idle 4.8s var(--ease-standard) infinite; }')
    expect(globalCss).toContain('[data-growth-motion="shield"] { animation: buddy-shield var(--motion-milestone) var(--ease-standard) both; }')
    expect(globalCss).toContain('filter: drop-shadow(')
    expect(globalCss).toMatch(/\*, \*::before, \*::after \{\s*scroll-behavior: auto !important;\s*animation-duration: \.01ms !important;\s*animation-iteration-count: 1(?: !important)?;\s*transition-duration: \.01ms !important;/)
  })

  it('keeps app icons and their layout hooks within compact visual bounds', () => {
    expect(globalCss).toContain('.app-icon { width: 1.25rem; height: 1.25rem; flex: 0 0 auto; }')
    expect(globalCss).toContain('.app-shell__desktop-nav a, .app-shell__mobile-nav a { display: flex; align-items: center; gap: .65rem;')
    expect(globalCss).toContain('.app-shell__desktop-nav a .app-icon, .app-shell__mobile-nav a .app-icon { width: 1.35rem; height: 1.35rem; }')
    expect(globalCss).toContain('.heading-with-icon { display: flex; align-items: center; gap: .5rem; }')
    expect(globalCss).toContain('.activity-calendar__mark .app-icon { width: 1.15rem; height: 1.15rem; }')
  })

  it('keeps decorative and meaningful database buddies distinct for assistive technology', () => {
    const { rerender } = render(<DatabaseBuddy />)
    expect(document.querySelector('[data-component="database-buddy"]')).toHaveAttribute('aria-hidden', 'true')
    rerender(<DatabaseBuddy decorative={false} label="本章奖励" />)
    expect(document.querySelector('[data-component="database-buddy"]')).toHaveAttribute('role', 'img')
    expect(document.querySelector('[data-component="database-buddy"]')).toHaveAttribute('aria-label', '本章奖励')
  })
})
