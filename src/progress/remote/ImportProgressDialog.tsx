import { useEffect, useId, useRef } from 'react'
import { focusFirstDialogControl, trapDialogFocus, useBodyScrollLock } from '../../admin/dialog-focus'
import type { ProgressState } from '../types'
import type { ProgressImportChoice } from './api'

export interface ImportProgressDialogProps {
  readonly local: ProgressState
  readonly pending: boolean
  readonly error: string | null
  readonly onChoose: (choice: ProgressImportChoice) => void
}

export const ImportProgressDialog = ({ local, pending, error, onChoose }: ImportProgressDialogProps) => {
  const headingId = useId()
  const dialogRef = useRef<HTMLDivElement>(null)
  useBodyScrollLock()
  useEffect(() => {
    focusFirstDialogControl(dialogRef.current)
  }, [])
  const completed = Object.values(local.questions).filter((question) => question.completed).length
  return <div className="modal-backdrop import-progress-backdrop" onKeyDown={(event) => {
    if (event.key === 'Escape') event.preventDefault()
    trapDialogFocus(event, dialogRef.current)
  }}>
    <div ref={dialogRef} className="reset-dialog import-progress-dialog" role="dialog" aria-modal="true" aria-labelledby={headingId} tabIndex={-1}>
      <p className="page-kicker">YOUR LEARNING, YOUR CHOICE</p>
      <h2 id={headingId}>发现本机学习进度</h2>
      <p>这个账号尚未开始学习。你可以把旧版本在这台设备上的记录导入账号，或从云端进度开始。原始本机记录会保留。</p>
      <dl className="import-progress-summary"><div><dt>经验</dt><dd>{local.xp} XP</dd></div><div><dt>宝石</dt><dd>{local.gems}</dd></div><div><dt>连续学习</dt><dd>{local.streak} 天</dd></div><div><dt>完成题目</dt><dd>{completed} 题</dd></div></dl>
      {error !== null && <p role="alert" className="auth-form__server-error">{error}</p>}
      <div className="reset-dialog__actions">
        <button type="button" className="pressable-button" disabled={pending} onClick={() => onChoose('cloud')}>使用云端进度</button>
        <button type="button" className="pressable-button" data-tone="primary" disabled={pending} onClick={() => onChoose('local')}>导入本机进度</button>
      </div>
      {pending && <p role="status">正在保存你的选择…</p>}
    </div>
  </div>
}
