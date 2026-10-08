# Daily Quests Implementation Plan

> For agentic workers: REQUIRED SUB-SKILL: Use executing-plans for inline execution. The requested 5.6 Luna model is unavailable to the collaboration tool; perform implementation and review inline without substituting agents.

**Goal:** Show two daily learning tasks and persist a manually claimed, once-per-Beijing-day 5-gem bonus without altering existing rewards.

**Architecture:** Derive task facts from confirmed lesson reward entries plus immutable historical learning dates. Add a `quest` ledger kind, reuse the progress coordinator and SQLite snapshot protocol, and render a small homepage card. Preserve version 2 and all old accounts. Query-result demonstrations are a later stage.

**Tech Stack:** React 19, TypeScript, Vitest/Testing Library, Node.js/SQLite, Playwright.

## Task 1 — Pure rules and persistence validation

- [x] Add failing cases to `src/progress/growth/ledger.test.ts` for a fixed 5-gem `quest:date` entry and invalid amounts/keys.
- [x] Create `src/progress/quests/daily-quests.test.ts`: two distinct confirmed ordinary questions; a historical completion or prior-day mistake qualifies as review; new-user fallback stays stable; hint/wrong/challenge/repetition do not count; dates, accessible IDs, immutability, and once-only manual claims.
- [x] Run `npm run test:client -- src/progress/growth/ledger.test.ts src/progress/quests/daily-quests.test.ts` and observe missing behavior.
- [x] Implement `daily-quests.ts` interfaces, derived progress/recommendations, pure claim, and historical claim validation; extend `growth/types.ts` and `growth/ledger.ts` with the new fixed reward.
- [x] Add tests in `server/progress/service.test.ts` for saved/reloaded claims, stale revisions and unsupported rewards; integrate shared proof validation into `src/progress/migrations.ts`.
- [x] Run the focused client and server suites; inspect compatibility with existing version-2 states.

## Task 2 — Transactional claim action

- [x] Add failing tests in `src/progress/quests/claim-provider.test.tsx` using the real provider/coordinator: persisted result, concurrent clicks, read-only rejection, clock reversal, failed save, conflict replay and disposal.
- [x] Add `claimDailyQuests()` to `src/progress/ProgressProvider.tsx`, returning the committed claim result only after persistence. Keep its callbacks stable and expose existing pending/error state.
- [x] Run provider/coordinator tests and verify unchanged XP, streak and freeze balances.

## Task 3 — Homepage card

- [x] Add `src/ui/DailyQuests.test.tsx` first: empty/progress/ready/claimed states, accessible links, manual claim, error/retry, read-only mode and midnight reset.
- [x] Extract the already tested UI date logic to `src/progress/use-beijing-date.ts`, reuse it from `review/use-review-plan.ts`, and implement `src/ui/DailyQuests.tsx` with existing icon, buddy, progress and pressable components.
- [x] Integrate only into `src/pages/LearnPage.tsx`; append scoped styles in `src/styles/global.css`. Use separate icon/number lanes, clamped progress and 44px controls.
- [x] Run daily-card, review and page tests; keep the original first-learning primary action unchanged.

## Task 4 — Browser delivery and review

- [x] Add `e2e/daily-quests.spec.ts` and include it in both projects in `playwright.v3.config.ts`. Complete real click-composed SQL, manually claim, reload, verify API balances and duplicate safety; cover history, answer viewing and offline behavior.
- [x] Stop only the known normal development server before E2E. Run `npm test`, `npm run build`, and `npm run e2e` against the dedicated `test-results/` database.
- [x] Inspect desktop and 390px screenshots, touch target bounds and overflow. Review diffs against this specification; repair regressions with failing tests first.
- [x] Document rules in `README.md`, mark this plan with evidence and run `git diff --check`.
- [x] Restore development preview using `data/sql-buddy.sqlite`, verify health, and hand off the daily-task stage. Do not erase the original worktree/database or merge unrequested future stages.

## Evidence and review notes

- Baseline: 773 tests passed (549 client + 224 server).
- Reward entry RED: the new fixed-amount ledger assertion returned false; rule module was absent. GREEN: 21 rule/ledger tests passed.
- Provider RED: seven claim tests failed because the action was absent. GREEN: provider/coordinator/rule selection passed 48 tests.
- Card RED: eight tests failed against the empty component; GREEN: card/review/page/date selection passed 31 tests. Scoped the status assertion to avoid counting the test balance output as a second live region.
- Full unit suites: 582 client + 227 server = 809 passed. Type check, frontend bundle and server bundle passed after making the task mode union explicit.
- Daily browser selection: 12 passed across desktop and 390px. Included successful real SQL, historical review, non-success actions, committed-but-lost response, stale tabs and offline reconnection. Screenshot bounds account for subpixel transform rounding without reducing the CSS 44px target.
- Inline review followed the code-reviewer checklist. No independent agent was substituted for the unavailable requested model. Rule ownership, canonical snapshots, account approval, revision replay, and reduced-motion styles reuse existing boundaries. Network errors correctly remount the existing offline gate; reconnection restores the authoritative claim, rather than attempting an offline retry.
- Only the dedicated E2E database is rebuilt. The original `data/sql-buddy.sqlite` retained its 57,344-byte size and original timestamp during testing.
- Final full browser run: 69 passed, 1 intentionally skipped (mobile account-menu case on the desktop project), 0 failed. Final build and whitespace check passed.
- Normal preview restored at `http://127.0.0.1:5173/#/learn`; proxied API health returned `ok: true` and the page returned HTTP 200. Branch `codex/learning-enhancements` remains isolated from master pending integration choice.
