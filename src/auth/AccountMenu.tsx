import { useEffect, useId, useRef, useState } from 'react'
import { useOptionalAuth } from './AuthProvider'
import type { AccountStatus } from './types'

export interface AccountMenuProps {
  readonly variant: 'desktop' | 'mobile'
}

const firstCodePoint = (value: string): string => Array.from(value)[0] ?? '?'

const statusLabels: Record<AccountStatus, string> = {
  pending: '待审核',
  approved: '已通过',
  rejected: '已驳回',
  suspended: '已停用',
}

export const AccountMenu = ({ variant }: AccountMenuProps) => {
  const auth = useOptionalAuth()
  const [loggingOut, setLoggingOut] = useState(false)
  const [panelOpen, setPanelOpen] = useState(false)
  const mountedRef = useRef(false)
  const logoutStartedRef = useRef(false)
  const rootRef = useRef<HTMLElement>(null)
  const toggleRef = useRef<HTMLButtonElement>(null)
  const panelRef = useRef<HTMLDivElement>(null)
  const panelId = `account-menu-panel-${useId().replaceAll(':', '')}`

  useEffect(() => {
    mountedRef.current = true
    return () => { mountedRef.current = false }
  }, [])

  useEffect(() => {
    if (variant !== 'mobile' || !panelOpen) return undefined
    const closeFromOutside = (event: PointerEvent) => {
      const target = event.target
      if (!(target instanceof Node) || !rootRef.current?.contains(target)) {
        setPanelOpen(false)
        toggleRef.current?.focus()
      }
    }
    const closeFromEscape = (event: globalThis.KeyboardEvent) => {
      if (event.key !== 'Escape') return
      event.preventDefault()
      setPanelOpen(false)
      toggleRef.current?.focus()
    }
    document.addEventListener('pointerdown', closeFromOutside)
    document.addEventListener('keydown', closeFromEscape)
    panelRef.current?.querySelector<HTMLElement>('a[href], button:not(:disabled)')?.focus()
    return () => {
      document.removeEventListener('pointerdown', closeFromOutside)
      document.removeEventListener('keydown', closeFromEscape)
    }
  }, [panelOpen, variant])

  if (auth === null || auth.state.kind !== 'authenticated') return null
  const { state, actions, pending, error } = auth

  const avatar = firstCodePoint(state.user.username)
  const busy = pending || loggingOut
  const handleLogout = () => {
    if (busy || logoutStartedRef.current) return
    logoutStartedRef.current = true
    if (mountedRef.current) setLoggingOut(true)
    void actions.logout().catch(() => {
      if (mountedRef.current && variant === 'mobile') setPanelOpen(true)
    }).finally(() => {
      if (mountedRef.current) setLoggingOut(false)
      logoutStartedRef.current = false
    })
  }

  const closePanel = (returnFocus: boolean) => {
    setPanelOpen(false)
    if (returnFocus) toggleRef.current?.focus()
  }

  return <section
    ref={rootRef}
    className={`account-menu account-menu--${variant}`}
    data-testid="account-menu"
    data-variant={variant}
    aria-label="账号菜单"
    onBlur={(event) => {
      if (variant !== 'mobile' || !panelOpen) return
      const nextFocus = event.relatedTarget
      if (!(nextFocus instanceof Node) || !event.currentTarget.contains(nextFocus)) setPanelOpen(false)
    }}
  >
    {variant === 'mobile' ? <>
      <button
        ref={toggleRef}
        type="button"
        className="account-menu__toggle"
        aria-controls={panelId}
        aria-expanded={panelOpen}
        aria-label={panelOpen ? '关闭账号菜单' : '打开账号菜单'}
        onClick={() => setPanelOpen((open) => !open)}
      ><span className="account-menu__avatar" role="img" aria-label={avatar}>{avatar}</span></button>
      {panelOpen ? <div ref={panelRef} id={panelId} className="account-menu__panel" role="region" aria-label="账号信息">
        <div className="account-menu__identity">
          <span className="account-menu__username">{state.user.username}</span>
        </div>
        <span className="account-menu__status" aria-label={`账号状态：${statusLabels[state.user.status]}`}>账号状态：{statusLabels[state.user.status]}</span>
        <div className="account-menu__actions">
          {state.user.role === 'admin' ? <a className="account-menu__admin-link" href="#/admin" onClick={() => closePanel(false)}>审核后台</a> : null}
          <button
            type="button"
            className="pressable-button account-menu__logout"
            onClick={handleLogout}
            disabled={busy}
            aria-busy={busy}
            aria-label={busy ? '正在退出登录' : '退出登录'}
          >{busy ? '正在退出' : '退出'}</button>
        </div>
        {error !== null ? <p className="account-menu__error" role="status" aria-live="polite">{error}</p> : null}
      </div> : null}
    </> : <>
      <div className="account-menu__identity">
        <span className="account-menu__avatar" role="img" aria-label={avatar}>{avatar}</span>
        <span className="account-menu__username">{state.user.username}</span>
      </div>
      <span className="account-menu__status" aria-label={`账号状态：${statusLabels[state.user.status]}`}>账号状态：{statusLabels[state.user.status]}</span>
      <div className="account-menu__actions">
        {state.user.role === 'admin' ? <a className="account-menu__admin-link" href="#/admin">审核后台</a> : null}
        <button
          type="button"
          className="pressable-button account-menu__logout"
          onClick={handleLogout}
          disabled={busy}
          aria-busy={busy}
          aria-label={busy ? '正在退出登录' : '退出登录'}
        >{busy ? '正在退出登录' : '退出登录'}</button>
      </div>
      {error !== null ? <p className="account-menu__error" role="status" aria-live="polite">{error}</p> : null}
    </>}
  </section>
}
