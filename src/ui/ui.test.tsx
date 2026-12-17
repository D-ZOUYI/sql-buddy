import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { DatabaseBuddy } from './DatabaseBuddy'
import { PressableButton } from './PressableButton'
import { ProgressBar } from './ProgressBar'

describe('PressableButton', () => {
  it('renders link and button variants with tone markers', () => {
    render(<><PressableButton href="#/learn" tone="primary">主操作</PressableButton><PressableButton tone="secondary">次操作</PressableButton><PressableButton tone="danger">危险操作</PressableButton></>)
    expect(screen.getByRole('link', { name: '主操作' })).toHaveAttribute('data-tone', 'primary')
    expect(screen.getByRole('button', { name: '次操作' })).toHaveAttribute('data-tone', 'secondary')
    expect(screen.getByRole('button', { name: '危险操作' })).toHaveAttribute('data-tone', 'danger')
  })

  it('suppresses disabled link activation and uses native disabled buttons', async () => {
    const user = userEvent.setup()
    const onLinkClick = vi.fn()
    const onButtonClick = vi.fn()
    render(<><PressableButton href="#/learn" disabled onClick={onLinkClick}>禁用链接</PressableButton><PressableButton disabled onClick={onButtonClick}>禁用按钮</PressableButton></>)
    const unavailable = screen.getByRole('button', { name: '禁用链接' })
    await user.click(unavailable)
    await user.keyboard('{Enter}')
    expect(unavailable).toBeDisabled()
    expect(unavailable).toHaveAttribute('data-variant', 'link')
    expect(onLinkClick).not.toHaveBeenCalled()
    expect(screen.getByRole('button', { name: '禁用按钮' })).toBeDisabled()
    expect(onButtonClick).not.toHaveBeenCalled()
  })
})

describe('ProgressBar', () => {
  it('exposes clamped progress semantics and handles a zero total', () => {
    const { rerender } = render(<ProgressBar label="学习进度" value={9} total={3} />)
    const bar = screen.getByRole('progressbar', { name: '学习进度' })
    expect(bar).toHaveAttribute('aria-valuemin', '0')
    expect(bar).toHaveAttribute('aria-valuemax', '3')
    expect(bar).toHaveAttribute('aria-valuenow', '3')
    rerender(<ProgressBar label="学习进度" value={-1} total={0} />)
    expect(screen.getByRole('progressbar', { name: '学习进度' })).toHaveAttribute('aria-valuenow', '0')
    expect(screen.getByRole('progressbar', { name: '学习进度' })).toHaveAttribute('aria-valuemax', '0')
  })
})

describe('DatabaseBuddy', () => {
  it('is labelled when meaningful and hidden when decorative', () => {
    const { rerender } = render(<DatabaseBuddy decorative={false} label="查询进度搭子" />)
    expect(screen.getByRole('img', { name: '查询进度搭子' })).toBeInTheDocument()
    rerender(<DatabaseBuddy />)
    expect(screen.queryByRole('img')).not.toBeInTheDocument()
    expect(document.querySelector('svg')).toHaveAttribute('aria-hidden', 'true')
  })
})
