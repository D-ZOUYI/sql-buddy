import { render, screen, within } from '@testing-library/react'
import { expect, it } from 'vitest'
import { LandingPage } from './LandingPage'

it('shows a public exercise example and links to the existing learning app', () => {
  render(<LandingPage />)

  const example = within(screen.getByRole('figure', { name: '筛选查询示例' }))
  expect(example.getByText('WHERE')).toBeVisible()
  expect(example.getByText('2 行')).toBeVisible()
  expect(example.queryByRole('button')).not.toBeInTheDocument()
  expect(screen.getByRole('link', { name: '去网站练 SQL' })).toHaveAttribute('href', '/#/exercise/filtering/filter-1')
  expect(screen.getByRole('link', { name: '进入学习路径' })).toHaveAttribute('href', '/#/learn')
  expect(screen.getByRole('heading', { name: '从筛选练到窗口函数' })).toBeVisible()
  expect(screen.queryByText(/提交后看子句反馈|卡住的题可以在错题本里回练/)).not.toBeInTheDocument()
})
