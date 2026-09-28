import type { SVGProps } from 'react'

export type AppIconName =
  | 'learn'
  | 'practice'
  | 'mistakes'
  | 'stats'
  | 'check'
  | 'error'
  | 'hint'
  | 'external'
  | 'lock'
  | 'challenge'
  | 'arrow-left'
  | 'arrow-right'
  | 'remove'
  | 'calendar'
  | 'shield'
  | 'reset'
  | 'review'
  | 'complete'

export interface AppIconProps extends Omit<SVGProps<SVGSVGElement>, 'children'> {
  readonly name: AppIconName
  readonly label?: string
}

const ICON_PATHS: Record<AppIconName, readonly string[]> = {
  learn: [
    'M4 5.5A2.5 2.5 0 0 1 6.5 3H11v17H6.5A2.5 2.5 0 0 0 4 22V5.5Z',
    'M20 5.5A2.5 2.5 0 0 0 17.5 3H13v17h4.5A2.5 2.5 0 0 1 20 22V5.5Z',
  ],
  practice: [
    'm14.5 5.5 4 4',
    'M5 19h4l10.5-10.5a2.828 2.828 0 0 0-4-4L5 15.5V19Z',
    'm13 7 4 4',
  ],
  mistakes: [
    'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18Z',
    'M12 8v5',
    'M12 17h.01',
  ],
  stats: [
    'M4 19V10',
    'M10 19V5',
    'M16 19v-7',
    'M22 19H2',
  ],
  check: ['M5 12.5 9.5 17 19 7'],
  error: [
    'm12 3 9 18H3L12 3Z',
    'M12 9v4',
    'M12 17h.01',
  ],
  hint: [
    'M8.5 14.5a6 6 0 1 1 7 0c-.8.8-1.3 1.6-1.6 2.5H10.1c-.3-.9-.8-1.7-1.6-2.5Z',
    'M10 20h4',
    'M10.5 22h3',
  ],
  external: [
    'M14 4h6v6',
    'm20 4-9 9',
    'M18 13v6a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h6',
  ],
  lock: [
    'M6 10h12v10H6V10Z',
    'M8 10V7a4 4 0 0 1 8 0v3',
    'M12 14v2',
  ],
  challenge: [
    'M8 4h8v4a4 4 0 0 1-8 0V4Z',
    'M8 6H5v1a3 3 0 0 0 3 3',
    'M16 6h3v1a3 3 0 0 1-3 3',
    'M12 12v4',
    'M9 20h6',
    'M8 20h8',
  ],
  'arrow-left': ['M19 12H5', 'm12 5-7 7 7 7'],
  'arrow-right': ['M5 12h14', 'm12 5 7 7-7 7'],
  remove: ['M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18Z', 'M8 12h8'],
  calendar: [
    'M5 5h14a1 1 0 0 1 1 1v13a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V6a1 1 0 0 1 1-1Z',
    'M8 3v4',
    'M16 3v4',
    'M4 10h16',
  ],
  shield: ['M12 3 20 6v5c0 5-3.5 8.4-8 10-4.5-1.6-8-5-8-10V6l8-3Z'],
  reset: ['M4 12a8 8 0 1 0 2.3-5.7', 'M4 5v5h5'],
  review: [
    'M3 12s3.5-6 9-6 9 6 9 6-3.5 6-9 6-9-6-9-6Z',
    'M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6Z',
  ],
  complete: [
    'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18Z',
    'M7 12l3 3 7-7',
  ],
}

export const AppIcon = ({ name, label, className, role: _role, 'aria-hidden': _ariaHidden, 'aria-label': _ariaLabel, ...svgProps }: AppIconProps) => {
  const isLabeled = label !== undefined
  const mergedClassName = ['app-icon', className].filter(Boolean).join(' ')

  return (
    <svg
      {...svgProps}
      className={mergedClassName}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={2}
      strokeLinecap="round"
      strokeLinejoin="round"
      data-icon={name}
      focusable="false"
      role={isLabeled ? 'img' : undefined}
      aria-label={isLabeled ? label : undefined}
      aria-hidden={isLabeled ? undefined : true}
    >
      {ICON_PATHS[name].map((path, index) => (
        <path key={`${name}-${index}`} d={path} />
      ))}
    </svg>
  )
}
