import { render, screen, within } from '@testing-library/react'
import { expect, it } from 'vitest'
import { LandingPage } from './LandingPage'

it('presents the token wall hero and links into the learning app', () => {
  render(<LandingPage />)

  expect(screen.getByRole('heading', { level: 1, name: '学 SQL 点着拼就会' })).toBeVisible()
  expect(screen.getByRole('link', { name: '进入学习' })).toHaveAttribute('href', '/#/learn')
  expect(screen.getByRole('link', { name: '开始练 SQL' })).toHaveAttribute('href', '/#/exercise/filtering/filter-1')

  const features = within(screen.getByRole('region', { name: '练 SQL，其实可以很简单' }))
  expect(features.getByRole('heading', { name: '点选拼 SQL，不背语法' })).toBeVisible()
  expect(features.getByRole('heading', { name: '错了有反馈，还会复习' })).toBeVisible()
  expect(features.getByRole('heading', { name: '成长看得见' })).toBeVisible()

  expect(screen.getByRole('link', { name: '开始练习' })).toHaveAttribute('href', '/#/learn')
  const wall = screen.getByTestId('token-wall')
  expect(wall).toHaveAttribute('data-phase', 'static')
  expect(wall.textContent).toContain('SELECT')
  expect(wall.textContent).toContain('FROM')
})

it('provides landmarks, section headings, and in-page navigation', () => {
  render(<LandingPage />)

  expect(screen.getByRole('link', { name: '看看练什么' })).toHaveAttribute('href', '#topics')
  expect(document.getElementById('topics')).toBeInTheDocument()
  expect(screen.getByRole('navigation', { name: '网站导航' })).toBeVisible()
  const brand = screen.getByRole('link', { name: 'SQL搭子' })
  expect(brand).toHaveAttribute('href', '#top')
  expect(brand.querySelector('.database-buddy')).not.toBeNull()

  const features = within(screen.getByRole('region', { name: '练 SQL，其实可以很简单' }))
  expect(features.getByRole('heading', { level: 2, name: '练 SQL，其实可以很简单' })).toBeVisible()
  for (const title of ['点选拼 SQL，不背语法', '错了有反馈，还会复习', '成长看得见']) {
    expect(features.getByRole('heading', { level: 3, name: title })).toBeVisible()
  }

  const cta = within(screen.getByRole('region', { name: '从第一条查询开始。' }))
  expect(cta.getByRole('heading', { level: 2, name: '从第一条查询开始。' })).toBeVisible()
})
