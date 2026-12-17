# SQL搭子 MVP Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build a responsive, game-like SQL learning SPA where users construct twelve configured queries by clicking clause-aware tokens, receive clause-level feedback, and persist XP, unlocks, streaks, mistakes, and graduation progress locally.

**Architecture:** A Vite + React + TypeScript SPA keeps course content in typed static configuration. Pure modules own answer composition, validation, progress rules, and versioned local storage; React pages consume those modules through one progress context. The app never executes SQL: it compares ordered structured clauses against configured acceptable answer patterns.

**Tech Stack:** Node.js 22+, Vite, React, TypeScript, Vitest 4+, Testing Library, jsdom, Playwright, CSS custom properties, browser `localStorage`.

---

## File map

### Project and test configuration

- `package.json`: dependencies and dev/build/test/e2e scripts.
- `vite.config.ts`: React plugin and Vitest jsdom setup.
- `playwright.config.ts`: Chromium desktop and mobile projects against the Vite dev server.
- `index.html`: application entry document.
- `src/test/setup.ts`: jest-dom matchers, cleanup, and storage reset.

### Application shell and navigation

- `src/main.tsx`: React root.
- `src/app/App.tsx`: route selection and provider composition.
- `src/app/hash-route.ts`: typed hash parser and navigation helper.
- `src/layout/AppShell.tsx`: desktop sidebar, mobile bottom navigation, status rail.
- `src/layout/AppShell.test.tsx`: responsive navigation semantics and active state.

### Course domain

- `src/course/types.ts`: chapters, questions, tokens, clauses, hints, patterns, and challenge types.
- `src/course/validate-course.ts`: development-time configuration validation.
- `src/course/chapters/filtering.ts`: three filtering questions.
- `src/course/chapters/grouping.ts`: three grouping questions.
- `src/course/chapters/joins.ts`: three join questions.
- `src/course/chapters/subqueries.ts`: three subquery questions.
- `src/course/index.ts`: the ordered four-chapter course.
- `src/course/course.test.ts`: validates twelve questions, unique IDs, answer completeness, and distractors.

### SQL composition and validation

- `src/composer/types.ts`: structured user answer and token-placement types.
- `src/composer/composer.ts`: add, remove, fill slot, and keyboard-safe reorder operations.
- `src/composer/composer.test.ts`: pure composition behavior.
- `src/validation/validate-answer.ts`: normalization, acceptable-pattern matching, and clause feedback.
- `src/validation/validate-answer.test.ts`: exact, alternative, missing, extra, token, and order failures.

### Progress and persistence

- `src/progress/types.ts`: versioned progress snapshot and attempt records.
- `src/progress/rules.ts`: XP, streak, unlock, challenge, and mistake mastery transitions.
- `src/progress/rules.test.ts`: deterministic rule tests with explicit dates.
- `src/progress/storage.ts`: load, migrate, back up, reset, and unavailable-storage fallback.
- `src/progress/storage.test.ts`: valid, old, corrupt, and unavailable storage cases.
- `src/progress/ProgressProvider.tsx`: React context wrapping pure rules and storage.

### Design system and pages

- `src/styles/tokens.css`: approved purple/cyan/amber palette, spacing, radii, shadows, typography, motion.
- `src/styles/global.css`: reset, focus, layout, and responsive rules.
- `src/ui/PressableButton.tsx`: thick-bottom accessible button.
- `src/ui/ProgressBar.tsx`: labelled progress meter.
- `src/ui/DatabaseBuddy.tsx`: original database character rendered with CSS, not copied artwork.
- `src/ui/SqlToken.tsx`: selectable/removable/reorderable token and slot states.
- `src/pages/LearnPage.tsx`: linear chapter path and one primary next action.
- `src/pages/PracticePage.tsx`: unlocked-skill practice cards.
- `src/pages/MistakesPage.tsx`: pending and mastered mistakes.
- `src/pages/StatsPage.tsx`: XP, streak, chapter, and skill summary.
- `src/pages/ExercisePage.tsx`: focused exercise session.
- `src/exercise/ClauseBoard.tsx`: ordered clause groups with token controls.
- `src/exercise/TokenBank.tsx`: available tokens and deterministic challenge shuffle.
- `src/exercise/FeedbackPanel.tsx`: clause feedback, explanation, XP result, and next action.
- `src/exercise/ExercisePage.test.tsx`: click, submit, revise, hint, and completion flow.

### End-to-end verification

- `e2e/learning-flow.spec.ts`: desktop learning loop and persistence.
- `e2e/mobile-flow.spec.ts`: mobile navigation and exercise completion.

## Task 1: Create the Vite/React testable shell

**Files:**
- Create: `package.json`
- Create: `index.html`
- Create: `vite.config.ts`
- Create: `tsconfig.json`
- Create: `tsconfig.app.json`
- Create: `tsconfig.node.json`
- Create: `src/main.tsx`
- Create: `src/app/App.tsx`
- Create: `src/test/setup.ts`
- Test: `src/app/App.test.tsx`

- [ ] **Step 1: Create package metadata and install runtime/test dependencies**

Create `package.json` before running npm so the Chinese workspace folder name is never used as the package name:

```json
{
  "name": "sql-click-learning",
  "private": true,
  "version": "0.1.0",
  "type": "module",
  "scripts": {
    "dev": "vite",
    "build": "tsc -b && vite build",
    "test": "vitest run",
    "test:watch": "vitest",
    "coverage": "vitest run --coverage",
    "e2e": "playwright test"
  }
}
```

Run:

```powershell
npm install react react-dom
npm install -D vite typescript @vitejs/plugin-react @types/react @types/react-dom vitest jsdom @testing-library/react @testing-library/jest-dom @testing-library/user-event @vitest/coverage-v8
```

Expected: `package-lock.json` is created and `npm audit` completes without an install error.

- [ ] **Step 2: Add the failing shell test**

Create `src/app/App.test.tsx`:

```tsx
import { render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { App } from './App'

describe('App', () => {
  it('renders the SQL learning product identity', () => {
    render(<App />)
    expect(screen.getByRole('heading', { name: 'SQL搭子' })).toBeInTheDocument()
    expect(screen.getByText('把查询一块块搭起来')).toBeInTheDocument()
  })
})
```

- [ ] **Step 3: Run the test and verify the intended failure**

Run: `npm test -- src/app/App.test.tsx`

Expected: FAIL because `App.tsx` and the test environment are not implemented.

- [ ] **Step 4: Add the minimal Vite and React shell**

Configure `vite.config.ts` with the React plugin and:

```ts
test: {
  environment: 'jsdom',
  setupFiles: ['./src/test/setup.ts'],
  globals: true,
  coverage: { provider: 'v8', include: ['src/**/*.{ts,tsx}'] },
}
```

Create `src/test/setup.ts`:

```ts
import '@testing-library/jest-dom/vitest'
import { cleanup } from '@testing-library/react'
import { afterEach } from 'vitest'

afterEach(() => {
  cleanup()
  window.localStorage.clear()
  window.location.hash = '#/learn'
})
```

Create `src/app/App.tsx`:

```tsx
export function App() {
  return (
    <main>
      <h1>SQL搭子</h1>
      <p>把查询一块块搭起来</p>
    </main>
  )
}
```

- [ ] **Step 5: Verify test, typecheck, and production build**

Run:

```powershell
npm test -- src/app/App.test.tsx
npm run build
```

Expected: one passing test and a successful `dist/` build.

- [ ] **Step 6: Commit the shell**

```powershell
git add package.json package-lock.json index.html vite.config.ts tsconfig.json tsconfig.app.json tsconfig.node.json src
git commit -m "chore: scaffold SQL learning app"
```

## Task 2: Define and validate all twelve course questions

**Files:**
- Create: `src/course/types.ts`
- Create: `src/course/validate-course.ts`
- Create: `src/course/chapters/filtering.ts`
- Create: `src/course/chapters/grouping.ts`
- Create: `src/course/chapters/joins.ts`
- Create: `src/course/chapters/subqueries.ts`
- Create: `src/course/index.ts`
- Test: `src/course/course.test.ts`

- [ ] **Step 1: Write the failing configuration tests**

Create assertions that require exactly four chapters, three base questions per chapter, unique IDs, at least one distractor per question, at least one accepted answer, every accepted token ID to exist in the question bank, and every question to provide an external practice URL.

```ts
expect(course.chapters).toHaveLength(4)
expect(course.chapters.flatMap((chapter) => chapter.questions)).toHaveLength(12)
expect(validateCourse(course)).toEqual([])
```

- [ ] **Step 2: Run the test and verify failure**

Run: `npm test -- src/course/course.test.ts`

Expected: FAIL because the course domain and content do not exist.

- [ ] **Step 3: Implement the domain types**

Use these stable shapes in `src/course/types.ts`:

```ts
export type ClauseKind = 'select' | 'from' | 'join' | 'where' | 'groupBy' | 'having' | 'orderBy' | 'limit'
export type TokenKind = 'keyword' | 'field' | 'operator' | 'literal' | 'semantic'

export interface SqlTokenDefinition {
  id: string
  label: string
  kind: TokenKind
  startsClause?: ClauseKind
  slots?: Array<{ id: string; accepts: TokenKind[] }>
  distractor?: boolean
}

export interface ClausePattern {
  kind: ClauseKind
  tokenIds: string[]
}

export interface SqlQuestion {
  id: string
  sourceReference: string
  title: string
  prompt: string
  objective: string
  schema: Array<{ name: string; columns: string[]; sampleRows: string[][] }>
  tokens: SqlTokenDefinition[]
  acceptedAnswers: ClausePattern[][]
  hints: string[]
  explanations: Partial<Record<ClauseKind, string>>
  externalPracticeUrl: string
}

export interface CourseChapter {
  id: string
  title: string
  accent: string
  questions: SqlQuestion[]
}

export interface CourseDefinition {
  version: 1
  chapters: CourseChapter[]
}
```

- [ ] **Step 4: Add the exact twelve rewritten exercises**

Implement the following canonical content; include at least two plausible distractors and one structural hint per question. Use the linked 牛客 SQL page as the external practice URL, not copied question prose.

| ID | Rewritten task | Canonical SQL meaning |
|---|---|---|
| filter-1 | Find employee names with salary above 8000 | `SELECT employee_name FROM employees WHERE salary > 8000` |
| filter-2 | List paid orders newest first | `SELECT order_id FROM orders WHERE status = 'paid' ORDER BY created_at DESC` |
| filter-3 | Return the three cheapest products priced at most 100 | `SELECT product_name FROM products WHERE price <= 100 ORDER BY price ASC LIMIT 3` |
| group-1 | Count employees in each department | `SELECT department_id, COUNT(*) FROM employees GROUP BY department_id` |
| group-2 | Show categories whose average exam score exceeds 80 | `SELECT category, AVG(score) FROM exams GROUP BY category HAVING AVG(score) > 80` |
| group-3 | Sum sales by month in chronological order | `SELECT sale_month, SUM(amount) FROM sales GROUP BY sale_month ORDER BY sale_month ASC` |
| join-1 | Show each order with its customer name | `SELECT customers.name, orders.amount FROM customers JOIN orders ON customers.id = orders.customer_id` |
| join-2 | Count employees for every department, including empty ones | `SELECT departments.name, COUNT(employees.id) FROM departments LEFT JOIN employees ON departments.id = employees.department_id GROUP BY departments.name` |
| join-3 | Show customers and amounts for successful payments | `SELECT customers.name, payments.amount FROM customers JOIN orders ON customers.id = orders.customer_id JOIN payments ON orders.id = payments.order_id WHERE payments.status = 'paid'` |
| subquery-1 | Find employees earning above the company average | `SELECT employee_name FROM employees WHERE salary > (SELECT AVG(salary) FROM employees)` |
| subquery-2 | Find users who have placed an order | `SELECT name FROM users WHERE id IN (SELECT user_id FROM orders)` |
| subquery-3 | Find the highest-paid employee in each department | correlated maximum salary subquery keyed by department |

Use semantic tokens such as `count-slot`, `avg-slot`, `sum-slot`, `in-subquery-slot`, and `scalar-subquery-slot`; do not require separate parenthesis tokens in the base course.

- [ ] **Step 5: Implement `validateCourse` and pass the tests**

`validateCourse(course)` must return human-readable strings containing the chapter/question ID for duplicate IDs, missing distractors, missing accepted answers, unknown token IDs, missing hints, missing explanations, and invalid external URLs.

Run: `npm test -- src/course/course.test.ts`

Expected: PASS with four chapters and twelve questions.

- [ ] **Step 6: Commit the course configuration**

```powershell
git add src/course
git commit -m "feat: add twelve configured SQL lessons"
```

## Task 3: Build the pure answer composer

**Files:**
- Create: `src/composer/types.ts`
- Create: `src/composer/composer.ts`
- Test: `src/composer/composer.test.ts`

- [ ] **Step 1: Write failing composer tests**

Cover: append preserves click order; a clause keyword starts a visible group without sorting; a token before `SELECT` stays before `SELECT`; semantic slots accept only allowed token kinds; delete removes one placement; reorder moves one placement by ID and preserves all others.

```ts
expect(addToken(emptyAnswer(), fromToken).placements.map((item) => item.tokenId)).toEqual(['from'])
expect(addToken(answerWithFrom, selectToken).placements.map((item) => item.tokenId)).toEqual(['from', 'select'])
```

- [ ] **Step 2: Run and verify failure**

Run: `npm test -- src/composer/composer.test.ts`

Expected: FAIL because composer functions are missing.

- [ ] **Step 3: Implement immutable composition operations**

Expose exactly:

```ts
export function emptyAnswer(): UserAnswer
export function addToken(answer: UserAnswer, token: SqlTokenDefinition): UserAnswer
export function removePlacement(answer: UserAnswer, placementId: string): UserAnswer
export function movePlacement(answer: UserAnswer, placementId: string, direction: -1 | 1): UserAnswer
export function fillSemanticSlot(answer: UserAnswer, placementId: string, slotId: string, token: SqlTokenDefinition): UserAnswer
export function groupForDisplay(answer: UserAnswer): DisplayClauseGroup[]
```

`groupForDisplay` may label groups from clause-start tokens but must keep group and placement order identical to `answer.placements`.

- [ ] **Step 4: Run tests and commit**

Run: `npm test -- src/composer/composer.test.ts`

Expected: PASS.

```powershell
git add src/composer
git commit -m "feat: add ordered SQL token composer"
```

## Task 4: Implement clause-level answer validation

**Files:**
- Create: `src/validation/validate-answer.ts`
- Test: `src/validation/validate-answer.test.ts`

- [ ] **Step 1: Write failing validator tests**

Require results for: exact answer; alternate accepted pattern; missing `WHERE`; extra `ORDER BY`; wrong field inside `SELECT`; reversed `FROM`/`SELECT`; incomplete semantic slot. Assert that validation never mutates or reorders the supplied answer.

```ts
expect(validateAnswer(correctAnswer, question)).toMatchObject({ correct: true })
expect(validateAnswer(reversedAnswer, question).clauses).toContainEqual(expect.objectContaining({ kind: 'select', status: 'order' }))
```

- [ ] **Step 2: Run and verify failure**

Run: `npm test -- src/validation/validate-answer.test.ts`

Expected: FAIL because `validateAnswer` is missing.

- [ ] **Step 3: Implement normalized comparison**

Return this result shape:

```ts
export type ClauseStatus = 'correct' | 'missing' | 'extra' | 'token' | 'order'

export interface ValidationResult {
  correct: boolean
  matchedPatternIndex: number | null
  clauses: Array<{
    kind: ClauseKind
    status: ClauseStatus
    message: string
  }>
}
```

Normalize semantic slot contents into stable token IDs. Compare each configured pattern, select the pattern with the fewest clause errors, and prefer the earliest configured pattern on ties. Messages must use the question's clause explanation and must not contain the complete accepted answer.

- [ ] **Step 4: Run validator and course tests, then commit**

Run:

```powershell
npm test -- src/validation/validate-answer.test.ts src/course/course.test.ts
```

Expected: PASS.

```powershell
git add src/validation
git commit -m "feat: add clause-level SQL answer validation"
```

## Task 5: Add deterministic progress rules and resilient local storage

**Files:**
- Create: `src/progress/types.ts`
- Create: `src/progress/rules.ts`
- Create: `src/progress/storage.ts`
- Create: `src/progress/ProgressProvider.tsx`
- Test: `src/progress/rules.test.ts`
- Test: `src/progress/storage.test.ts`

- [ ] **Step 1: Write failing rule tests with fixed local dates**

Test: first completion gives 10 XP; first-submission correctness gives 15 XP total; retries still give 10 XP; repeat completion gives 0 XP; one correct answer per day extends streak once; a missed calendar day resets streak to 1; three completed chapter questions unlock its challenge; completing a chapter unlocks the next chapter; a first error or hint creates a pending mistake; same-day correction remains pending; a later-date first-submit correction marks it mastered.

- [ ] **Step 2: Write failing storage tests**

Test valid round-trip, version `0` migration to version `1`, corrupt JSON backup under `sql-buddy-progress-corrupt-<timestamp>`, explicit reset, and a throwing storage adapter that falls back to in-memory state with `persistent: false`.

- [ ] **Step 3: Run and verify both suites fail**

Run: `npm test -- src/progress/rules.test.ts src/progress/storage.test.ts`

Expected: FAIL because progress modules do not exist.

- [ ] **Step 4: Implement progress transitions**

Use a versioned state with `version: 1`, `xp`, `streak`, `lastLearningDate`, per-question attempts/completion, per-chapter challenge completion, mistakes, and `lastRoute`. Expose pure functions:

```ts
createInitialProgress()
recordSubmission(state, event)
recordHint(state, questionId, localDate)
completeChallenge(state, chapterId, localDate)
isChapterUnlocked(state, chapterIndex)
isChallengeUnlocked(state, chapterId)
```

All date decisions receive an explicit `YYYY-MM-DD` value; pure rules must not call `new Date()`.

- [ ] **Step 5: Implement storage and provider**

`ProgressProvider` obtains the current local date in the UI boundary, delegates all transitions to pure rules, persists after each transition, exposes reset, and surfaces a non-blocking warning when persistence is unavailable.

- [ ] **Step 6: Run tests and commit**

Run: `npm test -- src/progress/rules.test.ts src/progress/storage.test.ts`

Expected: PASS.

```powershell
git add src/progress
git commit -m "feat: persist XP unlocks streaks and mistakes"
```

## Task 6: Build navigation, path, practice, mistakes, and stats pages

**Files:**
- Create: `src/app/hash-route.ts`
- Modify: `src/app/App.tsx`
- Create: `src/layout/AppShell.tsx`
- Test: `src/layout/AppShell.test.tsx`
- Create: `src/pages/LearnPage.tsx`
- Create: `src/pages/PracticePage.tsx`
- Create: `src/pages/MistakesPage.tsx`
- Create: `src/pages/StatsPage.tsx`
- Test: `src/pages/Pages.test.tsx`
- Create: `src/ui/PressableButton.tsx`
- Create: `src/ui/ProgressBar.tsx`
- Create: `src/ui/DatabaseBuddy.tsx`

- [ ] **Step 1: Write failing navigation/page tests**

Assert: `#/learn` has one “继续下一关” primary action; locked chapters cannot be opened; practice lists only unlocked skills; empty mistakes links back to learning; stats shows XP and streak; desktop and mobile navigations expose the same four destinations with accessible names.

- [ ] **Step 2: Run and verify failure**

Run: `npm test -- src/layout/AppShell.test.tsx src/pages`

Expected: FAIL because routes, shell, and pages are missing.

- [ ] **Step 3: Implement typed hash routing**

Support exactly:

```text
#/learn
#/practice
#/mistakes
#/stats
#/exercise/:chapterId/:questionId
#/challenge/:chapterId
```

Unknown routes redirect to `#/learn`; locked exercise or challenge routes render a locked explanation and a “返回学习路径” action.

- [ ] **Step 4: Implement pages against course and progress selectors**

The learn page presents the next incomplete question as the sole primary action. Practice cards show completed/total counts. Mistakes separate “待复习” and “已掌握”. Stats shows total XP, streak, completed questions, first-try count, and chapter progress; it also contains the destructive-looking but local-only reset action behind a confirmation dialog.

- [ ] **Step 5: Run tests and commit**

Run: `npm test -- src/layout/AppShell.test.tsx src/pages`

Expected: PASS.

```powershell
git add src/app src/layout src/pages src/ui
git commit -m "feat: add game-like learning navigation"
```

## Task 7: Build the complete exercise interaction

**Files:**
- Create: `src/ui/SqlToken.tsx`
- Create: `src/exercise/ClauseBoard.tsx`
- Create: `src/exercise/TokenBank.tsx`
- Create: `src/exercise/FeedbackPanel.tsx`
- Create: `src/pages/ExercisePage.tsx`
- Test: `src/exercise/ExercisePage.test.tsx`

- [ ] **Step 1: Write failing exercise tests**

With `filter-1`, assert that clicking `SELECT`, `employee_name`, `FROM`, `employees`, `WHERE`, `salary`, `>`, and `8000` creates ordered visible groups; submitting a wrong field preserves the answer and marks `SELECT`; deleting and replacing it produces success; using a hint adds the question to mistakes; arrow buttons and keyboard controls reorder without drag.

- [ ] **Step 2: Run and verify failure**

Run: `npm test -- src/exercise/ExercisePage.test.tsx`

Expected: FAIL because exercise UI components are missing.

- [ ] **Step 3: Implement the exercise state machine**

Use explicit phases:

```ts
type ExercisePhase = 'building' | 'incorrect' | 'correct'
```

`building` permits editing and submission; `incorrect` preserves editing and displays clause feedback; `correct` freezes the answer and displays XP/next actions. Hint clicks reveal only the next configured hint. Submission calls `validateAnswer` once and dispatches one progress event.

- [ ] **Step 4: Implement accessible token controls**

Each bank token is a button. Each placed token announces its clause and position, and exposes “前移”, “后移”, and “删除” buttons. Semantic blocks expose labelled slot buttons and filter slot choices by accepted token kind. Do not use color as the sole clause or error indicator.

- [ ] **Step 5: Run exercise and pure-module suites, then commit**

Run:

```powershell
npm test -- src/exercise/ExercisePage.test.tsx src/composer src/validation src/progress
```

Expected: PASS.

```powershell
git add src/exercise src/pages/ExercisePage.tsx src/ui/SqlToken.tsx
git commit -m "feat: add click-to-compose SQL exercises"
```

## Task 8: Add graduation challenges and external hand-writing handoff

**Files:**
- Modify: `src/exercise/TokenBank.tsx`
- Modify: `src/pages/ExercisePage.tsx`
- Modify: `src/pages/LearnPage.tsx`
- Test: `src/exercise/ChallengeFlow.test.tsx`

- [ ] **Step 1: Write failing challenge tests**

Assert the challenge is locked before three base questions, unlocked afterward, hides hints, contains more distractors, and shuffles deterministically for a supplied seed. Correct completion shows “去牛客手写同类题”; the link opens in a new tab with `rel="noreferrer"`; challenge completion persists independently of external navigation.

- [ ] **Step 2: Run and verify failure**

Run: `npm test -- src/exercise/ChallengeFlow.test.tsx`

Expected: FAIL because challenge behavior is absent.

- [ ] **Step 3: Implement deterministic challenge mode**

Derive challenge tokens from the chapter question plus configured chapter distractors. Implement `shuffleWithSeed<T>(items, seed)` without `Math.random()` so tests and reloads remain reproducible for the session. Hide the hint control in challenge mode, grant no repeatable XP, and persist completion before rendering the external link.

- [ ] **Step 4: Run tests and commit**

Run: `npm test -- src/exercise/ChallengeFlow.test.tsx src/progress`

Expected: PASS.

```powershell
git add src/exercise src/pages
git commit -m "feat: add chapter graduation challenges"
```

## Task 9: Apply the approved purple/cyan visual system and responsive accessibility

**Files:**
- Create: `src/styles/tokens.css`
- Create: `src/styles/global.css`
- Modify: `src/main.tsx`
- Modify: all files under `src/layout`, `src/ui`, `src/pages`, and `src/exercise` only to add semantic class names and state attributes
- Test: `src/app/accessibility.test.tsx`

- [ ] **Step 1: Write failing accessibility tests**

Assert every navigation landmark has a label, every progress bar has `aria-valuenow`, token reorder controls have accessible names, modal focus returns to its trigger, feedback has an `aria-live` region, and reduced-motion styling is present in the loaded stylesheet.

- [ ] **Step 2: Run and verify failure**

Run: `npm test -- src/app/accessibility.test.tsx`

Expected: FAIL until semantics and styling hooks exist.

- [ ] **Step 3: Implement the design tokens**

Define the approved values:

```css
:root {
  --violet-600: #7c3aed;
  --violet-800: #5b21b6;
  --cyan-400: #22d3ee;
  --cyan-600: #0891b2;
  --amber-400: #fbbf24;
  --ink: #29243d;
  --canvas: #faf9fe;
  --line: #eeeaf6;
  --success: #16a34a;
  --danger: #dc2626;
  --radius-sm: 0.75rem;
  --radius-md: 1rem;
  --radius-lg: 1.375rem;
  --press-depth: 0.375rem;
}
```

Use a rounded Chinese system stack for UI text and `ui-monospace, "Cascadia Code", Consolas, monospace` for SQL. Pressable controls move down by the thickness of their bottom border. Provide `:focus-visible`, `@media (prefers-reduced-motion: reduce)`, and minimum 44×44px interactive targets.

- [ ] **Step 4: Implement responsive layouts**

At desktop widths, render left navigation, centered content, and right status rail. Below 900px hide the right rail. Below 680px switch to one column, fixed bottom navigation, stacked exercise regions, and a bottom check-answer bar with safe-area padding. Verify no element sets a fixed content width larger than the viewport.

- [ ] **Step 5: Run tests, build, and commit**

Run:

```powershell
npm test
npm run build
```

Expected: all unit/component tests pass and production build succeeds.

```powershell
git add src
git commit -m "feat: apply responsive SQL搭子 design system"
```

## Task 10: Add Playwright end-to-end coverage and perform final verification

**Files:**
- Create: `playwright.config.ts`
- Create: `e2e/learning-flow.spec.ts`
- Create: `e2e/mobile-flow.spec.ts`
- Modify: `package.json`
- Modify: `.gitignore`

- [ ] **Step 1: Install Playwright Test and Chromium**

Run:

```powershell
npm install -D @playwright/test@latest
npx playwright install chromium
```

Expected: Playwright installs without error and `npx playwright --version` prints a version.

- [ ] **Step 2: Configure desktop and mobile projects**

Set `webServer.command` to `npm run dev -- --host 127.0.0.1`, `webServer.url` to `http://127.0.0.1:5173`, reuse the server outside CI, run Chromium desktop at 1365×768 and a mobile Chromium project using a 390×844 viewport.

- [ ] **Step 3: Write the failing desktop flow**

The test must clear storage, open `#/learn`, enter `filter-1`, submit a deliberately wrong `SELECT` field, verify the marked clause, correct it, verify 10 XP for a retry, reload, and verify completion and XP persist.

- [ ] **Step 4: Write the failing mobile flow**

The test must verify bottom navigation, open the practice page, enter an unlocked exercise, complete it using click tokens, and assert the viewport has no horizontal overflow:

```ts
expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true)
```

- [ ] **Step 5: Run E2E tests and fix only observed failures**

Run: `npm run e2e`

Expected: desktop and mobile projects pass in Chromium.

- [ ] **Step 6: Run the complete verification suite**

Run:

```powershell
npm test
npm run coverage
npm run build
npm run e2e
git status --short
```

Expected: unit/component tests pass; coverage completes; build succeeds; both E2E tests pass; only intentional documentation/session files remain untracked.

- [ ] **Step 7: Commit final verification assets**

```powershell
git add package.json package-lock.json playwright.config.ts e2e .gitignore
git commit -m "test: cover desktop and mobile learning flows"
```

## Implementation constraints

- Preserve the approved design spec at `docs/superpowers/specs/2026-08-31-sql-click-learning-design.md`.
- Do not copy 牛客 question prose, sample tables, screenshots, or answers verbatim.
- Do not add a backend, SQL engine, authentication, router dependency, animation library, component library, or global state library.
- Do not auto-correct token or clause order.
- Do not make drag-and-drop the only reorder method.
- Do not award repeatable XP for replaying a completed question.
- Keep course data, pure rules, storage, and React rendering in separate modules.

## Final manual review checklist

- The page feels bright, rounded, and game-like while using the approved purple/cyan/amber system and original database character.
- The primary home action is unambiguous.
- A learner can complete a question without typing SQL.
- Wrong answers remain editable and identify the failing clause without revealing the complete solution.
- Refreshing the page preserves all progress.
- Mobile navigation and the fixed exercise action area do not cover content.
- Keyboard-only users can add, remove, fill, and reorder tokens.
- The external practice link is clearly labelled as leaving the site.
