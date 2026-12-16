import type { ReactNode } from 'react'
import { formatRoute, type AppRoute } from '../app/hash-route'
import { DatabaseBuddy } from '../ui/DatabaseBuddy'
import { AppIcon } from '../ui/AppIcon'
import type { AppIconName } from '../ui/AppIcon'
import { GrowthStatus } from '../ui/GrowthStatus'
import { AccountMenu } from '../auth/AccountMenu'

const destinations: ReadonlyArray<{ readonly kind: Extract<AppRoute['kind'], 'learn' | 'practice' | 'mistakes' | 'stats'>; readonly icon: AppIconName; readonly label: string }> = [
  { kind: 'learn', icon: 'learn', label: '学习路径' }, { kind: 'practice', icon: 'practice', label: '自由练习' }, { kind: 'mistakes', icon: 'mistakes', label: '错题本' }, { kind: 'stats', icon: 'stats', label: '学习统计' },
]

const Navigation = ({ name, routeKind, className }: { readonly name: string; readonly routeKind: AppRoute['kind']; readonly className: string }) => (
  <nav aria-label={name} className={className} data-navigation={className}>
    {destinations.map((destination) => <a key={destination.kind} href={formatRoute({ kind: destination.kind })} aria-current={(destination.kind === 'learn' && (routeKind === 'learn' || routeKind === 'exercise' || routeKind === 'challenge')) || routeKind === destination.kind ? 'page' : undefined}><AppIcon name={destination.icon} /><span>{destination.label}</span></a>)}
  </nav>
)

export const AppShell = ({ routeKind, children }: { readonly routeKind: AppRoute['kind']; readonly children: ReactNode }) => {
  const focusMode = routeKind === 'exercise' || routeKind === 'challenge'
  if (focusMode) return <div className="app-shell" data-layout="query-pipeline" data-route={routeKind} data-focus-mode>
    <header className="app-shell__focus-header">
      <div className="app-shell__focus-bar">
        <div className="app-shell__focus-brand"><DatabaseBuddy />SQL搭子</div>
        <GrowthStatus variant="compact" />
        <AccountMenu variant="mobile" />
      </div>
    </header>
    <main className="app-shell__main">{children}</main>
  </div>

  return <div className="app-shell" data-layout="query-pipeline" data-route={routeKind}>
    <aside className="app-shell__rail">
      <div className="app-shell__brand"><DatabaseBuddy /><div><h1>SQL搭子</h1><p>把查询一块块搭起来</p></div><AccountMenu variant="mobile" /></div>
      <Navigation name="桌面主导航" routeKind={routeKind} className="app-shell__desktop-nav" />
      <AccountMenu variant="desktop" />
    </aside>
    <aside className="app-shell__status"><GrowthStatus variant="desktop" /></aside>
    <main className="app-shell__main"><GrowthStatus variant="compact" />{children}</main>
    <Navigation name="移动主导航" routeKind={routeKind} className="app-shell__mobile-nav" />
  </div>
}
