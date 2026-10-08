# Difficulty and Reference Solutions Implementation Plan

> Execute inline in the existing feature worktree. Preserve unrelated authentication, visual-refresh and course-expansion work; do not reset the account database or create a new worktree.

**Goal:** Grade all 36 lessons, order each chapter from easier to harder, and expose complete reference SQL for medium-and-above ordinary lessons without granting completion or rewards.

**Architecture:** Required question metadata and pure course helpers own ranking and SQL rendering. A `viewAnswer` progress transaction reuses `recordHint` to save pending review before revealing incomplete answers, and rechecks completion against the latest snapshot. Completed answers remain read-only. Small presentation components provide badges and an accessible confirmation/solution panel.

**Tech Stack:** React 19, strict TypeScript, Vitest/Testing Library, Node SQLite test oracle, Playwright desktop and 390px mobile.

## Task 1: Rating and ordering

Files: `src/course/types.ts`, `src/course/difficulty.ts`, `src/course/index.ts`, `src/course/validate-course.ts`, all eight chapter files, `src/course/difficulty.test.ts`, two inline validation fixtures.

- [x] Write tests for valid ratings on all questions, non-decreasing chapters, unchanged chapter/lesson IDs and original challenge bases.
- [x] Run `npx vitest run src/course/difficulty.test.ts --reporter=dot`; observe missing metadata/order failures.
- [x] Define `QuestionDifficulty = 'intro' | 'easy' | 'medium' | 'hard' | 'expert'` and the Chinese label map. Use rank order `['intro', 'easy', 'medium', 'hard', 'expert']`; sort a copied question array so chapter source objects are not mutated. Annotate each question, validate levels and chapter order, and update the two synthetic typed fixtures.
- [x] Re-run course configuration, expansion and difficulty tests. Verify `deriveChapterChallenge(chapter).baseQuestion.id` remains the original final lesson for each chapter.

## Task 2: Reference SQL

Files: `src/course/reference-solution.ts`, `src/course/reference-solution.test.ts`, `server/course/content.test.ts`.

- [x] Write tests for ordered semantic slots, repeated JOIN, derived tables, multi-column SELECT punctuation and malformed patterns.
- [x] Run the focused tests and observe absence of the renderer.
- [x] Render the first accepted pattern into clause lines; consume semantic-slot IDs separately from placements, and insert commas only between adjacent select expressions in legacy patterns. Return `{ sql, clauses }`, with each clause carrying its configured explanation. End SQL with a semicolon; never execute it in the browser.
- [x] Execute all 36 reference queries in memory SQLite; compare the 24 new lessons to existing independently specified expected rows. Re-run renderer and content tests.

## Task 3: Badges and reveal interaction

Files: `src/ui/DifficultyBadge.tsx`, `src/exercise/ReferenceAnswer.tsx`, their tests, `src/pages/{LearnPage,PracticePage,MistakesPage,ExercisePage}.tsx`, `src/pages/DifficultyPages.test.tsx`, `src/progress/ProgressProvider.tsx`, `src/styles/global.css`.

- [x] Write UI tests for confirmation/cancellation, pending-review persistence, zero automatic XP/completion, save failure, completed read-only viewing, offline-disabled incomplete viewing and challenge exclusion.
- [x] Run the UI tests against the old page to verify the missing controls fail.
- [x] Show readable text badges using existing blue/mint/amber/violet/red tones; keep question-link accessible names stable. Use `difficultyRank(question.difficulty) >= difficultyRank('medium')` for eligibility. Add “由易到难” descriptions without changing chapter locks.
- [x] Reuse existing focus trapping/body-scroll helpers for an answer confirmation dialog. Call `actions.viewAnswer(question.id)` only when the question is not already completed; expose SQL/parsed explanations only after acceptance. View completed answers without progress writes. Hide controls in challenge mode and allow the learner to collapse the panel.
- [x] Run focused UI/page/regression tests. Keep the original hint, composer, answer validator and reward calculations unchanged.

## Task 4: End-to-end verification

Files: `e2e/difficulty-and-solutions.spec.ts`, `playwright.v3.config.ts`, `README.md`.

- [x] Add desktop/mobile tests for graded navigation, confirmed reveal, unchanged answer board/attempts/XP, restored pending-review record, manual completion after reveal and completed-answer review. Use isolated learner fixtures.
- [x] Run `npm test` and `npm run build`.
- [x] Run relevant Playwright suites with `SQL_BUDDY_DB_PATH` restricted to `test-results/sql-buddy-e2e.sqlite`; do not stop unrelated processes. If the existing normal dev server occupies the test ports, stop only the known dev session created by this chat, then restart it after tests.
- [x] Inspect screenshots and changed-file diffs, record verification, and provide the running preview link.

## Verification — 2026-10-08

- `npm test`: 519 client tests and 224 server tests passed (743 total).
- `npm run build`: client/server type checks and bundles passed after adding the page tests.
- `npm run e2e -- difficulty-and-solutions.spec.ts course-expansion.spec.ts learning-flow.spec.ts mobile-flow.spec.ts --workers=2`: all 20 desktop/mobile checks passed. Includes six new difficulty/solution flows plus course, reward, icon and original learning regressions.
- Inspected desktop and 390px mobile answer screenshots, including a long derived-table query. SQL scrolls inside its panel; the document remains within viewport width. `git diff --check` passed.
- Initial browser startup attempted login before API readiness; the V3 configuration now waits for proxied `/api/health`. Browser accessibility descriptions insert spacing between hidden and visible badge text, so assertions allow equivalent whitespace. Six concurrent browser workers exhausted some animated-flow timeouts; the successful bounded run used two workers, now the configuration default, without forcing clicks or disabling animations.
- Restored the normal dev server using the existing `data/sql-buddy.sqlite`; no account database reset or schema change. Preview: `http://127.0.0.1:5173/#/learn`.
