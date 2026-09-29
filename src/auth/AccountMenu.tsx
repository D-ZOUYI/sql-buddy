import { useEffect, useRef, useState } from 'react'
import { useOptionalAuth } from './AuthProvider'

export interface AccountMenuProps {
  readonly variant: 'desktop' | 'mobile'
}

const firstCodePoint = (value: string): string => Array.from(value)[0] ?? '?'

export const AccountMenu = ({ variant }: AccountMenuProps) => {
  const auth = useOptionalAuth()
  const [loggingOut, setLoggingOut] = useState(false)
  const mountedRef = useRef(false)
  const logoutStartedRef = useRef(false)

  useEffect(() => {
    mountedRef.current = true
    return () => { mountedRef.current = false }
  }, [])

  if (auth === null || auth.state.kind !== 'authenticated') return null
  const { state, actions, pending, error } = auth

  const avatar = firstCodePoint(state.user.username)
  const busy = pending || loggingOut
  const handleLogout = () => {
    if (busy || logoutStartedRef.current) return
    logoutStartedRef.current = true
    if (mountedRef.current) setLoggingOut(true)
    void actions.logout().catch(() => undefined).finally(() => {
      if (mountedRef.current) setLoggingOut(false)
      logoutStartedRef.current = false
    })
  }

  return <section className={`account-menu account-menu--${variant}`} data-testid="account-menu" data-variant={variant} aria-label="账号菜单">
    <div className="account-menu__identity">
      <span className="account-menu__avatar" role="img" aria-label={avatar}>{avatar}</span>
      <span className="account-menu__username">{state.user.username}</span>
    </div>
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
  </section>
}
