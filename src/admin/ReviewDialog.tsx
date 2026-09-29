import { useEffect, useRef, useState, type KeyboardEvent, type RefObject } from 'react'
import type { AdminUser } from './types'

export type ReviewAction = 'approve' | 'reject' | 'suspend' | 'restore'

export interface ReviewDialogProps {
  readonly action: ReviewAction
  readonly user: AdminUser
  readonly pending?: boolean
  readonly error?: string | null
  readonly returnFocusRef?: RefObject<HTMLElement | null>
  readonly onCancel: () => void
  readonly onConfirm: (reason?: string) => void | Promise<void>
}

const requiresReason = (action: ReviewAction): action is 'reject' | 'suspend' => action === 'reject' || action === 'suspend'

const copyFor = (action: ReviewAction): { readonly title: string; readonly confirm: string; readonly reasonLabel: string; readonly reasonError: string } => {
  if (action === 'approve') return { title: '通过申请', confirm: '确认通过', reasonLabel: '', reasonError: '' }
  if (action === 'restore') return { title: '恢复账号', confirm: '确认恢复', reasonLabel: '', reasonError: '' }
  if (action === 'reject') return { title: '驳回申请', confirm: '确认驳回', reasonLabel: '驳回理由', reasonError: '请填写驳回理由' }
  return { title: '停用账号', confirm: '确认停用', reasonLabel: '停用理由', reasonError: '请填写停用理由' }
}

const focusableSelector = 'button:not([disabled]), textarea:not([disabled]), input:not([disabled]), a[href]'

export const ReviewDialog = ({ action, user, pending = false, error = null, returnFocusRef, onCancel, onConfirm }: ReviewDialogProps) => {
  const dialogRef = useRef<HTMLDivElement>(null)
  const [reason, setReason] = useState('')
  const [reasonError, setReasonError] = useState<string | null>(null)
  const copy = copyFor(action)
  const hasReason = requiresReason(action)

  useEffect(() => {
    setReason('')
    setReasonError(null)
  }, [action, user.id])

  useEffect(() => {
    const dialog = dialogRef.current
    const focusFirst = () => {
      const target = dialog?.querySelector<HTMLElement>(hasReason ? 'textarea, button' : 'button')
      target?.focus()
    }
    focusFirst()
    return () => {
      const returnTarget = returnFocusRef?.current
      if (returnTarget?.isConnected) returnTarget.focus()
    }
  }, [hasReason, returnFocusRef])

  const handleKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (event.key === 'Escape') {
      event.preventDefault()
      if (!pending) onCancel()
      return
    }
    if (event.key !== 'Tab') return
    const elements = Array.from(dialogRef.current?.querySelectorAll<HTMLElement>(focusableSelector) ?? [])
    if (elements.length === 0) return
    const first = elements[0]
    const last = elements[elements.length - 1]
    if (event.shiftKey && document.activeElement === first) {
      event.preventDefault()
      last.focus()
    } else if (!event.shiftKey && document.activeElement === last) {
      event.preventDefault()
      first.focus()
    }
  }

  const confirm = () => {
    if (pending) return
    const trimmed = reason.trim()
    if (hasReason && Array.from(trimmed).length === 0) {
      setReasonError(copy.reasonError)
      return
    }
    if (hasReason && Array.from(trimmed).length > 500) {
      setReasonError(`${copy.reasonLabel}不能超过500字`)
      return
    }
    setReasonError(null)
    void onConfirm(hasReason ? trimmed : undefined)
  }

  return <div className="modal-backdrop admin-review-backdrop" onKeyDown={handleKeyDown}>
    <div ref={dialogRef} className="reset-dialog admin-review-dialog" role="dialog" aria-modal="true" aria-labelledby="review-dialog-heading">
      <h2 id="review-dialog-heading">{copy.title}</h2>
      <p>确定要对“{user.username}”执行{copy.title}吗？</p>
      {hasReason ? <label>
        {copy.reasonLabel}
        <textarea
          value={reason}
          onChange={(event) => { setReason(event.target.value); setReasonError(null) }}
          aria-invalid={reasonError !== null}
          aria-describedby={reasonError === null ? undefined : 'review-reason-error'}
          disabled={pending}
          autoComplete="off"
        />
      </label> : null}
      {reasonError !== null ? <p id="review-reason-error" className="auth-form__error" role="alert">{reasonError}</p> : null}
      {error !== null ? <p className="auth-form__server-error" role="alert">{error}</p> : null}
      <div className="reset-dialog__actions">
        <button type="button" className="pressable-button" onClick={onCancel} disabled={pending}>取消</button>
        <button type="button" className="pressable-button" data-tone="primary" onClick={confirm} disabled={pending} aria-busy={pending}>{pending ? '处理中…' : copy.confirm}</button>
      </div>
    </div>
  </div>
}
