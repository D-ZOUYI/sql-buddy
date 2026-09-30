import { useCallback, useMemo, useRef } from 'react'
import { AuthProvider } from '../auth/AuthProvider'
import { ApprovedApp } from '../auth/ApprovedApp'
import type { AuthApi } from '../auth/api'
import { getApiTransport, type ApiTransport } from '../api/client'
import type { AdminApi } from '../admin/types'
import { LearningRouter } from './LearningRouter'
import { createProgressApi, type ProgressApi } from '../progress/remote/api'
import { clearCloudProgressCache } from '../progress/remote/cache'
import type { RegisterProgressCleanup } from '../progress/remote/RemoteProgressGate'

export { ApprovedApp, LearningRouter }

export interface AppProps {
  readonly authClient?: AuthApi
  readonly adminApi?: AdminApi
  readonly transport?: ApiTransport
  readonly progressApi?: ProgressApi
}

export const App = ({ authClient, adminApi, transport, progressApi }: AppProps = {}) => {
  const sharedTransport = transport ?? getApiTransport()
  const progressClient = useMemo(() => progressApi ?? createProgressApi(sharedTransport), [progressApi, sharedTransport])
  const cleanupRef = useRef(new Map<string, () => void>())
  const registerCleanup = useCallback<RegisterProgressCleanup>((userId, cleanup) => {
    cleanupRef.current.set(userId, cleanup)
    return () => { if (cleanupRef.current.get(userId) === cleanup) cleanupRef.current.delete(userId) }
  }, [])
  const clearSessionProgress = useCallback((userId: string) => {
    // AuthProvider invokes this before publishing a different identity. Cancel
    // in-flight results synchronously, not merely in React's unmount effect.
    cleanupRef.current.get(userId)?.()
    cleanupRef.current.delete(userId)
    try { clearCloudProgressCache(window.localStorage, userId) } catch { /* Storage may be unavailable. */ }
  }, [])
  return <AuthProvider client={authClient} transport={sharedTransport} onSessionCleared={clearSessionProgress}>
    <ApprovedApp adminApi={adminApi} transport={sharedTransport} progressApi={progressClient} registerProgressCleanup={registerCleanup} />
  </AuthProvider>
}
