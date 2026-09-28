import { render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { AppIcon } from './AppIcon'

describe('AppIcon', () => {
  it('is decorative by default and exposes a stable icon name', () => {
    const { container } = render(<AppIcon name="learn" />)
    const icon = container.querySelector('svg')
    expect(icon).toHaveAttribute('aria-hidden', 'true')
    expect(icon).toHaveAttribute('data-icon', 'learn')
    expect(icon).toHaveAttribute('focusable', 'false')
  })

  it('can describe a meaningful standalone graphic', () => {
    render(<AppIcon name="shield" label="连续保护" />)
    expect(screen.getByRole('img', { name: '连续保护' })).toBeInTheDocument()
  })
})
