# Smart Review Implementation Plan

> Execute inline using executing-plans in the existing `feature/sql-learning-mvp` worktree. Preserve the earlier authentication, visual, course-expansion and difficulty changes. No subagents, database reset, schema migration, or unrelated commits.

**Goal:** Recommend up to five due reviews with mistake priority and increasing intervals, using existing account snapshots without changing rewards.

**Architecture:** A pure scheduler derives successful dates and due items from existing completion/mistake/ledger records. A small React date hook updates the Beijing-day boundary without mutating progress. Shared review presentation powers a secondary learning-path summary and the detailed mistakes-page schedule; exercise routing and submission remain unchanged.

**Tech Stack:** React 19, TypeScript, Vitest/Testing Library, Playwright desktop and 390px mobile.

## Task 1: Pure scheduling

Create `src/progress/review/scheduler.ts` and `scheduler.test.ts`.

- [x] Test the baseline, then write and run failing scheduling tests:

```ts
const learned = recordSubmission(createInitialProgress('2026-10-01'), {
  questionId: 'filter-1', correct: true, localDate: '2026-10-01',
})
expect(buildReviewPlan(learned, '2026-10-01').upcoming[0].dueOn).toBe('2026-10-02')
expect(buildReviewPlan(learned, '2026-10-02').due[0].question.id).toBe('filter-1')
```

Run: `npx vitest run src/progress/review/scheduler.test.ts --reporter=dot`; expect missing module/function failure before implementation.

- [x] Implement these public types and API:

```ts
interface ReviewItem {
  readonly chapter: CourseChapter
  readonly question: SqlQuestion
  readonly reason: 'mistake' | 'spaced'
  readonly dueOn: string
  readonly intervalDays: number
  readonly successfulDays: number
  readonly overdueDays: number
}
interface ReviewPlan {
  readonly due: readonly ReviewItem[]
  readonly upcoming: readonly ReviewItem[]
}
export const REVIEW_INTERVALS = [1, 3, 7, 14, 30] as const
export const buildReviewPlan = (state: ProgressState, today: string): ReviewPlan
```

Walk known unlocked course questions only. Collect `firstCompletedOn`, mastered mistake dates and lesson `first`/`review` ledger dates in a `Set`, filtering dates later than `today` and at/before a recorded error. For pending mistakes, use `addDays(lastErrorOn, 1)` and reason `mistake`; otherwise schedule from the latest confirmed successful date using the interval at `Math.min(Math.max(successfulDays - 1, 0), 4)`. Partition by `dueOn <= today`. Sort due items by mistake first, ascending due date, stable course order; sort upcoming by ascending date, stable course order. Never use all submission dates as correct evidence or mutate input.

- [x] Cover [1,3,7,14,30,30], repeated same-day correct submissions, wrong/hint records, completed-read-only answer behavior, legacy dates without a ledger, unknown IDs, locked chapters, future records, cross-month/leap dates, priority ties and input immutability. Re-run scheduler and original progress tests; expect zero failures.

## Task 2: Date and review presentation

Create `src/progress/review/use-review-plan.ts`, `src/ui/SmartReview.tsx`, `src/ui/SmartReview.test.tsx`; modify `src/pages/LearnPage.tsx`, `src/pages/MistakesPage.tsx`, `src/styles/global.css`.

- [x] Write failing component tests for summary counts, five-item cap, next dates, distinct link names, no progress writes, read-only copy, empty state and preserving the sole daily primary action. Verify absent UI fails before editing pages.
- [x] Create the read-only hook contract:

```ts
const { state, readOnly } = useProgress()
const [today, setToday] = useState(() => beijingDate(new Date()))
// Schedule the next Beijing midnight; refresh on visible/pageshow and clean up.
return { plan: buildReviewPlan(state, today), today, readOnly }
```

Update only the local date state, not progress. Use `millisecondsToMidnight` for the timeout. On visibility restoration/pageshow recompute and reschedule. Test crossing midnight and cleanup with fake timers.

- [x] Add `SmartReviewSummary` on the learning path immediately after `TodayLearningCard`, and `SmartReviewSchedule` before the old pending/mastered sections. Reuse `AppIcon`, `PressableButton`, `DifficultyBadge`. Summary links to `#/mistakes` with secondary tone and `data-action="smart-review"`. Due entries use `aria-label={`复习 ${question.title}`}` and the ordinary exercise route from `formatRoute`. Show reason/date/difficulty, cap at 5, explain excess items are replaced as users complete them. Upcoming entries show at most 5 dates without advertising them as due. Keep old mistake links and empty-state learning action unchanged.
- [x] Append scoped review CSS using existing blue/mint/amber/body variables. Use a meaningful ordered recommendation list and actual date labels; responsive rows wrap on mobile with 44px minimum links. Do not modify global fonts, login layout, composer, reward rules or question grade order.
- [x] Run UI/hook/page/answer tests and inspect no-write snapshots. All must pass.

## Task 3: Browser verification and handoff

Create `e2e/smart-review.spec.ts`, update only `playwright.v3.config.ts` test matching and `README.md` feature documentation.

- [x] Use isolated approved learner fixtures. Seed previous-day correct records and wrong records through the existing revision-aware API, without changing ordinary accounts. Verify learning-path count, a mistake-first list, navigation by `复习 …`, correct submission removing the item and adding only the original 5 XP review reward, preserved pending/mastered records and reload restoration. Include desktop and 390px viewport checks and screenshots.
- [x] Run `npm test`, `npm run build`, and relevant E2E with two browser workers. Stop only the known dev session if ports are occupied, then restore it using `data/sql-buddy.sqlite`.
- [x] Inspect screenshots, review changed-file diffs, run `git diff --check`, record actual verification counts, and provide the running preview. Report smart review as stage one; daily quests and query-result demonstrations remain subsequent scoped tasks.

## Verification — 2026-10-08

- Before implementation: `npm test` passed 743 tests. Scheduler, date-hook and component tests first failed on absent modules before production code was written.
- Scheduler plus original progress-rule checks: 31 passed. Focused presentation/date/answer regression checks: 24 passed.
- Final `npm test`: 548 client + 224 server = 772 passed, across 76 files. No authentication, reward, synchronization or schema behavior was changed.
- Final `npm run build`: passed client/server type checks and both production builds.
- `npm run e2e -- smart-review.spec.ts difficulty-and-solutions.spec.ts course-expansion.spec.ts learning-flow.spec.ts mobile-flow.spec.ts`: 24 passed with two workers. All browser data stayed in `test-results/sql-buddy-e2e.sqlite`.
- Inspected desktop/mobile `smart-review-schedule.png` and mobile `upcoming-review.png`: readable ordering, wrapping dates and no page overflow. Browsing does not change learning fields; a genuine later-day correct submission yields only the existing 5 XP; viewing an incomplete answer leaves the mistake pending without rewards.
- Reviewed changed code and `git diff --check`: passed. Existing unrelated edits and the active `feature/sql-learning-mvp` worktree were preserved without commit, merge or push.
- Restored `npm run dev` with the existing `data/sql-buddy.sqlite`. Preview: `http://127.0.0.1:5173/#/learn`; proxied API health returns `ok: true`, and the page returns HTTP 200.
- This completes smart-review stage one. Daily quests and query-result demonstrations remain subsequent stages.
