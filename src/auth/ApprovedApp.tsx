import { useEffect, useMemo, useRef, useState } from 'react'
import { createProgressApi, type ProgressApi } from '../progress/remote/api'
import { RemoteProgressGate, type RegisterProgressCleanup } from '../progress/remote/RemoteProgressGate'
import { LearningRouter } from '../app/LearningRouter'
import { navigateToRoute, readHashRoute, subscribeToHashRoute, type AppRoute } from '../app/hash-route'
import { useAuth } from './AuthProvider'
import { AuthPage } from './AuthPage'
import { AccountMenu } from './AccountMenu'
import { AdminPage } from '../admin/AdminPage'
import type { AdminApi } from '../admin/types'
import { getApiTransport, type ApiTransport } from '../api/client'
import { createAccountTransport } from '../api/account-transport'

export interface ApprovedAppProps {
  readonly adminApi?: AdminApi
  readonly transport?: ApiTransport
  readonly progressApi?: ProgressApi
  readonly registerProgressCleanup?: RegisterProgressCleanup
}

const isLearningRoute = (route: AppRoute): boolean => (
  route.kind === 'learn'
  || route.kind === 'practice'
  || route.kind === 'mistakes'
  || route.kind === 'stats'
  || route.kind === 'exercise'
  || route.kind === 'challenge'
)

const isProtectedRoute = (route: AppRoute | null): route is Exclude<AppRoute, { readonly kind: 'auth' }> => (
  route !== null && route.kind !== 'auth'
)

const useCurrentHashRoute = (): AppRoute | null => {
  const [route, setRoute] = useState<AppRoute | null>(() => readHashRoute())
  useEffect(() => subscribeToHashRoute(setRoute), [])
  return route
}

export const ApprovedApp = ({ adminApi, transport, progressApi, registerProgressCleanup }: ApprovedAppProps = {}) => {
  const { state, actions } = useAuth()
  const userId = useMemo(() => state.kind === 'authenticated' ? state.user.id : null, [state.kind, state.kind === 'authenticated' ? state.user.id : null])
  const baseTransport = useMemo(() => transport ?? getApiTransport(), [transport])
  const scopedTransport = useMemo(() => userId === null ? baseTransport : createAccountTransport(baseTransport, userId), [baseTransport, userId])
  const progressClient = useMemo(() => progressApi ?? createProgressApi(scopedTransport), [progressApi, scopedTransport])
  const route = useCurrentHashRoute()
  const requestedRouteRef = useRef<AppRoute | null>(null)
  const [statusMessage, setStatusMessage] = useState<string | null>(null)

  useEffect(() => {
    if (state.kind === 'loading') return

    if (state.kind === 'authenticated' && state.user.status === 'approved') {
      if (route === null || route.kind === 'auth') {
        const requested = requestedRouteRef.current
        requestedRouteRef.current = null
        if (requested?.kind === 'admin' && state.user.role !== 'admin') {
          setStatusMessage('你没有权限访问审核后台，已返回学习路径。')
          navigateToRoute({ kind: 'learn' }, true)
        } else if (requested !== null && (isLearningRoute(requested) || requested.kind === 'admin')) {
          navigateToRoute(requested, true)
        } else {
          navigateToRoute({ kind: 'learn' }, true)
        }
        return
      }
      if (route.kind === 'admin' && state.user.role !== 'admin') {
        requestedRouteRef.current = null
        setStatusMessage('你没有权限访问审核后台，已返回学习路径。')
        navigateToRoute({ kind: 'learn' }, true)
      }
      return
    }

    if (isProtectedRoute(route)) {
      requestedRouteRef.current = route
      navigateToRoute({ kind: 'auth' }, true)
    }
  }, [route, state])

  if (state.kind === 'loading') return <main className="auth-loading" aria-live="polite">正在恢复账号…</main>
  if (state.kind === 'unavailable') return <AuthPage />
  if (state.kind === 'signed-out' || state.user.status !== 'approved') return <AuthPage />
  if (route?.kind === 'admin' && state.user.role === 'admin') return <div className="admin-route-shell">
    <header className="admin-route-shell__account" aria-label="账号入口">
      <AccountMenu variant="mobile" />
      <AccountMenu variant="desktop" />
    </header>
    <AdminPage key={state.user.id} api={adminApi} transport={scopedTransport} />
  </div>
  if (route === null || route.kind === 'auth' || route.kind === 'admin') return <main className="auth-loading" aria-live="polite">正在打开账号页面…</main>
  return <RemoteProgressGate key={state.user.id} userId={state.user.id} api={progressClient} authOffline={state.offline} registerCleanup={registerProgressCleanup} verifySession={actions.refresh}>
    <LearningRouter statusMessage={statusMessage} />
  </RemoteProgressGate>
}
