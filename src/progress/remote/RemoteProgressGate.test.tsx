import { act, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { ApiError, NetworkError } from '../../api/client'
import { useProgress } from '../ProgressProvider'
import { createInitialProgress, submitProgress } from '../rules'
import { PROGRESS_STORAGE_KEY } from '../storage'
import type { ProgressState } from '../types'
import { ProgressProtocolError, type ProgressApi, type ProgressEnvelope } from './api'
import { cloudProgressCacheKey, saveCloudProgressCache } from './cache'
import { RemoteProgressGate, importProcessedKey } from './RemoteProgressGate'

const clock = () => new Date('2026-09-30T04:00:00Z')
const initial = () => createInitialProgress('2026-09-30')
const learned = () => submitProgress(initial(), { questionId: 'filter-1', correct: true, localDate: '2026-09-30' }).state
const envelope = (state: ProgressState, importChoice: 'local' | 'cloud' | null = null): ProgressEnvelope => ({
  state, revision: state.revision, importChoice, isInitial: state.revision === 0,
})
const apiFor = (state = initial()): ProgressApi => ({
  load: vi.fn(async () => envelope(state)),
  save: vi.fn(async (_revision, next) => envelope(next)),
  reset: vi.fn(async (revision) => envelope({ ...initial(), revision: revision + 1 })),
  decideImport: vi.fn(async (choice, next) => envelope({ ...(next ?? state), revision: 1 }, choice)),
})
const Probe = () => {
  const { state, actions, readOnly } = useProgress()
  return <div><output aria-label="经验">{state.xp}</output>
    <button disabled={readOnly} onClick={() => { void actions.submit('filter-1', true).catch(() => undefined) }}>检查答案</button>
  </div>
}
const renderGate = (api: ProgressApi, extras: Partial<React.ComponentProps<typeof RemoteProgressGate>> = {}) => render(
  <RemoteProgressGate userId="account-a" api={api} clock={clock} storage={window.localStorage} {...extras}><Probe /></RemoteProgressGate>,
)

describe('RemoteProgressGate', () => {
  it('loads cloud progress without treating generic local progress as the account snapshot', async () => {
    window.localStorage.setItem(PROGRESS_STORAGE_KEY, JSON.stringify(learned()))
    renderGate(apiFor({ ...initial(), revision: 3 }))
    expect(await screen.findByLabelText('经验')).toHaveTextContent('0')
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })

  it('remounts stable provider resources when the account API dependency is replaced', async () => {
    const firstApi = apiFor({ ...learned(), revision: 2 })
    const view = renderGate(firstApi)
    expect(await screen.findByLabelText('经验')).toHaveTextContent('15')
    const nextApi = apiFor({ ...initial(), revision: 3 })
    view.rerender(<RemoteProgressGate userId="account-a" api={nextApi} clock={clock} storage={window.localStorage}><Probe /></RemoteProgressGate>)
    await waitFor(() => expect(screen.getByLabelText('经验')).toHaveTextContent('0'))
    await userEvent.click(screen.getByRole('button', { name: '检查答案' }))
    expect(nextApi.save).toHaveBeenCalledTimes(1)
  })

  it.each(['local', 'cloud'] as const)('requires explicit %s import choice and preserves the old snapshot', async (choice) => {
    const raw = JSON.stringify(learned())
    window.localStorage.setItem(PROGRESS_STORAGE_KEY, raw)
    const api = apiFor()
    renderGate(api)
    const dialog = await screen.findByRole('dialog', { name: '发现本机学习进度' })
    expect(dialog).toHaveTextContent('15 XP')
    expect(screen.queryByLabelText('经验')).not.toBeInTheDocument()
    await userEvent.keyboard('{Escape}')
    expect(dialog).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: choice === 'local' ? '导入本机进度' : '使用云端进度' }))
    expect(await screen.findByLabelText('经验')).toHaveTextContent(choice === 'local' ? '15' : '0')
    expect(window.localStorage.getItem(PROGRESS_STORAGE_KEY)).toBe(raw)
    expect(window.localStorage.getItem(importProcessedKey('account-a'))).toBe('true')
  })

  it('leaves the import choice pending when saving it fails', async () => {
    window.localStorage.setItem(PROGRESS_STORAGE_KEY, JSON.stringify(learned()))
    const api = apiFor()
    vi.mocked(api.decideImport).mockRejectedValue(new NetworkError())
    renderGate(api)
    await screen.findByRole('dialog')
    await userEvent.click(screen.getByRole('button', { name: '导入本机进度' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('网络')
    expect(window.localStorage.getItem(importProcessedKey('account-a'))).toBeNull()
    expect(screen.queryByLabelText('经验')).not.toBeInTheDocument()
  })

  it.each(['import_already_decided', 'import_requires_initial_progress', 'progress_conflict'])('reloads authoritative progress when importing races with %s', async (code) => {
    window.localStorage.setItem(PROGRESS_STORAGE_KEY, JSON.stringify(learned()))
    const api = apiFor()
    vi.mocked(api.load).mockResolvedValueOnce(envelope(initial())).mockResolvedValueOnce(envelope({ ...initial(), revision: 1 }, 'cloud'))
    vi.mocked(api.decideImport).mockRejectedValue(new ApiError(409, code, code))
    renderGate(api)
    await screen.findByRole('dialog')
    await userEvent.click(screen.getByRole('button', { name: '导入本机进度' }))
    expect(await screen.findByLabelText('经验')).toHaveTextContent('0')
    expect(api.load).toHaveBeenCalledTimes(2)
    expect(window.localStorage.getItem(importProcessedKey('account-a'))).toBe('true')
  })

  it('uses only the matching account cache in network read-only mode', async () => {
    saveCloudProgressCache(window.localStorage, 'account-a', learned(), clock())
    const api = apiFor()
    vi.mocked(api.load).mockRejectedValue(new NetworkError())
    renderGate(api)
    expect(await screen.findByRole('status', { name: '离线只读' })).toHaveTextContent('离线只读')
    expect(screen.getByLabelText('经验')).toHaveTextContent('15')
    expect(screen.getByRole('button', { name: '检查答案' })).toBeDisabled()
    expect(api.save).not.toHaveBeenCalled()
  })

  it('does not mount learning from another account cache or malformed protocol responses', async () => {
    saveCloudProgressCache(window.localStorage, 'account-b', learned(), clock())
    const api = apiFor()
    vi.mocked(api.load).mockRejectedValue(new NetworkError())
    const view = renderGate(api)
    await screen.findByRole('button', { name: '重新连接' })
    expect(screen.queryByLabelText('经验')).not.toBeInTheDocument()
    view.unmount()
    saveCloudProgressCache(window.localStorage, 'account-a', learned(), clock())
    vi.mocked(api.load).mockRejectedValue(new ProgressProtocolError('invalid_progress_response'))
    renderGate(api)
    expect(await screen.findByRole('alert')).toHaveTextContent('数据')
    expect(screen.queryByLabelText('经验')).not.toBeInTheDocument()
  })

  it('does not request cloud progress while auth remains offline', async () => {
    saveCloudProgressCache(window.localStorage, 'account-a', learned(), clock())
    const api = apiFor()
    renderGate(api, { authOffline: true })
    expect(await screen.findByRole('button', { name: '检查答案' })).toBeDisabled()
    expect(api.load).not.toHaveBeenCalled()
  })

  it('switches a failed online write to the last confirmed read-only snapshot', async () => {
    const api = apiFor()
    vi.mocked(api.save).mockRejectedValue(new NetworkError())
    renderGate(api)
    await screen.findByLabelText('经验')
    await userEvent.click(screen.getByRole('button', { name: '检查答案' }))
    expect(await screen.findByRole('status', { name: '离线只读' })).toHaveTextContent('离线只读')
    expect(screen.getByLabelText('经验')).toHaveTextContent('0')
    expect(screen.getByRole('button', { name: '检查答案' })).toBeDisabled()
    expect(JSON.parse(window.localStorage.getItem(cloudProgressCacheKey('account-a'))!).state.xp).toBe(0)
  })

  it('reloads authoritative progress and shows retry guidance after a repeated conflict', async () => {
    const api = apiFor()
    vi.mocked(api.save).mockRejectedValue(new ApiError(409, 'progress_conflict', 'progress_conflict'))
    vi.mocked(api.load).mockResolvedValueOnce(envelope(initial())).mockResolvedValueOnce(envelope(initial()))
      .mockResolvedValueOnce(envelope({ ...learned(), revision: 4 }))
    renderGate(api)
    await screen.findByLabelText('经验')
    await userEvent.click(screen.getByRole('button', { name: '检查答案' }))
    expect(await screen.findByText(/另一台设备更新了进度/)).toBeInTheDocument()
    expect(await screen.findByLabelText('经验')).toHaveTextContent('15')
    expect(api.save).toHaveBeenCalledTimes(2)
    expect(api.load).toHaveBeenCalledTimes(3)
  })

  it('requires successful cloud reload before reconnecting to writable progress', async () => {
    saveCloudProgressCache(window.localStorage, 'account-a', learned(), clock())
    const api = apiFor()
    vi.mocked(api.load).mockRejectedValueOnce(new NetworkError()).mockResolvedValueOnce(envelope(initial()))
    renderGate(api)
    await screen.findByRole('status', { name: '离线只读' })
    act(() => window.dispatchEvent(new Event('online')))
    await waitFor(() => expect(screen.getByRole('button', { name: '检查答案' })).toBeEnabled())
    expect(screen.getByLabelText('经验')).toHaveTextContent('0')
  })

  it('synchronously cancels old-account work and clears its cache on session cleanup', async () => {
    let cleanup: (() => void) | undefined
    let accept: ((value: ProgressEnvelope) => void) | undefined
    const api = apiFor()
    vi.mocked(api.save).mockImplementation(() => new Promise((resolve) => { accept = resolve }))
    const view = renderGate(api, { registerCleanup: (_id, callback) => { cleanup = callback; return () => undefined } })
    await screen.findByLabelText('经验')
    await userEvent.click(screen.getByRole('button', { name: '检查答案' }))
    await waitFor(() => expect(accept).toBeDefined())
    act(() => cleanup!())
    view.unmount()
    await act(async () => { accept!(envelope({ ...learned(), revision: 1 })) })
    expect(window.localStorage.getItem(cloudProgressCacheKey('account-a'))).toBeNull()
  })
})
