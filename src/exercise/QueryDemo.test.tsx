import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it } from 'vitest'
import { course } from '../course'
import { QueryDemo } from './QueryDemo'

const question = (id = 'filter-1') => structuredClone(course.chapters.flatMap(chapter => chapter.questions).find(item => item.id === id)!)

describe('QueryDemo', () => {
  it('shows the lock message without any steps or result tables', () => {
    render(<QueryDemo question={question()} unlocked={false} />)
    const region = screen.getByRole('region', { name: '查询过程演示' })
    expect(region).toHaveTextContent('答对并保存后解锁查询演示')
    expect(within(region).queryByRole('table')).not.toBeInTheDocument()
    expect(within(region).queryByRole('button', { name: '查看查询过程' })).not.toBeInTheDocument()
    expect(region).not.toHaveTextContent('8000')
  })

  it('starts collapsed and provides a labelled expansion control', async () => {
    const user = userEvent.setup()
    render(<QueryDemo question={question()} unlocked />)
    const trigger = screen.getByRole('button', { name: '查看查询过程' })
    expect(trigger).toHaveAttribute('aria-expanded', 'false')
    expect(screen.queryByRole('table')).not.toBeInTheDocument()
    trigger.focus()
    await user.keyboard('{Enter}')
    expect(trigger).toHaveAttribute('aria-expanded', 'true')
    expect(trigger).toHaveFocus()
    expect(document.getElementById(trigger.getAttribute('aria-controls')!)).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: '读取员工记录' })).toBeInTheDocument()
  })

  it('manually navigates all steps with correct boundary states and row decisions', async () => {
    const user = userEvent.setup()
    render(<QueryDemo question={question()} unlocked />)
    await user.click(screen.getByRole('button', { name: '查看查询过程' }))
    expect(screen.getByRole('button', { name: '上一步' })).toBeDisabled()
    const next = screen.getByRole('button', { name: '下一步' })
    await user.click(next)
    expect(next).toHaveFocus()
    expect(screen.getByRole('heading', { name: '筛选符合条件的员工' })).toBeInTheDocument()
    expect(screen.getByRole('status')).toHaveTextContent('第 2 / 3 步')
    expect(screen.getByRole('columnheader', { name: '处理说明' })).toBeInTheDocument()
    expect(screen.getByRole('cell', { name: /7600.*排除/ })).toBeInTheDocument()
    const current = within(screen.getByRole('list', { name: '查询逻辑步骤' })).getByText('WHERE').closest('li')!
    expect(current).toHaveAttribute('aria-current', 'step')
    await user.click(next)
    expect(next).toBeDisabled()
    const result = screen.getByRole('table', { name: '查询结果' })
    expect(within(result).getAllByRole('cell').map(cell => cell.textContent)).toEqual(['林墨', '许言'])
    await user.click(screen.getByRole('button', { name: '上一步' }))
    expect(screen.getByRole('heading', { name: '筛选符合条件的员工' })).toBeInTheDocument()
  })

  it('restarts at the first step and closes without leaving result DOM', async () => {
    const user = userEvent.setup()
    render(<QueryDemo question={question()} unlocked />)
    await user.click(screen.getByRole('button', { name: '查看查询过程' }))
    await user.click(screen.getByRole('button', { name: '下一步' }))
    await user.click(screen.getByRole('button', { name: '重新演示' }))
    expect(screen.getByRole('status')).toHaveTextContent('第 1 / 3 步')
    await user.click(screen.getByRole('button', { name: '下一步' }))
    await user.click(screen.getByRole('button', { name: '收起查询过程' }))
    expect(screen.queryByRole('table')).not.toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: '查看查询过程' }))
    expect(screen.getByRole('status')).toHaveTextContent('第 1 / 3 步')
  })

  it('shows GROUP BY members in separate labelled tables', async () => {
    const user = userEvent.setup()
    render(<QueryDemo question={question('group-1')} unlocked />)
    await user.click(screen.getByRole('button', { name: '查看查询过程' }))
    await user.click(screen.getByRole('button', { name: '下一步' }))
    const first = screen.getByRole('table', { name: '部门 10 · 2 位员工' })
    const second = screen.getByRole('table', { name: '部门 20 · 1 位员工' })
    expect(first).toHaveTextContent('沈月')
    expect(first).toHaveTextContent('陈立')
    expect(second).toHaveTextContent('方可')
    await user.click(screen.getByRole('button', { name: '下一步' }))
    expect(screen.getByRole('columnheader', { name: 'COUNT(*)' })).toBeInTheDocument()
  })

  it('shows JOIN pair provenance and a keyboard-focusable inner scroll region', async () => {
    const user = userEvent.setup()
    render(<QueryDemo question={question('join-1')} unlocked />)
    await user.click(screen.getByRole('button', { name: '查看查询过程' }))
    expect(screen.getAllByRole('table')).toHaveLength(2)
    await user.click(screen.getByRole('button', { name: '下一步' }))
    expect(screen.getByRole('cell', { name: /客户 1.*订单 O1.*配对成功/ })).toBeInTheDocument()
    const scroller = screen.getByRole('region', { name: '客户与订单配对，可横向滚动' })
    expect(scroller).toHaveAttribute('tabindex', '0')
    expect(within(scroller).getByRole('columnheader', { name: 'orders.customer_id' })).toHaveAttribute('scope', 'col')
  })

  it('provides a visible hint for wide tables without relying on a hidden aria label', async () => {
    const user = userEvent.setup()
    render(<QueryDemo question={question('join-1')} unlocked />)
    await user.click(screen.getByRole('button', { name: '查看查询过程' }))
    await user.click(screen.getByRole('button', { name: '下一步' }))
    expect(screen.getByText('宽表可左右滑动')).toBeInTheDocument()
  })

  it('clearly labels preset data and explains logical and unordered display semantics', async () => {
    const user = userEvent.setup()
    render(<QueryDemo question={question()} unlocked />)
    await user.click(screen.getByRole('button', { name: '查看查询过程' }))
    const region = screen.getByRole('region', { name: '查询过程演示' })
    expect(region).toHaveTextContent('示例数据演示')
    expect(region).toHaveTextContent('不是 SQL 书写顺序或数据库执行计划')
    expect(region).toHaveTextContent('没有 ORDER BY')
  })

  it('hides all demo UI for lessons without a preset', () => {
    render(<QueryDemo question={question('filter-2')} unlocked />)
    expect(screen.queryByRole('region', { name: '查询过程演示' })).not.toBeInTheDocument()
  })

  it('reports an unavailable preset without throwing or showing misleading results', () => {
    render(<QueryDemo question={{ ...question(), schema: [] }} unlocked />)
    expect(screen.getByRole('region', { name: '查询过程演示' })).toHaveTextContent('演示暂时不可用')
    expect(screen.queryByRole('table')).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: '查看查询过程' })).not.toBeInTheDocument()
  })

  it('hides an open result if access is revoked and remains collapsed after unlocking again', async () => {
    const user = userEvent.setup()
    const source = question()
    const { rerender } = render(<QueryDemo question={source} unlocked />)
    await user.click(screen.getByRole('button', { name: '查看查询过程' }))
    rerender(<QueryDemo question={source} unlocked={false} />)
    expect(screen.queryByRole('table')).not.toBeInTheDocument()
    rerender(<QueryDemo question={source} unlocked />)
    expect(screen.getByRole('button', { name: '查看查询过程' })).toHaveAttribute('aria-expanded', 'false')
  })

  it('describes empty groups without fabricating a member table', async () => {
    const user = userEvent.setup()
    const source = question('group-1')
    source.schema[0].sampleRows = []
    render(<QueryDemo question={source} unlocked />)
    await user.click(screen.getByRole('button', { name: '查看查询过程' }))
    await user.click(screen.getByRole('button', { name: '下一步' }))
    expect(screen.getByText('示例数据中没有可分组的记录。')).toBeInTheDocument()
    expect(screen.queryByRole('table')).not.toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: '下一步' }))
    expect(screen.getByRole('table', { name: '查询结果' })).toHaveTextContent('没有结果行')
  })
})
