import { render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import type { QuestionDifficulty } from '../course'
import { DifficultyBadge } from './DifficultyBadge'

describe('difficulty badge', () => {
  it.each<[QuestionDifficulty, string]>([
    ['intro', '入门'], ['easy', '简单'], ['medium', '中等'], ['hard', '较难'], ['expert', '困难'],
  ])('labels %s in text, not color alone', (difficulty, label) => {
    render(<DifficultyBadge id="lesson-rating" difficulty={difficulty} />)
    const badge = screen.getByText(label)
    expect(badge).toHaveAttribute('id', 'lesson-rating')
    expect(badge).toHaveAttribute('data-difficulty', difficulty)
    expect(badge).toHaveTextContent(`难度：${label}`)
  })
})
