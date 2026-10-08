import { useEffect, useState, type ReactNode } from 'react'
import { useAuth } from './AuthProvider'
import { AccountStatusPanel } from './AccountStatusPanel'
import { AuthForm, type AuthFormMode } from './AuthForm'

const AuthScreen = ({ children }: { readonly children: ReactNode }) => (
  <main className="auth-screen">{children}</main>
)

export const AuthPage = () => {
  const { state, actions, pending, error } = useAuth()
  const [mode, setMode] = useState<AuthFormMode>('login')
  useEffect(() => {
    // Registration may keep this page mounted while approval is pending.
    if (state.kind === 'authenticated') setMode('login')
  }, [state.kind])

  const selectMode = (nextMode: AuthFormMode) => {
    actions.clearError()
    setMode(nextMode)
  }

  if (state.kind === 'loading') {
    return <main className="auth-loading" aria-live="polite">正在恢复账号…</main>
  }

  if (state.kind === 'unavailable') {
    return <AuthScreen><section className="auth-card" aria-labelledby="auth-unavailable-heading">
      <p className="page-kicker">SQL 搭子账号</p>
      <h1 id="auth-unavailable-heading">暂时无法确认账号状态</h1>
      <p>{state.message}</p>
      {error !== null ? <p className="auth-form__server-error" role="status" aria-live="polite">{error}</p> : null}
      <div className="auth-status-panel__actions">
        <button type="button" className="pressable-button" data-tone="primary" onClick={() => { void actions.refresh().catch(() => undefined) }} disabled={pending}>重新检查</button>
        <button type="button" className="pressable-button" onClick={() => { void actions.logout().catch(() => undefined) }} disabled={pending}>退出登录</button>
      </div>
    </section></AuthScreen>
  }

  if (state.kind === 'authenticated' && state.user.status !== 'approved') {
    return <AuthScreen><section className="auth-card" aria-labelledby="auth-status-heading">
      <h1 id="auth-status-heading" className="visually-hidden">账号状态</h1>
      <AccountStatusPanel user={state.user} />
    </section></AuthScreen>
  }

  return <AuthScreen><section className="auth-card" aria-labelledby="auth-heading">
    <p className="page-kicker">SQL 搭子账号</p>
    <h1 id="auth-heading">{mode === 'login' ? '登录 SQL 搭子' : '注册 SQL 搭子'}</h1>
    <div id="auth-panel">
      <AuthForm mode={mode} />
      <div className="auth-mode-switch" aria-label="账号操作">
        <span>{mode === 'login' ? '没有账号？' : '已有账号？'}</span>
        <button
          type="button"
          className="auth-mode-switch__button"
          onClick={() => selectMode(mode === 'login' ? 'register' : 'login')}
          disabled={pending}
        >{mode === 'login' ? '注册账号' : '返回登录'}</button>
      </div>
    </div>
  </section></AuthScreen>
}
