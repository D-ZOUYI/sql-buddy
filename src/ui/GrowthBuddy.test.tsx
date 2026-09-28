import { fireEvent, render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { GrowthBuddy } from './GrowthBuddy'

const buddyCases = [
  { kind: 'xp', src: '/images/growth/xp-buddy.png', fallback: 'stats' },
  { kind: 'gems', src: '/images/growth/gem-buddy.png', fallback: 'challenge' },
  { kind: 'streak', src: '/images/growth/streak-buddy.png', fallback: 'complete' },
  { kind: 'freeze', src: '/images/growth/freeze-buddy.png', fallback: 'shield' },
] as const

describe('GrowthBuddy', () => {
  it.each(buddyCases)('maps $kind to its image and fallback', ({ kind, src }) => {
    const { container } = render(<GrowthBuddy kind={kind} motion="reward" />)

    const wrapper = container.querySelector(`[data-growth-kind="${kind}"]`)
    const image = wrapper?.querySelector('img')
    expect(wrapper).toHaveAttribute('data-growth-motion', 'reward')
    expect(image).toHaveAttribute('src', src)
    expect(image).toHaveAttribute('alt', '')
    expect(image).toHaveAttribute('width', '160')
    expect(image).toHaveAttribute('height', '160')
    expect(image).toHaveAttribute('loading', kind === 'xp' ? 'eager' : 'lazy')
  })

  it('defaults to idle motion', () => {
    const { container } = render(<GrowthBuddy kind="xp" />)

    expect(container.querySelector('[data-growth-kind="xp"]')).toHaveAttribute('data-growth-motion', 'idle')
  })

  it.each(buddyCases)('uses the matching AppIcon when the $kind image fails to load', ({ kind, fallback }) => {
    const { container } = render(<GrowthBuddy kind={kind} />)
    const image = container.querySelector('img')

    expect(image).not.toBeNull()
    fireEvent.error(image as HTMLImageElement)

    const fallbackWrapper = container.querySelector(`[data-growth-fallback="${kind}"]`)
    expect(fallbackWrapper).toBeInTheDocument()
    expect(fallbackWrapper).toHaveClass('growth-buddy--fallback')
    expect(container.querySelector(`[data-icon="${fallback}"]`)).toBeInTheDocument()
    expect(container.querySelector('img')).not.toBeInTheDocument()
  })

  it('attempts the new image after a failed buddy changes kind', () => {
    const { container, rerender } = render(<GrowthBuddy kind="xp" />)
    const firstImage = container.querySelector('img')

    expect(firstImage).not.toBeNull()
    fireEvent.error(firstImage as HTMLImageElement)
    expect(container.querySelector('[data-growth-fallback="xp"]')).toBeInTheDocument()

    rerender(<GrowthBuddy kind="gems" />)

    expect(container.querySelector('img')).toHaveAttribute('src', '/images/growth/gem-buddy.png')
    expect(container.querySelector('[data-growth-fallback="gems"]')).not.toBeInTheDocument()
  })

  it('exposes a meaningful label without hiding the buddy from assistive technology', () => {
    render(<GrowthBuddy kind="freeze" label="连续保护" />)

    const buddy = screen.getByRole('img', { name: '连续保护' })
    expect(buddy).toHaveAttribute('data-growth-kind', 'freeze')
    expect(buddy).not.toHaveAttribute('aria-hidden')
  })

  it('is decorative when no label is provided', () => {
    const { container } = render(<GrowthBuddy kind="streak" />)

    const buddy = container.querySelector('[data-growth-kind="streak"]')
    expect(buddy).toHaveAttribute('aria-hidden', 'true')
    expect(buddy).not.toHaveAttribute('role')
  })
})
