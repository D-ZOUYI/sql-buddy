import { useEffect, useRef, useState, type ReactNode } from 'react'
import { ApiError, NetworkError } from '../../api/client'
import { OfflineReadOnlyBanner } from '../../ui/OfflineReadOnlyBanner'
import { ProgressProvider, type ProgressProviderResources } from '../ProgressProvider'
import { beijingDate } from '../growth/dates'
import { migrateProgress } from '../migrations'
import { PROGRESS_STORAGE_KEY } from '../storage'
import type { ProgressCoordinator } from '../transactions'
import type { ProgressState, StorageLike } from '../types'
import { isStrictProgressState, type ProgressApi, type ProgressEnvelope, type ProgressImportChoice } from './api'
import { clearCloudProgressCache, loadCloudProgressCache, saveCloudProgressCache } from './cache'
import { createRemoteProgressCoordinator, type RemoteProgressCoordinator } from './coordinator'
import { hasMeaningfulLocalProgress } from './has-local-progress'
import { ImportProgressDialog } from './ImportProgressDialog'

export type RegisterProgressCleanup = (userId: string, cleanup: () => void) => () => void
export interface RemoteProgressGateProps {
  readonly userId: string
  readonly api: ProgressApi
  readonly children: ReactNode
  readonly authOffline?: boolean
  readonly storage?: StorageLike
  readonly clock?: () => Date
  readonly registerCleanup?: RegisterProgressCleanup
  readonly verifySession?: () => Promise<void>
}
type GateState =
  | { readonly kind: 'loading' }
  | { readonly kind: 'error'; readonly message: string }
  | { readonly kind: 'import'; readonly local: ProgressState; readonly pending: boolean; readonly error: string | null }
  | { readonly kind: 'ready'; readonly resources: ProgressProviderResources; readonly key: number }
interface GateController {
  reconnect(): Promise<void>
  choose(choice: ProgressImportChoice): Promise<void>
  syncAuth(offline: boolean): void
}
const defaultClock = () => new Date()
const browserStorage = (): StorageLike | undefined => {
  try { return window.localStorage } catch { return undefined }
}
export const importProcessedKey = (userId: string) => `sql-buddy-import-processed:${userId}`
const readLocal = (storage: StorageLike | undefined, today: string): ProgressState | null => {
  try {
    const raw = storage?.getItem(PROGRESS_STORAGE_KEY)
    if (!raw) return null
    const migrated = migrateProgress(JSON.parse(raw), today)
    return migrated && isStrictProgressState(migrated.state) && hasMeaningfulLocalProgress(migrated.state) ? migrated.state : null
  } catch { return null }
}
const markProcessed = (storage: StorageLike | undefined, userId: string) => {
  try { storage?.setItem(importProcessedKey(userId), 'true') } catch { /* Cloud decision is authoritative. */ }
}
const wasProcessed = (storage: StorageLike | undefined, userId: string) => {
  try { return storage?.getItem(importProcessedKey(userId)) === 'true' } catch { return false }
}
const failureMessage = (error: unknown): string => error instanceof NetworkError
  ? '网络连接失败，请重新连接。尚未同步的操作不会获得奖励。'
  : error instanceof ApiError ? error.message : '服务器进度数据暂时无法读取，请重试。'

export const RemoteProgressGate = ({ userId, api, children, authOffline = false, storage, clock = defaultClock, registerCleanup, verifySession }: RemoteProgressGateProps) => {
  const [adapter] = useState(() => storage ?? browserStorage())
  const [state, setState] = useState<GateState>({ kind: 'loading' })
  const [reconnecting, setReconnecting] = useState(false)
  const [notice, setNotice] = useState<string | null>(null)
  const controllerRef = useRef<GateController | null>(null)
  const authOfflineRef = useRef(authOffline)
  authOfflineRef.current = authOffline
  const verifyRef = useRef(verifySession)
  verifyRef.current = verifySession

  useEffect(() => {
    let active = true
    let generation = 0
    let resourceKey = 0
    let currentCoordinator: RemoteProgressCoordinator | null = null
    let confirmed = loadCloudProgressCache(adapter, userId)
    let importLocal: ProgressState | null = null
    let choosing = false
    let connecting = false
    const valid = (ticket: number) => active && ticket === generation
    const stopCoordinator = () => { currentCoordinator?.dispose(); currentCoordinator = null }

    const install = (snapshot: ProgressState, writable: boolean) => {
      if (!active) return
      stopCoordinator()
      confirmed = snapshot
      saveCloudProgressCache(adapter, userId, snapshot, clock())
      const remote = createRemoteProgressCoordinator(api, snapshot, (saved) => {
        if (!active || remote.disposed) return
        confirmed = saved
        saveCloudProgressCache(adapter, userId, saved, clock())
      })
      currentCoordinator = remote
      const failed = (error: unknown): never => {
        if (active && !remote.disposed) {
          if (error instanceof NetworkError) offline()
          else if (typeof error === 'object' && error !== null && 'code' in error && error.code === 'progress_conflict') {
            setNotice('另一台设备更新了进度，正在刷新云端记录。请重新尝试刚才的操作。')
            void loadCloud()
          }
        }
        throw error
      }
      const coordinator: ProgressCoordinator = {
        run: (today, reduce) => remote.run(today, reduce).catch(failed),
        reset: (today) => remote.reset(today).catch(failed),
        reload: (today) => remote.reload(today).catch(failed),
      }
      setState({ kind: 'ready', key: ++resourceKey, resources: { initial: { state: snapshot, persistent: true }, coordinator, writable } })
    }
    const offline = () => {
      generation += 1
      stopCoordinator()
      const snapshot = confirmed ?? loadCloudProgressCache(adapter, userId)
      if (snapshot) install(snapshot, false)
      else setState({ kind: 'error', message: '网络连接失败，此账号尚无已同步的本机缓存。请重新连接。' })
    }
    const accept = (loaded: ProgressEnvelope) => {
      if (!active) return
      confirmed = loaded.state
      saveCloudProgressCache(adapter, userId, loaded.state, clock())
      if (authOfflineRef.current) { offline(); return }
      const local = loaded.isInitial && loaded.importChoice === null && !wasProcessed(adapter, userId)
        ? readLocal(adapter, beijingDate(clock())) : null
      if (local) {
        stopCoordinator()
        importLocal = local
        setState({ kind: 'import', local, pending: false, error: null })
      } else {
        if (loaded.importChoice !== null) markProcessed(adapter, userId)
        importLocal = null
        install(loaded.state, true)
      }
    }
    const loadCloud = async () => {
      const ticket = ++generation
      stopCoordinator()
      setState({ kind: 'loading' })
      try {
        const loaded = await api.load()
        if (valid(ticket)) accept(loaded)
      } catch (error) {
        if (!valid(ticket)) return
        if (error instanceof NetworkError) offline()
        else setState({ kind: 'error', message: failureMessage(error) })
      }
    }
    const reconnect = async () => {
      if (!active || connecting) return
      connecting = true
      setReconnecting(true)
      try {
        await verifyRef.current?.()
        if (!active) return
        if (authOfflineRef.current) offline()
        else await loadCloud()
      } catch (error) {
        if (active) {
          if (error instanceof NetworkError) offline()
          else setState({ kind: 'error', message: failureMessage(error) })
        }
      } finally {
        connecting = false
        if (active) setReconnecting(false)
      }
    }
    const choose = async (choice: ProgressImportChoice) => {
      if (!active || choosing || !importLocal || authOfflineRef.current) return
      const local = importLocal
      const ticket = generation
      choosing = true
      setState({ kind: 'import', local, pending: true, error: null })
      try {
        const loaded = await api.decideImport(choice, choice === 'local' ? local : undefined)
        if (!valid(ticket)) return
        markProcessed(adapter, userId)
        importLocal = null
        accept(loaded)
      } catch (error) {
        if (!valid(ticket)) return
        if (error instanceof ApiError && (error.code === 'import_already_decided' || error.code === 'import_requires_initial_progress' || error.code === 'progress_conflict')) {
          await loadCloud()
        } else setState({ kind: 'import', local, pending: false, error: failureMessage(error) })
      } finally { choosing = false }
    }
    controllerRef.current = { reconnect, choose, syncAuth: (isOffline) => { if (isOffline) offline(); else void loadCloud() } }
    const unregister = registerCleanup?.(userId, () => {
      active = false
      generation += 1
      stopCoordinator()
      clearCloudProgressCache(adapter, userId)
    })
    const onOnline = () => { void reconnect() }
    window.addEventListener('online', onOnline)
    if (authOfflineRef.current) offline()
    else void loadCloud()
    return () => {
      active = false
      generation += 1
      stopCoordinator()
      unregister?.()
      window.removeEventListener('online', onOnline)
      controllerRef.current = null
    }
  }, [adapter, api, clock, registerCleanup, userId])

  const previousOffline = useRef(authOffline)
  useEffect(() => {
    if (previousOffline.current === authOffline) return
    previousOffline.current = authOffline
    controllerRef.current?.syncAuth(authOffline)
  }, [authOffline])
  const retry = () => { void controllerRef.current?.reconnect() }
  if (state.kind === 'loading' || (state.kind === 'ready' && state.resources.writable && authOffline)) {
    return <main className="auth-loading" aria-live="polite">正在同步账号学习进度…</main>
  }
  if (state.kind === 'error') return <main className="auth-loading progress-connection-error"><h1>学习进度暂不可用</h1><p role="alert">{state.message}</p><button type="button" className="pressable-button" disabled={reconnecting} onClick={retry}>{reconnecting ? '正在连接…' : '重新连接'}</button></main>
  if (state.kind === 'import') return <ImportProgressDialog local={state.local} pending={state.pending} error={state.error} onChoose={(choice) => { void controllerRef.current?.choose(choice) }} />
  return <ProgressProvider key={state.key} resources={state.resources} clock={clock}>
    {!state.resources.writable && <OfflineReadOnlyBanner reconnecting={reconnecting} onReconnect={retry} />}
    {notice !== null && <p className="progress-sync-notice" role="status">{notice}</p>}
    {children}
  </ProgressProvider>
}
