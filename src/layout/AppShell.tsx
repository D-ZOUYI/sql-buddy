import type { ReactNode } from 'react'
import { formatRoute, type AppRoute } from '../app/hash-route'
import { useProgress } from '../progress/ProgressProvider'
import { DatabaseBuddy } from '../ui/DatabaseBuddy'

const destinations: ReadonlyArray<{ readonly kind: Extract<AppRoute['kind'], 'learn' | 'practice' | 'mistakes' | 'stats'>; readonly label: string }> = [
  { kind: 'learn', label: '学习路径' }, { kind: 'practice', label: '自由练习' }, { kind: 'mistakes', label: '错题本' }, { kind: 'stats', label: '学习统计' },
]

const Navigation = ({ name, routeKind, className }: { readonly name: string; readonly routeKind: AppRoute['kind']; readonly className: string }) => (
  <nav aria-label={name} className={className} data-navigation={className}>
    {destinations.map((destination) => <a key={destination.kind} href={formatRoute({ kind: destination.kind })} aria-current={(destination.kind === 'learn' && (routeKind === 'learn' || routeKind === 'exercise' || routeKind === 'challenge')) || routeKind === destination.kind ? 'page' : undefined}>{destination.label}</a>)}
  </nav>
)

export const AppShell = ({ routeKind, children }: { readonly routeKind: AppRoute['kind']; readonly children: ReactNode }) => {
  const { state, persistenceWarning } = useProgress()
  const focusMode = routeKind === 'exercise' || routeKind === 'challenge'
  return <div className="app-shell" data-layout="query-pipeline" data-route={routeKind} data-focus-mode={focusMode || undefined}>
    <aside className="app-shell__rail">
      <div className="app-shell__brand"><DatabaseBuddy /><div><h1>SQL搭子</h1><p>把查询一块块搭起来</p></div></div>
      <Navigation name="桌面主导航" routeKind={routeKind} className="app-shell__desktop-nav" />
    </aside>
    <aside className="app-shell__status" aria-label="学习状态"><p className="app-shell__status-label">本次查询</p><span>{state.xp} XP</span><span>连续 {state.streak} 天</span>{persistenceWarning && <span role="status">进度仅保存在当前会话</span>}</aside>
    <main className="app-shell__main">{children}</main>
    <Navigation name="移动主导航" routeKind={routeKind} className="app-shell__mobile-nav" />
  </div>
}
