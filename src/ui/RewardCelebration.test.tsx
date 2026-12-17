import { render } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import type { RewardReceipt } from '../progress/growth/types'
import { RewardCelebration } from './RewardCelebration'

const receipt = (overrides: Partial<RewardReceipt> = {}): RewardReceipt => ({
  xp: 15,
  dailyGems: 10,
  milestoneGems: 0,
  streakBefore: 0,
  streakAfter: 1,
  newLearningDay: true,
  zeroXpReason: null,
  ...overrides,
})

describe('RewardCelebration', () => {
  it('shows only the rewards present in a receipt', () => {
    const { container } = render(<RewardCelebration receipt={receipt()} />)

    expect(container.querySelector('[data-reward-celebration]')).toBeInTheDocument()
    expect(container.querySelector('[data-growth-kind="xp"]')).toHaveAttribute('data-growth-motion', 'reward')
    expect(container.querySelector('[data-growth-kind="gems"]')).toHaveAttribute('data-growth-motion', 'reward')
    expect(container.querySelector('.reward-pop--xp')).toHaveClass('reward-pop')
    expect(container.querySelector('.reward-pop--gems')).toHaveClass('reward-pop')
    expect(container.querySelector('.reward-pop--streak')).not.toBeInTheDocument()
    expect(container).toHaveTextContent('+15 XP')
    expect(container).toHaveTextContent('+10 宝石')
    expect(container).not.toHaveTextContent('连续 1 天')
    expect(container.querySelectorAll('.reward-spark')).toHaveLength(3)
    expect(container.querySelector('.reward-spark--one')).toHaveClass('reward-spark')
    expect(container.querySelector('.reward-spark--two')).toHaveClass('reward-spark')
    expect(container.querySelector('.reward-spark--three')).toHaveClass('reward-spark')
  })

  it('animates the streak buddy for a milestone and aggregates milestone gems', () => {
    const { container } = render(<RewardCelebration receipt={receipt({ dailyGems: 10, milestoneGems: 20, streakAfter: 7 })} />)

    expect(container.querySelector('[data-growth-kind="streak"]')).toHaveAttribute('data-growth-motion', 'milestone')
    expect(container.querySelector('[data-growth-kind="xp"]')).toHaveAttribute('data-growth-motion', 'reward')
    expect(container.querySelector('.reward-pop--streak')).toHaveClass('reward-pop')
    expect(container).toHaveTextContent('+15 XP')
    expect(container).toHaveTextContent('+30 宝石')
    expect(container).toHaveTextContent('连续 7 天')
  })

  it('renders nothing for an empty receipt', () => {
    const { container } = render(<RewardCelebration receipt={receipt({ xp: 0, dailyGems: 0, milestoneGems: 0, newLearningDay: false })} />)

    expect(container.querySelector('[data-reward-celebration]')).not.toBeInTheDocument()
    expect(container).toBeEmptyDOMElement()
  })
})
