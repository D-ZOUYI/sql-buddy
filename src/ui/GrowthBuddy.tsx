import { useState } from 'react'
import { AppIcon } from './AppIcon'
import type { AppIconName } from './AppIcon'

export type GrowthBuddyKind = 'xp' | 'gems' | 'streak' | 'freeze'
export type GrowthBuddyMotion = 'idle' | 'reward' | 'milestone' | 'shield' | 'none'

export interface GrowthBuddyProps {
  readonly kind: GrowthBuddyKind
  readonly motion?: GrowthBuddyMotion
  readonly label?: string
  readonly className?: string
}

const BUDDY_CONFIG: Record<GrowthBuddyKind, { readonly src: string; readonly fallback: AppIconName }> = {
  xp: { src: '/images/growth/xp-buddy.png', fallback: 'stats' },
  gems: { src: '/images/growth/gem-buddy.png', fallback: 'challenge' },
  streak: { src: '/images/growth/streak-buddy.png', fallback: 'complete' },
  freeze: { src: '/images/growth/freeze-buddy.png', fallback: 'shield' },
}

export const GrowthBuddy = ({ kind, motion = 'idle', label, className }: GrowthBuddyProps) => {
  const [failedSource, setFailedSource] = useState<string | null>(null)
  const config = BUDDY_CONFIG[kind]
  const imageFailed = failedSource === config.src
  const classes = ['growth-buddy', imageFailed ? 'growth-buddy--fallback' : undefined, className].filter(Boolean).join(' ')
  const isLabeled = label !== undefined

  return (
    <span
      className={classes}
      data-growth-kind={kind}
      data-growth-motion={motion}
      data-growth-fallback={imageFailed ? kind : undefined}
      role={isLabeled ? 'img' : undefined}
      aria-label={isLabeled ? label : undefined}
      aria-hidden={isLabeled ? undefined : true}
    >
      {imageFailed ? (
        <span className="growth-buddy__fallback" data-growth-fallback={kind}>
          <AppIcon name={config.fallback} />
        </span>
      ) : (
        <img
          src={config.src}
          alt=""
          width={160}
          height={160}
          loading={kind === 'xp' ? 'eager' : 'lazy'}
          onError={() => setFailedSource(config.src)}
        />
      )}
    </span>
  )
}
