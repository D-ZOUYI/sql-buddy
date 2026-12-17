# SQL Growth Icons and Motion Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add four Image2-designed growth characters, a reusable SVG icon system, and restrained reward/answer animations across the SQL learning journey without changing reward or validation rules.

**Architecture:** Store the four generated character PNGs in `public/images/growth/`, map them through one `GrowthBuddy` component with an SVG fallback, and expose all functional line icons through one typed `AppIcon` component. Existing reward receipts drive one-shot celebration markup in the exercise page, while shared CSS owns motion tokens, reduced-motion behavior, and responsive placement.

**Tech Stack:** React 19, TypeScript 5.9, Vite 8, Vitest, Testing Library, Playwright, CSS, OpenAI Image2.

---

## File structure

Create:

- `public/images/growth/xp-buddy.png` — blue scholar character generated with Image2.
- `public/images/growth/gem-buddy.png` — purple gem collector generated with Image2.
- `public/images/growth/streak-buddy.png` — amber streak flame generated with Image2.
- `public/images/growth/freeze-buddy.png` — mint freeze guardian generated with Image2.
- `src/ui/AppIcon.tsx` — typed, reusable SVG icon component for functional UI.
- `src/ui/AppIcon.test.tsx` — icon semantics and rendering tests.
- `src/ui/GrowthBuddy.tsx` — growth character mapping, image fallback, and motion state.
- `src/ui/GrowthBuddy.test.tsx` — asset mapping, fallback, and accessibility tests.
- `src/ui/RewardCelebration.tsx` — receipt-driven one-shot reward presentation.
- `src/ui/RewardCelebration.test.tsx` — reward visibility and animation-state tests.
- `e2e/icon-motion-learning-flow.spec.ts` — desktop icon and reward integration flow.
- `e2e/icon-motion-mobile-flow.spec.ts` — 390px layout, fallback, and reduced-motion flow.

Modify:

- `src/ui/GrowthStatus.tsx` — replace text symbols with four character assets.
- `src/ui/GrowthUi.test.tsx` — assert character semantics and unchanged metrics.
- `src/layout/AppShell.tsx` — add icons to both navigation variants.
- `src/layout/AppShell.test.tsx` — verify typed navigation icons and current state.
- `src/ui/PressableButton.tsx` — add an optional leading icon without changing accessible names.
- `src/ui/TodayLearningCard.tsx` — iconize the daily action and state.
- `src/ui/FreezeShop.tsx` — use the freeze character and play success motion only after a successful purchase.
- `src/pages/LearnPage.tsx` — add path, lock, completion, and challenge icons.
- `src/pages/MistakesPage.tsx` — add pending/mastered/review icons.
- `src/pages/StatsPage.tsx` — place growth characters on four reward metrics and SVG icons on two utility metrics.
- `src/pages/Pages.test.tsx` — preserve page behavior while asserting new visual semantics.
- `src/pages/StatsPage.test.tsx` — verify growth characters and freeze purchase animation.
- `src/ui/ActivityCalendar.tsx` — replace calendar Unicode markers and arrow text with SVG icons.
- `src/exercise/ClauseBoard.tsx` — replace movement/removal/status symbols with SVG icons and expose error animation state.
- `src/exercise/FeedbackPanel.tsx` — replace feedback symbols with semantic SVG icons.
- `src/pages/ExercisePage.tsx` — iconize actions and render `RewardCelebration` from the accepted receipt.
- `src/exercise/ExercisePage.test.tsx` — verify error clause marking and one-shot reward roles.
- `src/app/accessibility.test.tsx` — verify decorative icons, visible labels, and reduced-motion CSS.
- `src/styles/tokens.css` — add motion duration/easing tokens.
- `src/styles/global.css` — character layout, icon sizing, interaction motion, reward effects, error motion, and reduced-motion overrides.

Do not modify the reward ledger, streak rules, validation functions, course data, `playwright.config.ts`, or the existing user-owned `e2e/visual-refresh.spec.ts`.

### Task 1: Generate and verify the four Image2 growth characters

**Files:**
- Create: `public/images/growth/xp-buddy.png`
- Create: `public/images/growth/gem-buddy.png`
- Create: `public/images/growth/streak-buddy.png`
- Create: `public/images/growth/freeze-buddy.png`

- [ ] **Step 1: Create the destination directory**

Run:

```powershell
New-Item -ItemType Directory -Force -Path 'public/images/growth'
```

Expected: `public/images/growth` exists and contains no temporary assets.

- [ ] **Step 2: Generate the XP scholar with Image2**

Use the built-in Image2 image generation tool once with this prompt, then save the returned PNG as `public/images/growth/xp-buddy.png`:

```text
Create one original mascot icon for a Chinese SQL learning website. Character role: XP scholar, clever, focused, friendly, subtly inspired by knowledge and database learning. Shape: rounded asymmetrical soft sticker creature, cobalt-blue body, deep navy outline, two simple dot eyes, tiny confident smile, two small white highlights. Pose: peeking upward and left from the lower-right corner of a card, with the important face centered in the upper half. Style: polished flat 2D character sticker with gentle dimensional shading, not photorealistic, not glossy 3D, not a copy of Duolingo or any existing mascot. Transparent background. No text, letters, numbers, card, border, watermark, scenery, props covering the face, or cropped outline. Square canvas, generous transparent safe area, readable at 72px.
```

Expected: a transparent, original blue character with a complete outline and no embedded text.

- [ ] **Step 3: Generate the gem collector with Image2**

Use one new Image2 call and save the result as `public/images/growth/gem-buddy.png`:

```text
Create one original mascot icon in exactly the same character family as a rounded cobalt-blue SQL learning XP scholar: same deep navy outline thickness, simple dot eyes, soft flat 2D sticker rendering, gentle dimensional shading, proportions, viewing angle, and lighting. Character role: gem collector, confident and delighted. Body color: vivid but tasteful violet. Give the outer silhouette a few soft crystal-like facets while keeping it cuddly and simple. Pose: peeking upward and left from the lower-right corner of a card. Transparent background. No text, letters, numbers, card, border, watermark, scenery, branded character traits, or cropped outline. Square canvas, generous transparent safe area, readable at 72px, not photorealistic and not glossy 3D.
```

Expected: the purple character clearly belongs to the same family as the XP character.

- [ ] **Step 4: Generate the streak flame with Image2**

Use one new Image2 call and save the result as `public/images/growth/streak-buddy.png`:

```text
Create one original mascot icon in exactly the same character family as a rounded cobalt-blue SQL learning XP scholar: same deep navy outline thickness, simple dot eyes, soft flat 2D sticker rendering, gentle dimensional shading, proportions, viewing angle, and lighting. Character role: learning streak flame, energetic, brave, encouraging, eyebrows slightly raised. Body color: warm amber-orange. The silhouette may suggest a friendly flame or rising energy, but must remain rounded and safe. Pose: peeking upward and left from the lower-right corner of a card. Transparent background. No text, letters, numbers, card, border, watermark, scenery, branded character traits, or cropped outline. Square canvas, generous transparent safe area, readable at 72px, not photorealistic and not glossy 3D.
```

Expected: an amber character with an energetic expression but no aggressive or alarming flame imagery.

- [ ] **Step 5: Generate the freeze guardian with Image2**

Use one new Image2 call and save the result as `public/images/growth/freeze-buddy.png`:

```text
Create one original mascot icon in exactly the same character family as a rounded cobalt-blue SQL learning XP scholar: same deep navy outline thickness, simple dot eyes, soft flat 2D sticker rendering, gentle dimensional shading, proportions, viewing angle, and lighting. Character role: streak-freeze guardian, calm, reliable, reassuring. Body color: fresh mint-teal. Let the silhouette subtly suggest a soft shield or rounded ice crystal without sharp dangerous points. Pose: peeking upward and left from the lower-right corner of a card. Transparent background. No text, letters, numbers, card, border, watermark, scenery, branded character traits, or cropped outline. Square canvas, generous transparent safe area, readable at 72px, not photorealistic and not glossy 3D.
```

Expected: a mint guardian that looks calm and visually balanced with the other three.

- [ ] **Step 6: Inspect all four originals together**

Open each asset with the image inspection tool at original detail. Check transparency, outline completeness, identical visual weight, face legibility, light direction, safe area, and absence of text. Regenerate only the inconsistent asset with its same prompt plus a concrete correction.

- [ ] **Step 7: Check file signatures and total size**

Run:

```powershell
Get-ChildItem 'public/images/growth/*.png' | Select-Object Name,Length
$totalBytes = (Get-ChildItem 'public/images/growth/*.png' | Measure-Object Length -Sum).Sum
if ($totalBytes -gt 8388608) { throw "Growth assets exceed the 8 MiB delivery budget: $totalBytes bytes" }
```

Expected: four non-empty PNG files and a total size no larger than 8 MiB. If the budget fails, regenerate the largest asset with simpler flat shading and less texture through Image2; do not add a runtime image library.

- [ ] **Step 8: Commit the approved assets**

```powershell
git add public/images/growth/xp-buddy.png public/images/growth/gem-buddy.png public/images/growth/streak-buddy.png public/images/growth/freeze-buddy.png
git commit -m "feat: add Image2 growth buddies"
```

Expected: one commit containing exactly four character assets.

### Task 2: Build the typed SVG icon system

**Files:**
- Create: `src/ui/AppIcon.tsx`
- Create: `src/ui/AppIcon.test.tsx`

- [ ] **Step 1: Write the failing icon tests**

Create `src/ui/AppIcon.test.tsx`:

```tsx
import { render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { AppIcon } from './AppIcon'

describe('AppIcon', () => {
  it('is decorative by default and exposes a stable icon name', () => {
    const { container } = render(<AppIcon name="learn" />)
    const icon = container.querySelector('svg')
    expect(icon).toHaveAttribute('aria-hidden', 'true')
    expect(icon).toHaveAttribute('data-icon', 'learn')
    expect(icon).toHaveAttribute('focusable', 'false')
  })

  it('can describe a meaningful standalone graphic', () => {
    render(<AppIcon name="shield" label="连续保护" />)
    expect(screen.getByRole('img', { name: '连续保护' })).toBeInTheDocument()
  })
})
```

- [ ] **Step 2: Run the tests and verify they fail**

Run:

```powershell
npm test -- src/ui/AppIcon.test.tsx
```

Expected: FAIL because `./AppIcon` does not exist.

- [ ] **Step 3: Implement the complete icon component**

Create `src/ui/AppIcon.tsx`:

```tsx
import type { ReactNode, SVGProps } from 'react'

export type AppIconName =
  | 'learn' | 'practice' | 'mistakes' | 'stats'
  | 'check' | 'error' | 'hint' | 'external'
  | 'lock' | 'challenge' | 'arrow-left' | 'arrow-right'
  | 'remove' | 'calendar' | 'shield' | 'reset'
  | 'review' | 'complete'

const glyphs: Record<AppIconName, ReactNode> = {
  learn: <><path d="M4 19.5V6.8A2.8 2.8 0 0 1 6.8 4H20v15.5H7a3 3 0 0 0-3 3" /><path d="M7 19.5h13" /></>,
  practice: <><path d="m9 7 8 5-8 5V7Z" /><circle cx="12" cy="12" r="9" /></>,
  mistakes: <><path d="M6 4h12v16H6z" /><path d="M9 8h6M9 12h3M15.5 14.5l3 3m0-3-3 3" /></>,
  stats: <><path d="M5 20V10M12 20V4M19 20v-7" /><path d="M3 20h18" /></>,
  check: <path d="m5 12 4 4L19 6" />,
  error: <><circle cx="12" cy="12" r="9" /><path d="M12 7v6M12 17h.01" /></>,
  hint: <><path d="M9 18h6M10 22h4" /><path d="M8.4 14.5A7 7 0 1 1 15.6 14.5C14.6 15.2 14 16 14 17h-4c0-1-.6-1.8-1.6-2.5Z" /></>,
  external: <><path d="M14 4h6v6M20 4l-9 9" /><path d="M18 13v7H4V6h7" /></>,
  lock: <><rect x="5" y="10" width="14" height="10" rx="2" /><path d="M8 10V7a4 4 0 0 1 8 0v3" /></>,
  challenge: <><path d="M8 4h8l-1 6a3 3 0 0 1-6 0L8 4Z" /><path d="M6 6H3c0 4 2 6 6 6M18 6h3c0 4-2 6-6 6M12 13v5M8 21h8M9 18h6" /></>,
  'arrow-left': <><path d="m14 6-6 6 6 6" /><path d="M8 12h11" /></>,
  'arrow-right': <><path d="m10 6 6 6-6 6" /><path d="M5 12h11" /></>,
  remove: <path d="m7 7 10 10M17 7 7 17" />,
  calendar: <><rect x="4" y="5" width="16" height="15" rx="2" /><path d="M8 3v4M16 3v4M4 10h16" /></>,
  shield: <path d="M12 3 5 6v5c0 4.6 2.8 8.3 7 10 4.2-1.7 7-5.4 7-10V6l-7-3Z" />,
  reset: <><path d="M4 8V4h4" /><path d="M5.5 6.5A8 8 0 1 1 4 14" /></>,
  review: <><path d="M4 5h12a3 3 0 0 1 3 3v11H7a3 3 0 0 0-3 3V5Z" /><path d="m9 12 2 2 4-5" /></>,
  complete: <><circle cx="12" cy="12" r="9" /><path d="m8 12 2.5 2.5L16 9" /></>,
}

export interface AppIconProps extends Omit<SVGProps<SVGSVGElement>, 'children'> {
  readonly name: AppIconName
  readonly label?: string
}

export const AppIcon = ({ name, label, className, ...props }: AppIconProps) => (
  <svg
    {...props}
    className={['app-icon', className].filter(Boolean).join(' ')}
    data-icon={name}
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth="2"
    strokeLinecap="round"
    strokeLinejoin="round"
    role={label ? 'img' : undefined}
    aria-label={label}
    aria-hidden={label ? undefined : true}
    focusable="false"
  >
    {glyphs[name]}
  </svg>
)
```

- [ ] **Step 4: Run the icon tests**

Run:

```powershell
npm test -- src/ui/AppIcon.test.tsx
```

Expected: 2 tests PASS.

- [ ] **Step 5: Commit the icon foundation**

```powershell
git add src/ui/AppIcon.tsx src/ui/AppIcon.test.tsx
git commit -m "feat: add accessible app icon system"
```

### Task 3: Build the growth-character component and integrate GrowthStatus

**Files:**
- Create: `src/ui/GrowthBuddy.tsx`
- Create: `src/ui/GrowthBuddy.test.tsx`
- Modify: `src/ui/GrowthStatus.tsx`
- Modify: `src/ui/GrowthUi.test.tsx`

- [ ] **Step 1: Write failing character tests**

Create `src/ui/GrowthBuddy.test.tsx`:

```tsx
import { fireEvent, render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { GrowthBuddy } from './GrowthBuddy'

describe('GrowthBuddy', () => {
  it('maps each role to a local Image2 asset and is decorative by default', () => {
    const { container } = render(<GrowthBuddy kind="xp" motion="reward" />)
    expect(container.querySelector('img')).toHaveAttribute('src', '/images/growth/xp-buddy.png')
    expect(container.querySelector('img')).toHaveAttribute('alt', '')
    expect(container.querySelector('[data-growth-motion="reward"]')).toBeInTheDocument()
  })

  it('replaces a failed image with the matching SVG fallback', () => {
    const { container } = render(<GrowthBuddy kind="freeze" />)
    fireEvent.error(container.querySelector('img')!)
    expect(container.querySelector('[data-growth-fallback="freeze"] [data-icon="shield"]')).toBeInTheDocument()
  })

  it('can expose a meaningful label when used outside an already labelled metric', () => {
    render(<GrowthBuddy kind="streak" label="连续学习搭子" />)
    expect(screen.getByRole('img', { name: '连续学习搭子' })).toBeInTheDocument()
  })
})
```

- [ ] **Step 2: Verify the tests fail**

Run:

```powershell
npm test -- src/ui/GrowthBuddy.test.tsx
```

Expected: FAIL because `GrowthBuddy` does not exist.

- [ ] **Step 3: Implement character mapping and fallback**

Create `src/ui/GrowthBuddy.tsx`:

```tsx
import { useState } from 'react'
import { AppIcon, type AppIconName } from './AppIcon'

export type GrowthBuddyKind = 'xp' | 'gems' | 'streak' | 'freeze'
export type GrowthBuddyMotion = 'idle' | 'reward' | 'milestone' | 'shield' | 'none'

const assets: Record<GrowthBuddyKind, string> = {
  xp: '/images/growth/xp-buddy.png',
  gems: '/images/growth/gem-buddy.png',
  streak: '/images/growth/streak-buddy.png',
  freeze: '/images/growth/freeze-buddy.png',
}

const fallbacks: Record<GrowthBuddyKind, AppIconName> = {
  xp: 'stats',
  gems: 'challenge',
  streak: 'complete',
  freeze: 'shield',
}

export interface GrowthBuddyProps {
  readonly kind: GrowthBuddyKind
  readonly motion?: GrowthBuddyMotion
  readonly label?: string
  readonly className?: string
}

export const GrowthBuddy = ({ kind, motion = 'idle', label, className }: GrowthBuddyProps) => {
  const [failed, setFailed] = useState(false)
  const classes = ['growth-buddy', `growth-buddy--${kind}`, className].filter(Boolean).join(' ')
  if (failed) return <span className={`${classes} growth-buddy--fallback`} data-growth-fallback={kind} data-growth-motion={motion} role={label ? 'img' : undefined} aria-label={label} aria-hidden={label ? undefined : true}><AppIcon name={fallbacks[kind]} /></span>
  return <span className={classes} data-growth-kind={kind} data-growth-motion={motion} role={label ? 'img' : undefined} aria-label={label} aria-hidden={label ? undefined : true}>
    <img src={assets[kind]} alt="" width="160" height="160" loading={kind === 'xp' ? 'eager' : 'lazy'} onError={() => setFailed(true)} />
  </span>
}
```

- [ ] **Step 4: Replace GrowthStatus symbols with named content and buddies**

In `src/ui/GrowthStatus.tsx`, import `GrowthBuddy` and use this metric body:

```tsx
<div className="growth-status__metrics">
  <span className="growth-metric growth-metric--xp" aria-label={`累计 ${state.xp} XP`}>
    <span className="growth-metric__copy"><span>XP</span><strong>{variant === 'desktop' ? `${state.xp} XP` : state.xp}</strong></span>
    <GrowthBuddy kind="xp" />
  </span>
  <a className="growth-metric growth-metric--gems" href="#/stats" aria-label={`${state.gems} 宝石，前往学习统计`}>
    <span className="growth-metric__copy"><span>宝石</span><strong>{state.gems}</strong></span>
    <GrowthBuddy kind="gems" />
  </a>
  <span className="growth-metric growth-metric--streak" aria-label={`连续学习 ${state.streak} 天`}>
    <span className="growth-metric__copy"><span>连续</span><strong>{state.streak} 天</strong></span>
    <GrowthBuddy kind="streak" />
  </span>
  <a className="growth-metric growth-metric--freeze" href="#/stats" aria-label={`${state.freezes} 个连续保护，前往冻结兑换`}>
    <span className="growth-metric__copy"><span>保护</span><strong>{state.freezes}/2</strong></span>
    <GrowthBuddy kind="freeze" />
  </a>
</div>
```

Keep the existing section label and warning paragraphs unchanged.

- [ ] **Step 5: Extend GrowthStatus assertions**

In the first test of `src/ui/GrowthUi.test.tsx`, add:

```tsx
expect(document.querySelectorAll('.growth-status [data-growth-kind]')).toHaveLength(4)
expect(document.querySelector('[data-growth-kind="xp"] img')).toHaveAttribute('src', '/images/growth/xp-buddy.png')
expect(document.querySelector('[data-growth-kind="gems"] img')).toHaveAttribute('src', '/images/growth/gem-buddy.png')
expect(screen.getByText('连续')).toBeInTheDocument()
expect(screen.getByText('保护')).toBeInTheDocument()
```

- [ ] **Step 6: Run focused tests**

Run:

```powershell
npm test -- src/ui/GrowthBuddy.test.tsx src/ui/GrowthUi.test.tsx
```

Expected: all focused tests PASS and existing accessible metric labels remain unchanged.

- [ ] **Step 7: Commit the growth character component**

```powershell
git add src/ui/GrowthBuddy.tsx src/ui/GrowthBuddy.test.tsx src/ui/GrowthStatus.tsx src/ui/GrowthUi.test.tsx
git commit -m "feat: bring growth status to life"
```

### Task 4: Integrate characters into statistics and freeze purchase feedback

**Files:**
- Modify: `src/pages/StatsPage.tsx`
- Modify: `src/ui/FreezeShop.tsx`
- Modify: `src/pages/StatsPage.test.tsx`

- [ ] **Step 1: Write failing page assertions**

Add to the first `StatsPage` test:

```tsx
expect(document.querySelector('[data-metric="xp"] [data-growth-kind="xp"]')).toBeInTheDocument()
expect(document.querySelector('[data-metric="gems"] [data-growth-kind="gems"]')).toBeInTheDocument()
expect(document.querySelector('[data-metric="streak"] [data-growth-kind="streak"]')).toBeInTheDocument()
expect(document.querySelector('[data-metric="freezes"] [data-growth-kind="freeze"]')).toBeInTheDocument()
expect(document.querySelector('[data-metric="completed"] [data-icon="complete"]')).toBeInTheDocument()
expect(document.querySelector('[data-metric="first-try"] [data-icon="challenge"]')).toBeInTheDocument()
```

Add to the successful exchange test after the success message assertion:

```tsx
expect(document.querySelector('.freeze-shop [data-growth-kind="freeze"]')).toHaveAttribute('data-growth-motion', 'shield')
```

- [ ] **Step 2: Verify the statistics tests fail**

Run:

```powershell
npm test -- src/pages/StatsPage.test.tsx
```

Expected: FAIL because the page has no growth characters or SVG metric icons.

- [ ] **Step 3: Add visuals to the six statistics metrics**

Import `GrowthBuddy` and `AppIcon` in `src/pages/StatsPage.tsx`. Replace the `stats-grid` with:

```tsx
<dl className="stats-grid">
  <div data-metric="xp"><dt>XP</dt><dd data-testid="stats-xp">{state.xp}</dd><GrowthBuddy kind="xp" /></div>
  <div data-metric="gems"><dt>宝石</dt><dd data-testid="stats-gems">{state.gems}</dd><GrowthBuddy kind="gems" /></div>
  <div data-metric="streak"><dt>连续学习</dt><dd data-testid="stats-streak">{state.streak} 天</dd><GrowthBuddy kind="streak" /></div>
  <div data-metric="freezes"><dt>连续保护</dt><dd data-testid="stats-freezes">{state.freezes}/2</dd><GrowthBuddy kind="freeze" /></div>
  <div data-metric="completed"><AppIcon name="complete" /><dt>完成题目</dt><dd data-testid="stats-completed">{completedQuestionCount(state)}</dd></div>
  <div data-metric="first-try"><AppIcon name="challenge" /><dt>一次通过</dt><dd data-testid="stats-first-try">{firstTry}</dd></div>
</dl>
```

- [ ] **Step 4: Replace the FreezeShop symbol and trigger only successful shield motion**

Import `GrowthBuddy`, add state, and preserve existing purchase reasons:

```tsx
const [purchaseCelebration, setPurchaseCelebration] = useState(0)
```

Immediately after `const result = await actions.purchaseFreeze(...)`, add:

```tsx
if (result.reason === 'purchased') setPurchaseCelebration((value) => value + 1)
```

Replace the Unicode icon with:

```tsx
<div className="freeze-shop__icon">
  <GrowthBuddy key={purchaseCelebration} kind="freeze" motion={purchaseCelebration > 0 ? 'shield' : 'idle'} label="连续保护搭子" />
</div>
```

The changing key intentionally restarts the finite shield animation for each real purchase. Duplicate, full-inventory, insufficient-gem, and failure results do not increment it.

- [ ] **Step 5: Run statistics tests**

Run:

```powershell
npm test -- src/pages/StatsPage.test.tsx
```

Expected: all statistics tests PASS.

- [ ] **Step 6: Commit statistics integration**

```powershell
git add src/pages/StatsPage.tsx src/ui/FreezeShop.tsx src/pages/StatsPage.test.tsx
git commit -m "feat: add growth characters to statistics"
```

### Task 5: Add functional icons across navigation and learning pages

**Files:**
- Modify: `src/layout/AppShell.tsx`
- Modify: `src/layout/AppShell.test.tsx`
- Modify: `src/ui/PressableButton.tsx`
- Modify: `src/ui/TodayLearningCard.tsx`
- Modify: `src/pages/LearnPage.tsx`
- Modify: `src/pages/MistakesPage.tsx`
- Modify: `src/ui/ActivityCalendar.tsx`
- Modify: `src/pages/Pages.test.tsx`

- [ ] **Step 1: Add failing navigation and page icon assertions**

In `src/layout/AppShell.test.tsx`, add to the navigation test:

```tsx
expect(screen.getByRole('navigation', { name: '桌面主导航' }).querySelectorAll('[data-icon]')).toHaveLength(4)
expect(screen.getByRole('navigation', { name: '移动主导航' }).querySelectorAll('[data-icon]')).toHaveLength(4)
expect(screen.getAllByRole('link', { name: '学习统计' })[0].querySelector('[data-icon="stats"]')).toBeInTheDocument()
```

In `src/pages/Pages.test.tsx`, add these assertions to the existing relevant tests:

```tsx
expect(screen.getByRole('link', { name: '开始今日练习' }).querySelector('[data-icon="practice"]')).toBeInTheDocument()
expect(document.querySelector('.learning-path__chapter[data-chapter-state="locked"] [data-icon="lock"]')).toBeInTheDocument()
expect(screen.getByRole('region', { name: '待复习' }).querySelector('[data-icon="mistakes"]')).toBeInTheDocument()
expect(screen.getByRole('region', { name: '已掌握' }).querySelector('[data-icon="complete"]')).toBeInTheDocument()
```

- [ ] **Step 2: Verify focused tests fail**

Run:

```powershell
npm test -- src/layout/AppShell.test.tsx src/pages/Pages.test.tsx
```

Expected: FAIL because the target links and sections contain no `AppIcon` elements.

- [ ] **Step 3: Iconize navigation without changing link names**

In `src/layout/AppShell.tsx`, import `AppIcon` and `AppIconName`, extend each destination with `icon`, and render it before the label:

```tsx
const destinations: ReadonlyArray<{ readonly kind: Extract<AppRoute['kind'], 'learn' | 'practice' | 'mistakes' | 'stats'>; readonly label: string; readonly icon: AppIconName }> = [
  { kind: 'learn', label: '学习路径', icon: 'learn' },
  { kind: 'practice', label: '自由练习', icon: 'practice' },
  { kind: 'mistakes', label: '错题本', icon: 'mistakes' },
  { kind: 'stats', label: '学习统计', icon: 'stats' },
]
```

Render each anchor’s children as:

```tsx
<><AppIcon name={destination.icon} /><span>{destination.label}</span></>
```

- [ ] **Step 4: Extend PressableButton with an optional icon**

Import `AppIcon` and `AppIconName`. Preserve the already-used mint tone while adding `readonly icon?: AppIconName`, then destructure `icon` and replace both button/link child positions:

```tsx
type Tone = 'primary' | 'secondary' | 'danger' | 'mint'
type SharedProps = {
  readonly children: ReactNode
  readonly tone?: Tone
  readonly className?: string
  readonly disabled?: boolean
  readonly action?: string
  readonly icon?: AppIconName
}
```

Use this JSX at both child positions:

```tsx
{icon && <AppIcon name={icon} />}{children}
```

Do not add the icon name to `aria-label`; existing visible button text remains the accessible name.

- [ ] **Step 5: Add the daily, path, and mistake icons**

Apply these concrete mappings:

- `TodayLearningCard`: `AppIcon name={todayLearned ? 'complete' : 'calendar'}` beside the heading, and `icon="practice"` on the daily `PressableButton`.
- `LearnPage`: an `AppIcon name="lock"` inside locked chapter headings; `complete` before completed question links; `practice` before incomplete question links; `challenge` inside ready/replay challenge links.
- `MistakesPage`: `mistakes` in the pending section heading, `complete` in the mastered section heading, and `review` before accessible mistake links.
- `ActivityCalendar`: `arrow-left` and `arrow-right` in month navigation buttons, `complete` for learned cells, `shield` for frozen cells, `calendar` for today pending, while retaining the existing visually hidden or `aria-label` status text.

Use this heading pattern so icons stay decorative:

```tsx
<h2 className="heading-with-icon"><AppIcon name="mistakes" />待复习</h2>
```

Use this link pattern so the accessible name remains the visible title:

```tsx
<a href={href}><AppIcon name="review" />{question.title}</a>
```

- [ ] **Step 6: Run the focused tests**

Run:

```powershell
npm test -- src/layout/AppShell.test.tsx src/pages/Pages.test.tsx src/ui/GrowthUi.test.tsx src/progress/calendar.test.ts
```

Expected: all focused tests PASS; navigation names and calendar labels are unchanged.

- [ ] **Step 7: Commit learning-journey icons**

```powershell
git add src/layout/AppShell.tsx src/layout/AppShell.test.tsx src/ui/PressableButton.tsx src/ui/TodayLearningCard.tsx src/pages/LearnPage.tsx src/pages/MistakesPage.tsx src/ui/ActivityCalendar.tsx src/pages/Pages.test.tsx
git commit -m "feat: add icons across the learning journey"
```

### Task 6: Add receipt-driven celebration and exercise feedback icons

**Files:**
- Create: `src/ui/RewardCelebration.tsx`
- Create: `src/ui/RewardCelebration.test.tsx`
- Modify: `src/pages/ExercisePage.tsx`
- Modify: `src/exercise/FeedbackPanel.tsx`
- Modify: `src/exercise/ClauseBoard.tsx`
- Modify: `src/exercise/ExercisePage.test.tsx`

- [ ] **Step 1: Write failing reward celebration tests**

Create `src/ui/RewardCelebration.test.tsx`:

```tsx
import { render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import type { RewardReceipt } from '../progress/growth/types'
import { RewardCelebration } from './RewardCelebration'

const receipt = (overrides: Partial<RewardReceipt> = {}): RewardReceipt => ({
  xp: 15,
  dailyGems: 10,
  milestoneGems: 0,
  streakBefore: 0,
  streakAfter: 1,
  newLearningDay: true,
  zeroXpReason: null,
  ...overrides,
})

describe('RewardCelebration', () => {
  it('shows only rewards actually present in the receipt', () => {
    const { container } = render(<RewardCelebration receipt={receipt()} />)
    expect(screen.getByText('+15 XP')).toBeInTheDocument()
    expect(screen.getByText('+10 宝石')).toBeInTheDocument()
    expect(container.querySelector('[data-growth-kind="xp"]')).toHaveAttribute('data-growth-motion', 'reward')
    expect(container.querySelector('[data-growth-kind="gems"]')).toHaveAttribute('data-growth-motion', 'reward')
    expect(container.querySelector('[data-growth-kind="streak"]')).not.toBeInTheDocument()
  })

  it('uses milestone motion only for a newly awarded milestone', () => {
    const { container } = render(<RewardCelebration receipt={receipt({ milestoneGems: 20, streakAfter: 7 })} />)
    expect(screen.getByText('连续 7 天')).toBeInTheDocument()
    expect(container.querySelector('[data-growth-kind="streak"]')).toHaveAttribute('data-growth-motion', 'milestone')
  })

  it('renders nothing when the receipt contains no new reward or learning day', () => {
    const { container } = render(<RewardCelebration receipt={receipt({ xp: 0, dailyGems: 0, newLearningDay: false })} />)
    expect(container).toBeEmptyDOMElement()
  })
})
```

- [ ] **Step 2: Verify the celebration tests fail**

Run:

```powershell
npm test -- src/ui/RewardCelebration.test.tsx
```

Expected: FAIL because `RewardCelebration` does not exist.

- [ ] **Step 3: Implement receipt-driven celebration**

Create `src/ui/RewardCelebration.tsx`:

```tsx
import type { RewardReceipt } from '../progress/growth/types'
import { GrowthBuddy } from './GrowthBuddy'

export const RewardCelebration = ({ receipt }: { readonly receipt: RewardReceipt }) => {
  const showXp = receipt.xp > 0
  const showGems = receipt.dailyGems + receipt.milestoneGems > 0
  const showMilestone = receipt.milestoneGems > 0
  if (!showXp && !showGems && !receipt.newLearningDay) return null
  return <div className="reward-celebration" aria-hidden="true" data-reward-celebration>
    {showXp && <span className="reward-pop reward-pop--xp"><GrowthBuddy kind="xp" motion="reward" /><strong>+{receipt.xp} XP</strong></span>}
    {showGems && <span className="reward-pop reward-pop--gems"><GrowthBuddy kind="gems" motion="reward" /><strong>+{receipt.dailyGems + receipt.milestoneGems} 宝石</strong></span>}
    {showMilestone && <span className="reward-pop reward-pop--streak"><GrowthBuddy kind="streak" motion="milestone" /><strong>连续 {receipt.streakAfter} 天</strong></span>}
    <i className="reward-spark reward-spark--one" /><i className="reward-spark reward-spark--two" /><i className="reward-spark reward-spark--three" />
  </div>
}
```

The container is decorative because the existing textual result paragraphs remain the `aria-live` source of truth.

- [ ] **Step 4: Add failing exercise assertions**

In the existing correct-answer test in `src/exercise/ExercisePage.test.tsx`, add:

```tsx
expect(document.querySelectorAll('[data-reward-celebration]')).toHaveLength(1)
expect(document.querySelector('[data-reward-celebration] [data-growth-kind="xp"]')).toBeInTheDocument()
expect(document.querySelector('[data-reward-celebration] [data-growth-kind="gems"]')).toBeInTheDocument()
```

In the same-day replay test, add:

```tsx
expect(document.querySelector('[data-reward-celebration]')).not.toBeInTheDocument()
```

In the wrong SELECT test, add:

```tsx
expect(selectGroup).toHaveAttribute('data-error-motion', 'clause')
expect(screen.getByLabelText('答案反馈').querySelector('[data-icon="error"]')).toBeInTheDocument()
```

- [ ] **Step 5: Iconize and connect the exercise UI**

Apply these exact changes:

- Import `RewardCelebration` and render `<RewardCelebration receipt={receipt} />` once inside each successful result section, before the reward text.
- Add `<AppIcon name="arrow-left" />` to “退出练习”.
- Add `<AppIcon name="hint" />` to the hint button and `<AppIcon name="check" />` to “检查答案”.
- Add `icon="external"`, `icon="learn"`, and `icon="arrow-right"` to the existing handoff, return, and next `PressableButton` instances.
- In `FeedbackPanel`, map `correct` to `check` and every incorrect status to `error`; keep the exact clause messages and `aria-live="polite"`.
- In `ClauseBoard`, replace left arrow, right arrow, and multiplication symbols with `arrow-left`, `arrow-right`, and `remove` icons while preserving each button’s existing `aria-label` and visually hidden text.
- On a clause group, add `data-error-motion={status && status !== 'correct' ? 'clause' : undefined}`. This uses the existing `actualGroupIndex` mapping and does not recalculate which clause is wrong.

Use this status pattern in `FeedbackPanel`:

```tsx
<span aria-hidden="true"><AppIcon name={clause.status === 'correct' ? 'check' : 'error'} /></span>
```

- [ ] **Step 6: Run focused exercise tests**

Run:

```powershell
npm test -- src/ui/RewardCelebration.test.tsx src/exercise/ExercisePage.test.tsx src/app/accessibility.test.tsx
```

Expected: all tests PASS; reward copy and clause error messages remain unchanged.

- [ ] **Step 7: Commit exercise icons and celebration behavior**

```powershell
git add src/ui/RewardCelebration.tsx src/ui/RewardCelebration.test.tsx src/pages/ExercisePage.tsx src/exercise/FeedbackPanel.tsx src/exercise/ClauseBoard.tsx src/exercise/ExercisePage.test.tsx
git commit -m "feat: animate real rewards and clause feedback"
```

### Task 7: Implement the visual styling and reduced-motion contract

**Files:**
- Modify: `src/styles/tokens.css`
- Modify: `src/styles/global.css`
- Modify: `src/app/accessibility.test.tsx`

- [ ] **Step 1: Strengthen the failing CSS contract test**

Extend the existing reduced-motion test in `src/app/accessibility.test.tsx`:

```tsx
expect(globalCss).toContain('@keyframes buddy-idle')
expect(globalCss).toContain('@keyframes buddy-reward')
expect(globalCss).toContain('@keyframes clause-error')
expect(globalCss).toContain('[data-growth-motion="reward"]')
expect(globalCss).toContain('[data-error-motion="clause"]')
expect(globalCss).toMatch(/prefers-reduced-motion: reduce[\s\S]*animation-duration: \.01ms/)
```

- [ ] **Step 2: Verify the CSS test fails**

Run:

```powershell
npm test -- src/app/accessibility.test.tsx
```

Expected: FAIL because the new keyframes and selectors are absent.

- [ ] **Step 3: Add motion tokens**

Append inside `:root` in `src/styles/tokens.css`:

```css
  --motion-fast: 140ms;
  --motion-medium: 220ms;
  --motion-reward: 650ms;
  --motion-milestone: 820ms;
  --ease-out-back: cubic-bezier(.2, .9, .25, 1.25);
  --ease-standard: cubic-bezier(.2, .7, .2, 1);
```

- [ ] **Step 4: Add shared icon, character, card, and reward styles**

Append these rules before the responsive media queries in `src/styles/global.css`:

```css
.app-icon { width: 1.25rem; height: 1.25rem; flex: 0 0 auto; }
.heading-with-icon { display: flex; align-items: center; gap: .5rem; }
.app-shell__desktop-nav a, .app-shell__mobile-nav a { gap: .65rem; }
.app-shell__desktop-nav .app-icon, .app-shell__mobile-nav .app-icon { width: 1.35rem; height: 1.35rem; }

.growth-metric { position: relative; min-height: 6rem; align-items: flex-start; overflow: hidden; isolation: isolate; }
.growth-metric__copy { position: relative; z-index: 2; display: grid; gap: .15rem; }
.growth-metric__copy > span { color: inherit; font-size: .72rem; font-weight: 800; }
.growth-buddy { display: grid; width: 4.8rem; aspect-ratio: 1; place-items: center; pointer-events: none; }
.growth-buddy img { width: 100%; height: 100%; object-fit: contain; }
.growth-buddy--fallback { border: 1px solid currentColor; border-radius: 45% 55% 42% 58%; background: rgb(255 255 255 / .55); }
.growth-buddy--fallback .app-icon { width: 48%; height: 48%; }
.growth-metric > .growth-buddy { position: absolute; z-index: 1; right: -.55rem; bottom: -.8rem; }
.stats-grid > div { position: relative; min-height: 8.7rem; overflow: hidden; }
.stats-grid > div > .growth-buddy { position: absolute; right: -.45rem; bottom: -.75rem; width: 6.6rem; }
.stats-grid > div > .app-icon { position: absolute; top: .7rem; right: .7rem; color: var(--mint-dark); }
.freeze-shop__icon { overflow: visible; border: 0; background: transparent; box-shadow: none; }
.freeze-shop__icon .growth-buddy { width: 5rem; }

[data-growth-motion="idle"] { animation: buddy-idle 4.8s var(--ease-standard) infinite; }
.growth-metric:nth-child(2) [data-growth-motion="idle"] { animation-delay: -1.2s; }
.growth-metric:nth-child(3) [data-growth-motion="idle"] { animation-delay: -2.4s; }
.growth-metric:nth-child(4) [data-growth-motion="idle"] { animation-delay: -3.6s; }
[data-growth-motion="reward"] { animation: buddy-reward var(--motion-reward) var(--ease-out-back) both; }
[data-growth-motion="milestone"] { animation: buddy-milestone var(--motion-milestone) var(--ease-out-back) both; }
[data-growth-motion="shield"] { animation: buddy-shield var(--motion-milestone) var(--ease-standard) both; }

.reward-celebration { position: relative; display: flex; flex-wrap: wrap; gap: .75rem; overflow: hidden; padding: .5rem; }
.reward-pop { display: inline-flex; align-items: center; gap: .25rem; color: var(--ink); font-family: var(--font-mono); }
.reward-pop .growth-buddy { width: 4rem; }
.reward-spark { position: absolute; width: .5rem; height: .5rem; border-radius: .15rem; background: var(--warning); animation: reward-spark var(--motion-reward) ease-out both; }
.reward-spark--one { top: 15%; left: 18%; }
.reward-spark--two { top: 28%; right: 26%; animation-delay: 70ms; background: var(--gem); }
.reward-spark--three { bottom: 10%; left: 52%; animation-delay: 120ms; background: var(--mint-dark); }
[data-error-motion="clause"] { animation: clause-error 300ms var(--ease-standard) both; }

@keyframes buddy-idle { 0%, 82%, 100% { transform: translateY(0) scaleY(1); } 88% { transform: translateY(-2px) scaleY(.98); } 92% { transform: translateY(0) scaleY(1); } }
@keyframes buddy-reward { 0% { opacity: 0; transform: translateY(.8rem) scale(.72) rotate(-7deg); } 65% { opacity: 1; transform: translateY(-.25rem) scale(1.08) rotate(3deg); } 100% { opacity: 1; transform: translateY(0) scale(1) rotate(0); } }
@keyframes buddy-milestone { 0% { opacity: 0; transform: scale(.65) rotate(-10deg); } 55% { opacity: 1; transform: scale(1.14) rotate(5deg); } 100% { transform: scale(1) rotate(0); } }
@keyframes buddy-shield { 0% { opacity: .7; transform: scale(.82); filter: drop-shadow(0 0 0 rgb(15 118 110 / 0)); } 55% { opacity: 1; transform: scale(1.1); filter: drop-shadow(0 0 .75rem rgb(15 118 110 / .45)); } 100% { transform: scale(1); filter: drop-shadow(0 0 0 rgb(15 118 110 / 0)); } }
@keyframes reward-spark { from { opacity: 0; transform: translateY(.7rem) rotate(0) scale(.4); } 45% { opacity: 1; } to { opacity: 0; transform: translateY(-1rem) rotate(80deg) scale(1); } }
@keyframes clause-error { 0%, 100% { transform: translateX(0); } 30% { transform: translateX(-3px); } 65% { transform: translateX(3px); } }
```

- [ ] **Step 5: Add responsive and reduced-motion overrides**

Inside the existing `@media (max-width: 680px)` block add:

```css
  .growth-metric { min-height: 4.6rem; padding: .45rem; }
  .growth-metric > .growth-buddy { right: -.7rem; bottom: -1rem; width: 4rem; opacity: .92; }
  .growth-metric__copy strong { font-size: .95rem; }
  .stats-grid > div { min-height: 7.8rem; }
  .stats-grid > div > .growth-buddy { width: 5.6rem; }
```

Inside the existing `@media (prefers-reduced-motion: reduce)` block ensure this complete override exists:

```css
  *, *::before, *::after {
    scroll-behavior: auto !important;
    animation-duration: .01ms !important;
    animation-iteration-count: 1 !important;
    transition-duration: .01ms !important;
  }
```

- [ ] **Step 6: Run unit tests and the production build**

Run:

```powershell
npm test
npm run build
```

Expected: every Vitest test PASS; TypeScript and Vite production build exit 0.

- [ ] **Step 7: Commit the visual and motion system**

```powershell
git add src/styles/tokens.css src/styles/global.css src/app/accessibility.test.tsx
git commit -m "feat: add restrained character motion"
```

### Task 8: Add browser coverage and perform visual QA

**Files:**
- Create: `e2e/icon-motion-learning-flow.spec.ts`
- Create: `e2e/icon-motion-mobile-flow.spec.ts`

- [ ] **Step 1: Add the desktop browser test**

Create `e2e/icon-motion-learning-flow.spec.ts`:

```ts
import { expect, test } from '@playwright/test'

test('desktop journey uses icons, growth characters and one real reward celebration', async ({ page }) => {
  await page.goto('/')
  await page.evaluate(() => localStorage.clear())
  await page.goto('/#/learn')

  const desktopNav = page.getByRole('navigation', { name: '桌面主导航' })
  await expect(desktopNav.locator('[data-icon]')).toHaveCount(4)
  await expect(page.locator('.growth-status--desktop [data-growth-kind]')).toHaveCount(4)

  await page.goto('/#/exercise/filtering/filter-1')
  for (const label of ['SELECT', 'employee_name', 'FROM', 'employees', 'WHERE', 'salary', '>', '8000']) {
    await page.getByRole('button', { name: `添加 ${label}` }).click()
  }
  await page.getByRole('button', { name: '检查答案' }).click()
  await expect(page.locator('[data-reward-celebration]')).toHaveCount(1)
  await expect(page.locator('[data-reward-celebration] [data-growth-kind="xp"]')).toBeVisible()
  await expect(page.getByText('今日学习奖励：+10 宝石。')).toBeVisible()

  await page.goto('/#/stats')
  await expect(page.locator('.stats-grid [data-growth-kind]')).toHaveCount(4)
  await expect(page.getByRole('heading', { name: '学习统计' })).toBeVisible()
})
```

- [ ] **Step 2: Add the mobile and reduced-motion browser test**

Create `e2e/icon-motion-mobile-flow.spec.ts`:

```ts
import { expect, test } from '@playwright/test'

test.use({ reducedMotion: 'reduce' })

test('mobile character cards fit and reduced motion suppresses long animation', async ({ page }) => {
  await page.goto('/')
  await page.evaluate(() => localStorage.clear())
  await page.goto('/#/stats')

  await expect(page.locator('.growth-status--compact [data-growth-kind]')).toHaveCount(4)
  await expect(page.locator('.stats-grid [data-growth-kind]')).toHaveCount(4)
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true)

  const duration = await page.locator('[data-growth-motion="idle"]').first().evaluate((element) => getComputedStyle(element).animationDuration)
  expect(duration).toBe('0.01ms')

  await page.route('**/images/growth/freeze-buddy.png', (route) => route.abort())
  await page.reload()
  await expect(page.locator('[data-growth-fallback="freeze"]').first()).toBeVisible()
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true)
})
```

- [ ] **Step 3: Run the new Playwright coverage**

Run:

```powershell
npx playwright test e2e/icon-motion-learning-flow.spec.ts --project=desktop-chromium
npx playwright test e2e/icon-motion-mobile-flow.spec.ts --project=mobile-chromium
```

Expected: both tests PASS. The filenames intentionally match the existing project regex, so `playwright.config.ts` remains untouched.

- [ ] **Step 4: Run the complete verification suite**

Run:

```powershell
npm test
npm run coverage
npm run build
npm run e2e
git diff --check
```

Expected: tests, coverage, build, and configured Playwright projects exit 0; `git diff --check` produces no output.

- [ ] **Step 5: Inspect real desktop and mobile screens**

Start or reuse the Vite preview, then inspect these routes at 1365×768 and 390×844:

```text
/#/learn
/#/exercise/filtering/filter-1
/#/mistakes
/#/stats
```

Verify all four characters load, character faces remain clear, metric values never overlap images, all function icons align with their labels, focus rings remain visible, the wrong clause—not the whole page—moves, and no route has horizontal overflow. Capture screenshots for the changed learning, exercise result, mistakes, and statistics surfaces.

- [ ] **Step 6: Review asset and bundle output**

Run:

```powershell
Get-ChildItem 'public/images/growth/*.png' | Sort-Object Length -Descending | Format-Table Name,Length
Get-ChildItem 'dist/images/growth/*.png' | Sort-Object Length -Descending | Format-Table Name,Length
```

Expected: exactly four growth PNGs appear in source and build output; no high-resolution duplicate or temporary generation files are shipped.

- [ ] **Step 7: Commit browser coverage**

```powershell
git add e2e/icon-motion-learning-flow.spec.ts e2e/icon-motion-mobile-flow.spec.ts
git commit -m "test: cover growth icons and motion"
```

- [ ] **Step 8: Confirm the final worktree contains only intentional changes**

Run:

```powershell
git status --short
git log --oneline -8
```

Expected: only the pre-existing user-owned modifications remain unstaged (`docs/superpowers/plans/2026-09-03-visual-refresh.md`, `playwright.config.ts`, and `e2e/visual-refresh.spec.ts`); the new feature work is committed in small, reviewable commits.
