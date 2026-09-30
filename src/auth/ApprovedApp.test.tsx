import { act, render, screen, waitFor } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { createInitialProgress } from '../progress/rules'
import type { ProgressEnvelope } from '../progress/remote/api'
import type { AdminApi, AdminUser } from '../admin/types'
import type { ApiTransport } from '../api/client'
import { AuthProvider, useAuth } from './AuthProvider'
import { ApprovedApp } from './ApprovedApp'
import type { AccountUser } from './types'

const future = '2099-01-01T00:00:00.000Z'

const makeAccount = (id: string, username: string): AccountUser => ({
  id,
  username,
  role: 'admin',
  status: 'approved',
  applicationReason: '管理学习站',
  rejectionReason: null,
})

const makeAdminRow = (id: string, username: string): AdminUser => ({
  ...makeAccount(id, username),
  createdAt: future,
  applicationSubmittedAt: future,
  statusUpdatedAt: future,
})

const progressEnvelope = (): ProgressEnvelope => ({
  state: createInitialProgress('2026-09-30'),
  revision: 0,
  importChoice: 'cloud',
  isInitial: true,
})

const transportStub = (request: ApiTransport['request']): ApiTransport => ({
  request,
  onAuthInvalidated: vi.fn(() => () => undefined),
})

describe('ApprovedApp identity scoping', () => {
  it('binds newly created progress transports to the current account', async () => {
    const accountA = makeAccount('account-a', '账户 A')
    const accountB = makeAccount('account-b', '账户 B')
    const seenOwners: string[] = []
    const request = vi.fn(async (path: string, init?: RequestInit) => {
      if (path !== '/api/progress') throw new Error(`unexpected path: ${path}`)
      seenOwners.push(new Headers(init?.headers).get('x-sql-buddy-user') ?? '')
      return progressEnvelope()
    })
    const transport = transportStub(request as ApiTransport['request'])
    const session = vi.fn()
      .mockResolvedValueOnce({ user: accountA, expiresAt: future })
      .mockResolvedValueOnce({ user: accountB, expiresAt: future })
    let refresh!: () => Promise<void>
    const Capture = () => {
      refresh = useAuth().actions.refresh
      return <ApprovedApp transport={transport} />
    }

    window.history.replaceState(null, '', '/#/learn')
    render(<AuthProvider client={{ session } as never} transport={transport}><Capture /></AuthProvider>)
    await screen.findByRole('heading', { name: '学习路径' })
    expect(seenOwners).toContain('account-a')

    await act(async () => { await refresh() })
    await waitFor(() => expect(seenOwners).toContain('account-b'))
    expect(seenOwners.filter((owner) => owner === 'account-a')).not.toHaveLength(0)
  })

  it('remounts the admin page when an approved administrator identity changes', async () => {
    const accountA = makeAccount('admin-a', '审核员 A')
    const accountB = makeAccount('admin-b', '审核员 B')
    const rowA = makeAdminRow('target-a', '申请人 A')
    const rowB = makeAdminRow('target-b', '申请人 B')
    let resolveFirst!: (rows: readonly AdminUser[]) => void
    let resolveSecond!: (rows: readonly AdminUser[]) => void
    const firstList = new Promise<readonly AdminUser[]>((resolve) => { resolveFirst = resolve })
    const secondList = new Promise<readonly AdminUser[]>((resolve) => { resolveSecond = resolve })
    const adminApi: AdminApi = {
      list: vi.fn().mockReturnValueOnce(firstList).mockReturnValueOnce(secondList),
      detail: vi.fn(),
      approve: vi.fn(),
      reject: vi.fn(),
      suspend: vi.fn(),
      restore: vi.fn(),
    }
    const session = vi.fn()
      .mockResolvedValueOnce({ user: accountA, expiresAt: future })
      .mockResolvedValueOnce({ user: accountB, expiresAt: future })
    const transport = transportStub(vi.fn())
    let refresh!: () => Promise<void>
    const Capture = () => {
      refresh = useAuth().actions.refresh
      return <ApprovedApp adminApi={adminApi} transport={transport} />
    }

    window.history.replaceState(null, '', '/#/admin')
    render(<AuthProvider client={{ session } as never} transport={transport}><Capture /></AuthProvider>)
    await screen.findByRole('heading', { name: '审核后台' })
    await waitFor(() => expect(adminApi.list).toHaveBeenCalledTimes(1))

    await act(async () => { await refresh() })
    await waitFor(() => expect(adminApi.list).toHaveBeenCalledTimes(2))
    resolveFirst([rowA])
    await act(async () => { await Promise.resolve() })
    expect(screen.queryByText('申请人 A')).not.toBeInTheDocument()

    resolveSecond([rowB])
    expect(await screen.findByText('申请人 B')).toBeInTheDocument()
  })
})
