import { useEffect, useState } from 'react'
import { useAuth } from './AuthProvider'
import type { AccountUser } from './types'

export interface AccountStatusPanelProps {
  readonly user: AccountUser
}

const statusCopy = {
  pending: {
    heading: '账号正在审核',
    message: '提交的申请正在等待管理员审核。你可以稍后回来刷新状态，通过后会自动打开学习路径。',
  },
  suspended: {
    heading: '账号已停用',
    message: '当前账号暂时无法进入学习内容。如需恢复，请联系管理员。',
  },
} as const

export const AccountStatusPanel = ({ user }: AccountStatusPanelProps) => {
  const { state, actions, pending, error } = useAuth()
  const [reason, setReason] = useState(user.applicationReason)
  const [reasonError, setReasonError] = useState<string | null>(null)
  const [checked, setChecked] = useState(false)
  const offline = state.kind === 'authenticated' && state.offline
  const copy = user.status === 'pending' || user.status === 'suspended' ? statusCopy[user.status] : null

  useEffect(() => {
    setReason(user.applicationReason)
    setReasonError(null)
    setChecked(false)
  }, [user.applicationReason, user.id, user.status])

  const submit = () => {
    const trimmed = reason.trim()
    if (trimmed === '') {
      setReasonError('请填写申请理由')
      return
    }
    setReasonError(null)
    void actions.resubmit(trimmed).catch(() => undefined)
  }

  return <section className="auth-status-panel" data-account-status={user.status} aria-live="polite">
    <p className="page-kicker">账号状态</p>
    {copy !== null ? <>
      <h1>{copy.heading}</h1>
      <p>{copy.message}</p>
    </> : <>
      <h1>申请需要补充信息</h1>
      <p>管理员暂未通过申请，请修改申请理由后重新提交。</p>
      {user.rejectionReason !== null ? <p className="auth-status-panel__reason"><strong>驳回理由：</strong>{user.rejectionReason}</p> : null}
      <label htmlFor="auth-resubmit-reason">申请理由</label>
      <textarea
        id="auth-resubmit-reason"
        value={reason}
        onChange={(event) => {
          setReason(event.target.value)
          setReasonError(null)
        }}
        aria-invalid={reasonError !== null}
        aria-describedby={reasonError === null ? undefined : 'auth-resubmit-reason-error'}
        disabled={pending}
      />
      {reasonError !== null ? <p id="auth-resubmit-reason-error" className="auth-form__error" role="alert">{reasonError}</p> : null}
      <button type="button" className="pressable-button" data-tone="primary" onClick={submit} disabled={pending}>重新提交申请</button>
    </>}
    {error !== null ? <p role="status" aria-live="polite" className="auth-form__server-error">{error}</p> : null}
    {user.status === 'pending' && checked && !pending && error === null && <p role="status">
      {offline ? '暂时无法刷新审核状态，请检查网络后重试。' : '申请仍在审核中。'}
    </p>}
    <div className="auth-status-panel__actions">
      {user.status === 'pending' && <button type="button" className="pressable-button" data-tone="primary" disabled={pending} onClick={() => {
        setChecked(false)
        void actions.refresh().then(() => setChecked(true)).catch(() => undefined)
      }}>刷新审核状态</button>}
      <button type="button" className="pressable-button" onClick={() => { void actions.logout().catch(() => undefined) }} disabled={pending}>退出登录</button>
    </div>
  </section>
}
