import { render, screen, within } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { FeedbackPanel } from './FeedbackPanel'
import type { SampleQueryRows } from './sample-query'

const rows = (...ids: string[]): SampleQueryRows => ({ kind: 'rows', columns: ['order_id'], rows: ids.map((id) => [id]), truncated: false })

describe('query result feedback', () => {
  it('shows the raw SQLite message as the only result on a query error', () => {
    const message = 'near "WHERE": syntax error'
    render(<FeedbackPanel correct={false} queryResult={{ kind: 'error', message }} />)

    const panel = screen.getByRole('region', { name: '答案反馈' })
    expect(within(panel).getByText(message, { exact: true })).toHaveClass('feedback-panel__error')
    expect(within(panel).getAllByRole('heading').map((heading) => heading.textContent)).toEqual(['实际运行结果'])
    expect(within(panel).queryByRole('table')).not.toBeInTheDocument()
    expect(within(panel).queryByRole('list')).not.toBeInTheDocument()
    expect(within(panel).queryByRole('button')).not.toBeInTheDocument()
  })

  it('shows the incorrect-result heading and just the two tables for a mismatch', () => {
    render(<FeedbackPanel correct={false} queryResult={{ kind: 'rows', actual: rows('A102', 'A103'), expected: rows('A102'), ordered: false }} />)

    expect(screen.getByRole('heading', { name: '查询结果不正确' })).toBeVisible()
    const actual = screen.getByRole('table', { name: '实际运行结果' })
    expect(within(actual).getByRole('row', { name: 'A103' })).toBeVisible()
    const expected = screen.getByRole('table', { name: '预期运行结果' })
    expect(within(expected).getByRole('cell', { name: 'A102' })).toBeVisible()
    expect(within(expected).queryByRole('cell', { name: 'A103' })).not.toBeInTheDocument()
    const panel = screen.getByRole('region', { name: '答案反馈' })
    expect(within(panel).getAllByRole('table')).toEqual([actual, expected])
    expect(within(panel).getAllByRole('columnheader').map((column) => column.textContent)).toEqual(['order_id', 'order_id'])
    expect(panel).not.toHaveTextContent(/多出这行|缺少这行|值不同|顺序不同/)
    expect(panel.querySelector('[data-result-difference]')).not.toBeInTheDocument()
    expect(panel.querySelector('p')).not.toBeInTheDocument()
  })

  it('shows the actual order only when an unordered result matches', () => {
    render(<FeedbackPanel correct={false} queryResult={{ kind: 'rows', actual: rows('A102', 'A104'), expected: rows('A104', 'A102'), ordered: false }} />)

    const actual = screen.getByRole('table', { name: '实际运行结果' })
    expect(within(actual).getAllByRole('cell').map((cell) => cell.textContent)).toEqual(['A102', 'A104'])
    expect(screen.queryByRole('table', { name: '预期运行结果' })).not.toBeInTheDocument()
    expect(screen.queryByRole('heading', { name: '查询结果不正确' })).not.toBeInTheDocument()
  })
})
