# Growth Status Layout Fix Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Prevent the four animated growth buddies from overlapping their labels or values on desktop and mobile status cards.

**Architecture:** Keep `GrowthStatus` as the sole status-card renderer, but add a semantic-free buddy bay between the existing label and value. Convert each card to a three-row grid so animation is contained in the middle row while the value remains in a fixed translucent readout pill.

**Tech Stack:** React 19, TypeScript, CSS Grid, Vitest, Testing Library, Playwright

---

### Task 1: Give each status card a dedicated buddy bay

**Files:**
- Modify: `src/ui/GrowthStatus.tsx`
- Test: `src/ui/GrowthUi.test.tsx`

- [ ] **Step 1: Write the failing structure test**

Extend the first test in `src/ui/GrowthUi.test.tsx` after the `metrics` assertions:

```tsx
expect(metrics.every((metric) => metric.querySelector('.growth-metric__buddy') !== null)).toBe(true)
expect(metrics.every((metric) => metric.querySelector('.growth-metric__value') !== null)).toBe(true)
```

- [ ] **Step 2: Run the focused test and confirm RED**

Run: `npm test -- src/ui/GrowthUi.test.tsx`

Expected: FAIL because `.growth-metric__buddy` and `.growth-metric__value` do not exist.

- [ ] **Step 3: Add the three-layer markup**

Replace the metrics container in `src/ui/GrowthStatus.tsx` with this markup, preserving current accessible labels and links:

```tsx
<div className="growth-status__metrics">
  <span className="growth-metric growth-metric--xp" aria-label={`累计 ${state.xp} XP`}>
    <span className="growth-metric__label" aria-hidden="true">XP</span>
    <span className="growth-metric__buddy"><GrowthBuddy kind="xp" /></span>
    <strong className="growth-metric__value">{variant === 'desktop' ? `${state.xp} XP` : state.xp}</strong>
  </span>
  <a className="growth-metric growth-metric--gems" href="#/stats" aria-label={`${state.gems} 宝石，前往学习统计`}>
    <span className="growth-metric__label" aria-hidden="true">宝石</span>
    <span className="growth-metric__buddy"><GrowthBuddy kind="gems" /></span>
    <strong className="growth-metric__value">{state.gems}</strong>
  </a>
  <span className="growth-metric growth-metric--streak" aria-label={`连续学习 ${state.streak} 天`}>
    <span className="growth-metric__label" aria-hidden="true">连续</span>
    <span className="growth-metric__buddy"><GrowthBuddy kind="streak" /></span>
    <strong className="growth-metric__value">{state.streak} 天</strong>
  </span>
  <a className="growth-metric growth-metric--freeze" href="#/stats" aria-label={`${state.freezes} 个连续保护，前往冻结兑换`}>
    <span className="growth-metric__label" aria-hidden="true">保护</span>
    <span className="growth-metric__buddy"><GrowthBuddy kind="freeze" /></span>
    <strong className="growth-metric__value">{state.freezes}/2</strong>
  </a>
</div>
```

- [ ] **Step 4: Run the focused test and confirm GREEN**

Run: `npm test -- src/ui/GrowthUi.test.tsx`

Expected: all tests in the file PASS.

- [ ] **Step 5: Commit the structural change**

```powershell
git add src/ui/GrowthStatus.tsx src/ui/GrowthUi.test.tsx
git commit -m "refactor: separate growth status content layers"
```

### Task 2: Replace overlapping positioning with the status-pod layout

**Files:**
- Modify: `src/styles/global.css`
- Test: `e2e/growth-learning-flow.spec.ts`
- Test: `e2e/growth-mobile-flow.spec.ts`

- [ ] **Step 1: Add a failing desktop geometry assertion**

After the visible growth-status assertion in `e2e/growth-learning-flow.spec.ts`, add:

```ts
const desktopCards = page.locator('.growth-status--desktop .growth-metric')
for (const card of await desktopCards.all()) {
  const buddy = await card.locator('.growth-buddy').boundingBox()
  const value = await card.locator('.growth-metric__value').boundingBox()
  expect(buddy).not.toBeNull()
  expect(value).not.toBeNull()
  expect(buddy!.y + buddy!.height).toBeLessThanOrEqual(value!.y)
}
```

After the compact status becomes visible in `e2e/growth-mobile-flow.spec.ts`, add:

```ts
const compactCards = page.locator('.growth-status--compact .growth-metric')
for (const card of await compactCards.all()) {
  const buddy = await card.locator('.growth-buddy').boundingBox()
  const value = await card.locator('.growth-metric__value').boundingBox()
  expect(buddy).not.toBeNull()
  expect(value).not.toBeNull()
  expect(buddy!.y + buddy!.height).toBeLessThanOrEqual(value!.y)
}
```

- [ ] **Step 2: Run both browser tests and confirm RED**

Run: `npx playwright test e2e/growth-learning-flow.spec.ts e2e/growth-mobile-flow.spec.ts`

Expected: FAIL because the absolutely positioned buddy extends into the value row.

- [ ] **Step 3: Implement the card-local grid and value pill**

Replace the current `.growth-metric` positioning rules in `src/styles/global.css` with:

```css
.growth-metric {
  position: relative;
  display: grid;
  grid-template-rows: auto minmax(3.35rem, 1fr) auto;
  justify-items: center;
  gap: .2rem;
  min-width: 0;
  min-height: 7.25rem;
  padding: .55rem;
  overflow: hidden;
  border: 1px solid var(--line);
  border-radius: .7rem;
  color: var(--body);
  background: var(--surface-muted);
  font-family: var(--font-mono);
  text-align: center;
  text-decoration: none;
}
.growth-metric__label { position: relative; z-index: 1; font-size: .76rem; font-weight: 800; }
.growth-metric__buddy { display: grid; min-width: 0; min-height: 0; place-items: center; }
.growth-metric__buddy .growth-buddy { position: relative; right: auto; bottom: auto; width: 3.65rem; height: 3.65rem; }
.growth-metric__value {
  position: relative;
  z-index: 1;
  display: block;
  min-width: 3.25rem;
  max-width: 100%;
  padding: .18rem .45rem;
  overflow: hidden;
  border: 1px solid rgb(255 255 255 / 68%);
  border-radius: 999px;
  color: var(--ink);
  background: rgb(255 255 255 / 72%);
  font-size: .96rem;
  line-height: 1.25;
  text-overflow: ellipsis;
  white-space: nowrap;
}
```

Replace the four label palette selectors with:

```css
.growth-metric--xp .growth-metric__label { color: var(--brand-dark); }
.growth-metric--gems .growth-metric__label { color: var(--gem); }
.growth-metric--streak .growth-metric__label { color: var(--streak); }
.growth-metric--freeze .growth-metric__label { color: var(--mint-dark); }
```

In the mobile media query, remove `.growth-metric > .growth-buddy` and `.growth-metric__copy` overrides, then use:

```css
.growth-metric { min-height: 6.75rem; padding: .45rem; }
.growth-metric__buddy .growth-buddy { width: 3.25rem; height: 3.25rem; }
```

- [ ] **Step 4: Run browser tests and confirm GREEN**

Run: `npx playwright test e2e/growth-learning-flow.spec.ts e2e/growth-mobile-flow.spec.ts`

Expected: both desktop and mobile tests PASS, with no buddy/value intersections.

- [ ] **Step 5: Commit the visual fix**

```powershell
git add src/styles/global.css e2e/growth-learning-flow.spec.ts e2e/growth-mobile-flow.spec.ts
git commit -m "fix: prevent growth status metric overlap"
```

### Task 3: Verify the finished layout

**Files:**
- Verify: `src/ui/GrowthStatus.tsx`
- Verify: `src/styles/global.css`

- [ ] **Step 1: Run the full unit suite**

Run: `npm test`

Expected: all Vitest files and tests PASS.

- [ ] **Step 2: Build production assets**

Run: `npm run build`

Expected: TypeScript and Vite build complete with exit code 0.

- [ ] **Step 3: Run the complete Playwright suite**

Run: `npm run e2e`

Expected: all configured desktop and mobile projects PASS.

- [ ] **Step 4: Inspect desktop and mobile screenshots**

Open `/#/learn` at 1365×768 and 390×844. Confirm each card visibly follows label → buddy → value, long values remain inside their pills, animation affects only the buddy, focus rings remain visible, and no horizontal overflow appears.
