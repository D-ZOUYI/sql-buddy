import { useCallback, useEffect, useRef, useState, type KeyboardEvent, type RefObject } from 'react'
import { ApiError, getApiTransport, NetworkError, type ApiTransport } from '../api/client'
import { useAuth } from '../auth/AuthProvider'
import { ReviewDialog, type ReviewAction } from './ReviewDialog'
import { createAdminApi, type AdminApi } from './api'
import type { AdminDetail, AdminStatus, AdminUser } from './types'
import { focusFirstDialogControl, restoreDialogFocus, trapDialogFocus, useBodyScrollLock } from './dialog-focus'

export interface AdminPageProps {
  /** A test or host application may inject a complete admin client. */
  readonly api?: AdminApi
  /** Alias used by app composition code that names the dependency explicitly. */
  readonly adminApi?: AdminApi
  /** When no client is injected, this is shared with AuthProvider. */
  readonly transport?: ApiTransport
}

type FilterValue = AdminStatus | 'all'
type ListState =
  | { readonly kind: 'loading' }
  | { readonly kind: 'ready' }
  | { readonly kind: 'error'; readonly message: string }
type DetailState =
  | { readonly kind: 'loading' }
  | { readonly kind: 'ready'; readonly detail: AdminDetail }
  | { readonly kind: 'error'; readonly message: string }

interface OpenReview {
  readonly action: ReviewAction
  readonly user: AdminUser
}

type ConnectivitySource = 'list' | 'detail' | 'action'

const filterOptions: ReadonlyArray<{ readonly value: FilterValue; readonly label: string }> = [
  { value: 'pending', label: '待审核' },
  { value: 'approved', label: '已通过' },
  { value: 'rejected', label: '已驳回' },
  { value: 'suspended', label: '已停用' },
  { value: 'all', label: '全部' },
]

const statusLabels: Record<AdminStatus, string> = {
  pending: '待审核',
  approved: '已通过',
  rejected: '已驳回',
  suspended: '已停用',
}

const auditLabels: Record<string, string> = {
  applied: '提交申请',
  resubmitted: '重新提交',
  approved: '通过申请',
  rejected: '驳回申请',
  suspended: '停用账号',
  restored: '恢复账号',
}

const shortReason = (reason: string): string => {
  const points = Array.from(reason)
  return points.length > 48 ? `${points.slice(0, 48).join('')}…` : reason
}

const formatTime = (value: string): string => {
  const timestamp = Date.parse(value)
  if (!Number.isFinite(timestamp)) return value
  return new Intl.DateTimeFormat('zh-CN', { dateStyle: 'short', timeStyle: 'short' }).format(timestamp)
}

const errorMessage = (error: unknown, fallback: string): string => (
  error instanceof ApiError && error.message.trim() !== '' ? error.message : fallback
)

const matchesFilter = (user: AdminUser, filter: FilterValue): boolean => filter === 'all' || user.status === filter

const actionLabel = (action: ReviewAction): string => ({
  approve: '已通过',
  reject: '已驳回',
  suspend: '已停用',
  restore: '已恢复',
}[action])

const actionButtonLabel = (action: ReviewAction, username: string): string => ({
  approve: `通过 ${username}`,
  reject: `驳回 ${username}`,
  suspend: `停用 ${username}`,
  restore: `恢复 ${username}`,
}[action])

const AdminDetailDialog = ({
  state,
  onClose,
  onRetry,
  returnFocusRef,
  fallbackFocusRef,
}: {
  readonly state: DetailState
  readonly onClose: () => void
  readonly onRetry: () => void
  readonly returnFocusRef: RefObject<HTMLElement | null>
  readonly fallbackFocusRef: RefObject<HTMLElement | null>
}) => {
  const dialogRef = useRef<HTMLDivElement>(null)
  useBodyScrollLock()

  useEffect(() => {
    focusFirstDialogControl(dialogRef.current, 'button')
  }, [state.kind])

  useEffect(() => {
    return () => {
      restoreDialogFocus(returnFocusRef, fallbackFocusRef)
    }
  }, [fallbackFocusRef, returnFocusRef])

  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (event.key === 'Escape') {
      event.preventDefault()
      onClose()
      return
    }
    trapDialogFocus(event, dialogRef.current)
  }

  return <div className="modal-backdrop admin-detail-backdrop" onKeyDown={onKeyDown}>
    <div ref={dialogRef} className="reset-dialog admin-detail-dialog" role="dialog" aria-modal="true" aria-labelledby="admin-detail-heading" tabIndex={-1}>
      <div className="admin-detail-dialog__header">
        <h2 id="admin-detail-heading">{state.kind === 'ready' ? `${state.detail.user.username}详情` : '账号详情'}</h2>
        <button type="button" className="pressable-button" onClick={onClose}>关闭详情</button>
      </div>
      {state.kind === 'loading' ? <p role="status" aria-live="polite">正在加载账号详情…</p> : null}
      {state.kind === 'error' ? <>
        <p role="alert">详情暂时无法加载：{state.message}</p>
        <button type="button" className="pressable-button" onClick={onRetry}>重试</button>
      </> : null}
      {state.kind === 'ready' ? <>
        <dl className="admin-detail-dialog__summary">
          <div><dt>当前状态</dt><dd>{statusLabels[state.detail.user.status]}</dd></div>
          <div><dt>申请理由</dt><dd>{state.detail.user.applicationReason}</dd></div>
          {state.detail.user.rejectionReason !== null ? <div><dt>当前处理理由</dt><dd>{state.detail.user.rejectionReason}</dd></div> : null}
        </dl>
        <h3>审核历史</h3>
        {state.detail.audit.length === 0 ? <p>暂无审核记录</p> : <ol className="admin-detail-dialog__audit">
          {state.detail.audit.map((entry) => <li key={entry.id}>
            <strong>{entry.action}</strong>（{auditLabels[entry.action] ?? entry.action}）
            <time dateTime={entry.createdAt}>{formatTime(entry.createdAt)}</time>
            {entry.reason !== null ? <span>：{entry.reason}</span> : null}
          </li>)}
        </ol>}
      </> : null}
    </div>
  </div>
}

export const AdminPage = ({ api, adminApi, transport }: AdminPageProps) => {
  const { state: authState } = useAuth()
  const injectedApi = api ?? adminApi
  const apiRef = useRef<AdminApi | null>(null)
  if (apiRef.current === null) apiRef.current = injectedApi ?? createAdminApi(transport ?? getApiTransport())
  const client = apiRef.current
  const authorized = authState.kind === 'authenticated' && authState.user.role === 'admin' && authState.user.status === 'approved'
  const offline = authState.kind === 'authenticated' && authState.offline
  const [localOffline, setLocalOffline] = useState(false)
  const [recoveryKey, setRecoveryKey] = useState(0)
  const readOnly = offline || localOffline
  const [filter, setFilter] = useState<FilterValue>('pending')
  const [reloadKey, setReloadKey] = useState(0)
  const [rows, setRows] = useState<readonly AdminUser[]>([])
  const [listState, setListState] = useState<ListState>({ kind: 'loading' })
  const [announcement, setAnnouncement] = useState('')
  const [review, setReview] = useState<OpenReview | null>(null)
  const [actionPendingKey, setActionPendingKey] = useState<string | null>(null)
  const [actionError, setActionError] = useState<string | null>(null)
  const [detailId, setDetailId] = useState<string | null>(null)
  const [detailState, setDetailState] = useState<DetailState>({ kind: 'loading' })
  const [detailReloadKey, setDetailReloadKey] = useState(0)
  const mountedRef = useRef(false)
  const listRequestRef = useRef(0)
  const actionKeyRef = useRef<string | null>(null)
  const detailRequestRef = useRef(0)
  const detailTriggerRef = useRef<HTMLElement | null>(null)
  const reviewTriggerRef = useRef<HTMLElement | null>(null)
  const headingRef = useRef<HTMLHeadingElement>(null)
  const connectivityFailuresRef = useRef(new Set<ConnectivitySource>())
  const localOfflineRef = useRef(false)
  const previousAuthOfflineRef = useRef(offline)

  useEffect(() => {
    mountedRef.current = true
    return () => { mountedRef.current = false }
  }, [])

  const markConnectivityFailure = useCallback((source: ConnectivitySource) => {
    connectivityFailuresRef.current.add(source)
    localOfflineRef.current = true
    setLocalOffline(true)
    setAnnouncement('离线只读：网络连接失败，恢复连接后请重试。')
  }, [])

  const markConnectivitySuccess = useCallback((source: ConnectivitySource) => {
    const hadConnectivityFailure = connectivityFailuresRef.current.size > 0
    connectivityFailuresRef.current.delete(source)
    if (source === 'list') connectivityFailuresRef.current.delete('action')
    const nextOffline = connectivityFailuresRef.current.size > 0
    localOfflineRef.current = nextOffline
    setLocalOffline(nextOffline)
    if (!nextOffline && hadConnectivityFailure) setAnnouncement('')
  }, [])

  useEffect(() => {
    if (typeof window === 'undefined') return undefined
    const recover = () => {
      if (localOfflineRef.current) setRecoveryKey((value) => value + 1)
    }
    window.addEventListener('online', recover)
    return () => window.removeEventListener('online', recover)
  }, [])

  useEffect(() => {
    const wasOffline = previousAuthOfflineRef.current
    previousAuthOfflineRef.current = offline
    if (wasOffline && !offline && localOfflineRef.current) setRecoveryKey((value) => value + 1)
  }, [offline])

  useEffect(() => {
    if (!authorized) return undefined
    const requestId = ++listRequestRef.current
    setListState({ kind: 'loading' })
    const requestedFilter = filter === 'all' ? undefined : filter
    void client.list(requestedFilter).then((nextRows) => {
      if (!mountedRef.current || requestId !== listRequestRef.current) return
      setRows(nextRows)
      setListState({ kind: 'ready' })
      markConnectivitySuccess('list')
    }).catch((error: unknown) => {
      if (!mountedRef.current || requestId !== listRequestRef.current) return
      if (error instanceof NetworkError) markConnectivityFailure('list')
      setListState({ kind: 'error', message: errorMessage(error, '审核列表暂时无法加载') })
    })
    return undefined
  }, [authorized, client, filter, markConnectivityFailure, markConnectivitySuccess, offline, recoveryKey, reloadKey])

  useEffect(() => {
    if (!authorized || detailId === null) return undefined
    const requestId = ++detailRequestRef.current
    setDetailState({ kind: 'loading' })
    const requestedId = detailId
    void client.detail(requestedId).then((detail) => {
      if (!mountedRef.current || requestId !== detailRequestRef.current || detailId !== requestedId || detail.user.id !== requestedId) return
      setDetailState({ kind: 'ready', detail })
      markConnectivitySuccess('detail')
    }).catch((error: unknown) => {
      if (!mountedRef.current || requestId !== detailRequestRef.current || detailId !== requestedId) return
      if (error instanceof NetworkError) markConnectivityFailure('detail')
      setDetailState({ kind: 'error', message: errorMessage(error, '详情暂时无法加载') })
    })
    return undefined
  }, [authorized, client, detailId, detailReloadKey, markConnectivityFailure, markConnectivitySuccess, recoveryKey])

  const openDetail = useCallback((userId: string, trigger: HTMLElement) => {
    if (!authorized) return
    detailTriggerRef.current = trigger
    setDetailId(userId)
  }, [authorized])

  const closeDetail = useCallback(() => {
    detailRequestRef.current += 1
    setDetailId(null)
    setDetailState({ kind: 'loading' })
  }, [])

  const openReview = (action: ReviewAction, user: AdminUser, trigger: HTMLElement) => {
    if (actionKeyRef.current !== null || readOnly) return
    reviewTriggerRef.current = trigger
    setActionError(null)
    setReview({ action, user })
  }

  const closeReview = () => {
    if (actionPendingKey !== null) return
    setReview(null)
    setActionError(null)
  }

  const performAction = async (current: OpenReview, reason: string | undefined): Promise<AdminUser> => {
    if (current.action === 'approve') return client.approve(current.user.id)
    if (current.action === 'reject') return client.reject(current.user.id, reason ?? '')
    if (current.action === 'suspend') return client.suspend(current.user.id, reason ?? '')
    return client.restore(current.user.id)
  }

  const confirmReview = async (reason?: string) => {
    const current = review
    if (current === null || readOnly) return
    const key = `${current.action}:${current.user.id}`
    if (actionKeyRef.current !== null) return
    actionKeyRef.current = key
    const requestListId = listRequestRef.current
    if (mountedRef.current) {
      setActionPendingKey(key)
      setActionError(null)
    }
    try {
      const updated = await performAction(current, reason)
      if (!mountedRef.current) return
      if (requestListId !== listRequestRef.current) {
        setReview(null)
        return
      }
      setRows((previous) => previous.flatMap((row) => {
        if (row.id !== updated.id) return [row]
        return matchesFilter(updated, filter) ? [updated] : []
      }))
      setReview(null)
      setAnnouncement(`${actionLabel(current.action)}${updated.username}`)
    } catch (error: unknown) {
      if (!mountedRef.current) return
      if (error instanceof ApiError && error.code === 'invalid_status_transition') {
        setReview(null)
        setActionError(null)
        setAnnouncement('账号状态已变化，已刷新审核数据，请重新检查。')
        setReloadKey((value) => value + 1)
        if (detailId === current.user.id) setDetailReloadKey((value) => value + 1)
      } else {
        if (error instanceof NetworkError) markConnectivityFailure('action')
        setActionError(errorMessage(error, '操作暂时无法完成'))
      }
    } finally {
      if (mountedRef.current) setActionPendingKey(null)
      if (actionKeyRef.current === key) actionKeyRef.current = null
    }
  }

  const retryList = () => setReloadKey((value) => value + 1)

  if (!authorized) return null

  return <main className="admin-page" data-page="admin" aria-labelledby="admin-page-heading">
    <header className="admin-page__header">
      <div>
        <p className="page-kicker">账号管理</p>
        <h1 id="admin-page-heading" ref={headingRef} tabIndex={-1}>审核后台</h1>
        <p>查看申请、记录审核理由并维护账号状态。</p>
      </div>
      <a className="pressable-button" href="#/learn">返回学习路径</a>
    </header>

    <div className="admin-page__filters" role="group" aria-label="状态筛选">
      {filterOptions.map((option) => <button
        key={option.value}
        type="button"
        className="pressable-button"
        aria-pressed={filter === option.value}
        data-tone={filter === option.value ? 'primary' : undefined}
        onClick={() => setFilter(option.value)}
        disabled={actionPendingKey !== null || readOnly}
      >{option.label}</button>)}
    </div>

    {announcement !== '' ? <p className="admin-page__announcement" role="status" aria-live="polite">{announcement}</p> : null}
    {readOnly ? <p className="admin-page__offline" role="status" aria-live="polite" aria-label="离线只读">离线只读：当前仅可查看审核列表。</p> : null}
    {listState.kind === 'loading' ? <p className="admin-page__loading" role="status" aria-live="polite">正在加载审核列表…</p> : null}
    {listState.kind === 'error' ? <section className="admin-page__error" role="alert">
      <p>审核列表暂时无法加载：{listState.message}</p>
      <button type="button" className="pressable-button" onClick={retryList}>重试</button>
    </section> : null}
    {listState.kind === 'ready' && rows.length === 0 ? <p className="admin-page__empty" role="status">当前筛选没有账号。</p> : null}
    {listState.kind === 'ready' && rows.length > 0 ? <div className="admin-table-scroll">
      <table className="admin-table" aria-label="账号审核列表">
        <caption>账号审核列表</caption>
        <thead><tr><th scope="col">用户名</th><th scope="col">提交时间</th><th scope="col">申请理由</th><th scope="col">状态</th><th scope="col">操作</th></tr></thead>
        <tbody>{rows.map((row) => {
          const busy = actionPendingKey !== null
          const actions: ReviewAction[] = row.status === 'pending' ? ['approve', 'reject'] : row.status === 'approved' ? ['suspend'] : row.status === 'suspended' ? ['restore'] : []
          return <tr key={row.id}>
            <th scope="row"><button type="button" className="admin-table__username" onClick={(event) => openDetail(row.id, event.currentTarget)} aria-label={`查看${row.username}详情`}>{row.username}</button></th>
            <td><time dateTime={row.applicationSubmittedAt}>{formatTime(row.applicationSubmittedAt)}</time></td>
            <td title={row.applicationReason}>{shortReason(row.applicationReason)}</td>
            <td>{statusLabels[row.status]}</td>
            <td><div className="admin-table__actions">{actions.map((action) => <button
              key={action}
              type="button"
              className="pressable-button"
              data-tone={action === 'reject' || action === 'suspend' ? 'danger' : 'primary'}
              onClick={(event) => openReview(action, row, event.currentTarget)}
              disabled={busy || readOnly}
            >{actionButtonLabel(action, row.username)}</button>)}</div></td>
          </tr>
        })}</tbody>
      </table>
    </div> : null}

    {review !== null ? <ReviewDialog
      key={`${review.action}:${review.user.id}`}
      action={review.action}
      user={review.user}
      pending={actionPendingKey !== null}
      error={actionError}
      returnFocusRef={reviewTriggerRef}
      fallbackFocusRef={headingRef}
      onCancel={closeReview}
      onConfirm={confirmReview}
    /> : null}
    {detailId !== null ? <AdminDetailDialog state={detailState} onClose={closeDetail} onRetry={() => setDetailReloadKey((value) => value + 1)} returnFocusRef={detailTriggerRef} fallbackFocusRef={headingRef} /> : null}
  </main>
}
