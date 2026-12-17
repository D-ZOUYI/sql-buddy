# SQL搭子 Visual Refresh Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Apply approved cobalt/mint colors, readable Chinese typography, and consistent tactile buttons without changing learning behavior.

**Architecture:** Keep the current React components, routes, and state. Change the existing token/global style layers and the presentation classes on page links. Add browser-level regression coverage for computed typography, colors, hit targets, and responsive layout.

**Tech Stack:** React, TypeScript, CSS custom properties, Vitest, Playwright Chromium.

---

## Context and file map

Approved spec: `docs/superpowers/specs/2026-09-02-visual-refresh-design.md`.
Existing isolated branch: `feature/sql-learning-mvp` at `.worktrees/sql-learning-mvp`.
Baseline: 143 Vitest tests pass. Do not change course, composer, validator, progress, storage or route logic.

- `src/styles/tokens.css`: semantic colors, typography and control depth.
- `src/styles/global.css`: body/page/button/token rules; retain current responsive layout safeguards.
- `src/pages/LearnPage.tsx`, `PracticePage.tsx`, `MistakesPage.tsx`, `ExercisePage.tsx`, `StatsPage.tsx`: presentation-only classes/tone changes.
- `e2e/visual-refresh.spec.ts`, `playwright.config.ts`: computed-style regressions across desktop and mobile.

## Task 1: Regression-first visual implementation

- [x] **Write computed-style browser tests and include them in both projects.**

Use `testMatch: /(?:learning-flow|visual-refresh)\.spec\.ts/` for desktop and `testMatch: /(?:mobile-flow|visual-refresh)\.spec\.ts/` for mobile.

Core assertions on `/#/practice`:

```ts
const lesson = page.getByRole('link', { name: '找出高薪员工', exact: true })
await expect(lesson).not.toHaveClass(/font-mono/)
await expect(lesson).toHaveCSS('font-family', /Microsoft YaHei UI/)
await expect(lesson).toHaveCSS('color', 'rgb(53, 64, 82)')
await expect(page.locator('body')).toHaveCSS('font-size', '16px')
await expect(page.locator('body')).toHaveCSS('background-color', 'rgb(247, 248, 252)')
```

On `/#/exercise/filtering/filter-1`, assert the SELECT button remains monospace, check-answer is cobalt `rgb(47, 111, 237)` with a non-none bottom shadow, and Chinese paragraph line-height is at least 27px. Across learn/practice/mistakes/stats/exercise assert no document-level horizontal overflow at both project viewports. Retain existing contrast and 44px checks.

- [x] **Run red baseline:** `npx playwright test e2e/visual-refresh.spec.ts`; expect failures for old palette and `.font-mono` question links.

Red baseline confirmed on desktop and mobile: Chinese lesson titles used the monospace class, the palette was still violet, the main action lacked a bottom shadow, and question paragraph line-height was too tight. Additional coverage checks 44×44 targets, stable pressed height, populated review lists, and disabled completed-state actions.

- [x] **Replace color/typography tokens with approved semantic values.**

```css
--canvas: #f7f8fc;
--surface: #ffffff;
--surface-muted: #f0f3f9;
--ink: #20283a;
--body: #354052;
--muted: #667085;
--line: #e6e8f0;
--brand: #2f6fed;
--brand-dark: #1e4fb7;
--brand-soft: #edf3ff;
--mint: #c9f2df;
--mint-dark: #0f766e;
--mint-edge: #8dd3b5;
--font-body: "Microsoft YaHei UI", "PingFang SC", "HarmonyOS Sans SC", system-ui, sans-serif;
--font-display: var(--font-body);
--font-mono: ui-monospace, "Cascadia Code", Consolas, monospace;
--press-depth: 4px;
```

Remove obsolete violet/cyan variables and update their references to semantic brand/mint values. Keep distinct readable success/warning/danger text and surface tokens; keep SQL workbench dark with readable mint labels. Use mint/blue for the existing original database buddy, no new artwork or font download.

- [x] **Apply the type hierarchy in the existing stylesheet.**

```css
body { font-family: var(--font-body); font-size: 16px; line-height: 1.7; color: var(--body); }
h1, h2, h3 { color: var(--ink); font-family: var(--font-display); }
h1 { font-size: clamp(1.85rem, 3vw, 2.65rem); font-weight: 800; letter-spacing: -.025em; }
.learning-path__question, .practice-skill a, .mistakes-page li a {
  font-family: var(--font-body); font-size: 1rem; font-weight: 700;
  line-height: 1.5; color: var(--body); text-decoration: none;
}
.question-panel p { font-size: 1rem; line-height: 1.7; }
```

Remove `font-mono` from Chinese question links in LearnPage/PracticePage. All page labels/auxiliary text remain at least 13px. Keep mono only for real SQL/field/table/numeric utility content. Restyle practice and mistake question rows with generous hit areas and subtle neutral surfaces; use blue only on hover/focus. Preserve text and semantic landmarks.

- [x] **Unify tactile controls without layout shift.**

```css
.pressable-button, .exercise-actions__check {
  min-height: 48px; border-radius: 14px; border: 1px solid var(--brand);
  background: var(--brand); color: white; font-weight: 700;
  box-shadow: 0 var(--press-depth) 0 var(--brand-dark);
  transition: transform .14s ease, box-shadow .14s ease, background-color .14s ease;
}
.pressable-button:not(:disabled):active, .exercise-actions__check:not(:disabled):active {
  transform: translateY(3px); box-shadow: 0 1px 0 var(--brand-dark);
}
```

Secondary/cancel/hint/reset-trigger controls use white surfaces and neutral text/edges. Keep destructive confirmation clearly red. Positive handoff links may use mint surface and dark mint text. Apply muted category tokens to SQL keycaps; use shadows instead of changing border width for press feedback. Scope hover/active selectors to enabled controls, respect aria-disabled links and reduced motion. Keep 44px control width/height, visible focus and mobile safe-area spacing.

- [x] **Run green checks:** Initial visual regressions 8/8, unit tests 143/143, and production build passed. Independent contrast checks subsequently reproduced two borderline AA failures; these are tracked in Task 2.
- [x] **Self-review and commit implementation:** Source-only implementation committed as `e99d31f` (`style: refresh SQL learning with cobalt and mint`). Root-owned regression tests and configuration will be committed after final review.

## Task 2: Independent review and visual QA

- [ ] Spec reviewer compares implementation against every section of the approved spec. Then quality reviewer checks specificity, enabled/disabled/pressed/focus behavior, mobile widths and readable text contrast. Resolve all blocking findings.
- [ ] Capture learn, practice, mistakes and exercise at 1365×768 and 390×844. Inspect screenshots, not only DOM metrics. If visual changes are needed, reproduce with a test/metric first and re-verify.
- [ ] Run `npm test`, `npm run coverage`, `npm run build`, `npm run e2e`, `git diff --check`.
- [ ] Restart/verify the preview at `http://127.0.0.1:53540/#/practice` and show the real app, not the brainstorming comparison server. Preserve the feature branch and worktree unless the user asks for integration.

## Scope self-review

The plan covers palette, typography, all existing page surfaces, operation buttons, SQL tokens, responsive behavior, contrast and motion. No new learning behavior, accounts, SQL execution engine, font network dependency, or routing changes are introduced.
