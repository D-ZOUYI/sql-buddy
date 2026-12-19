# Repository Guidelines

## Project Structure & Module Organization

This repository is a React 19 + TypeScript + Vite SQL learning app with a Node.js + SQLite account backend.

- `src/app/`, `src/layout/`, and `src/pages/` contain routing, layout, and pages.
- `src/course/` holds course data; `src/composer/`, `src/exercise/`, and `src/validation/` handle SQL assembly and checking.
- `src/auth/` and `src/admin/` contain account access and review UI; `src/api/` provides shared transport.
- `src/progress/` owns rewards, streaks, migrations, and per-account cloud synchronization in `remote/`.
- `server/` separates HTTP, authentication, review, SQLite repositories, and scripts.
- `src/ui/` contains reusable components; CSS lives in `src/styles/`.
- Unit tests live beside implementation files as `*.test.ts` or `*.test.tsx`; browser flows are in `e2e/`.
- `public/` contains assets, including `public/images/growth/`; `docs/` contains plans.

## Task Router

1. Assign exactly one primary module per task. When several rows match, choose the owner of the requested behavior or rule. A page that calls it does not make a second primary module.
2. Add up to two related modules only when a concrete dependency, shared contract, or regression risk requires them. If more than two are needed, split the work into smaller tasks and route each separately.
3. By default, read only the primary module's linked spec, the target code, and the tests for the affected behavior. Pick the relevant files from the listed entry points. For a related module, read only the contract, code, or test needed to resolve the dependency.
4. Keep full project progress, other indexes, historical records, and implementation plans out of the default reading set. Consult a specific record only when needed to answer a concrete question left open by the current spec, code, and tests.
5. Before building a new UI area or revising an existing one, route the task, read the primary module's spec, and consult the applicable `DESIGN.md` or feature design document. Reuse its UI patterns and existing style tokens. If this checkout lacks the root design reference, read it with `git show master:DESIGN.md`.

| Primary module | Choose it when changing | Code entry points | Spec |
| --- | --- | --- | --- |
| Course content | Lessons, difficulty, hints, or reference answers | [`src/course/`](src/course/), [`ReferenceAnswer.tsx`](src/exercise/ReferenceAnswer.tsx) | [Difficulty and answers](docs/superpowers/specs/2026-10-08-difficulty-and-solutions-design.md) |
| Exercise | Token assembly, answer checking, or exercise feedback | [`src/composer/`](src/composer/), [`src/validation/`](src/validation/), [`ExercisePage.tsx`](src/pages/ExercisePage.tsx), [`FeedbackPanel.tsx`](src/exercise/FeedbackPanel.tsx) | [Click-to-build exercises](docs/superpowers/specs/2026-08-31-sql-click-learning-design.md) |
| Query demos | Walkthrough data, controls, or unlock rules | [`src/course/query-demo/`](src/course/query-demo/), [`QueryDemo.tsx`](src/exercise/QueryDemo.tsx), [`ExercisePage.tsx`](src/pages/ExercisePage.tsx) | [Query demos](docs/superpowers/specs/2026-10-08-query-demos-design.md) |
| Growth | General XP, gems, streaks, or streak protection | [`src/progress/growth/`](src/progress/growth/), [`rules.ts`](src/progress/rules.ts) | [Rewards](docs/superpowers/specs/2026-09-03-sql-v2-rewards-design.md) |
| Daily quests | Daily quest targets, bonus amount, claims, or display | [`src/progress/quests/`](src/progress/quests/), [`DailyQuests.tsx`](src/ui/DailyQuests.tsx) | [Daily quests](docs/superpowers/specs/2026-10-08-daily-quests-design.md) |
| Smart review | Review scheduling or mistake recommendations | [`src/progress/review/`](src/progress/review/), [`MistakesPage.tsx`](src/pages/MistakesPage.tsx) | [Smart review](docs/superpowers/specs/2026-10-08-smart-review-design.md) |
| Accounts | Sign-in, registration, or administrator approval | [`src/auth/`](src/auth/), [`src/admin/`](src/admin/), [`auth route`](server/routes/auth.ts), [`admin route`](server/routes/admin.ts) | [Accounts](docs/superpowers/specs/2026-09-28-sql-v3-accounts-design.md) |
| Progress sync | Progress storage, offline behavior, or cloud sync | [`src/progress/remote/`](src/progress/remote/), [`migrations.ts`](src/progress/migrations.ts), [`server/progress/`](server/progress/) | [Accounts and cloud progress](docs/superpowers/specs/2026-09-28-sql-v3-accounts-design.md) |
| App shell | Shared navigation, layout, or site-wide styling | [`hash-route.ts`](src/app/hash-route.ts), [`src/layout/`](src/layout/), [`src/styles/`](src/styles/) | [Visual refresh](docs/superpowers/specs/2026-09-02-visual-refresh-design.md) |

Keep feature-specific UI with its feature module. For repository guidance or a task outside the table, use the affected document or its owning directory as the single primary scope. If there is no corresponding spec, use the target files and tests where present.

## Writing Specs

Draft specs in free form by default. Choose headings and depth that fit the module. Keep the spec focused on stable behavior, important boundaries, and how to verify changes. Include compatibility and rollback details when a change affects stored data, permissions, or rewards. Keep implementation steps and project history in their own records.

## Build, Test, and Development Commands

Run from the repository root:

```powershell
npm run dev       # Start Vite and the Node API
npm run admin:create # Interactively create an approved administrator
npm test          # Run client and server Vitest suites
npm run coverage  # Run Vitest with V8 coverage reporting
npm run build     # Type-check and bundle client/server
npm start         # Run the built Node service
npm run e2e       # Prepare an isolated database and run desktop/mobile Playwright
```

Use the Node.js versions specified by `package.json`. Run `npm install` after dependency changes.

## Coding Style & Naming Conventions

Use two-space indentation, strict TypeScript, function components, readonly props, semantic HTML, and existing CSS variables. Components use `PascalCase` (`GrowthStatus.tsx`); utilities follow existing descriptive names (`hash-route.ts`). Keep reward rules in `src/progress/`, not UI components. Use `apply_patch`. Do not commit generated builds, coverage, or test results.

## Testing Guidelines

Add colocated Vitest coverage for every behavior change. Prefer Testing Library roles and accessible names. Cover responsive flows with desktop and 390px mobile Playwright projects. Before a PR, run `npm test`, `npm run build`, and relevant E2E tests; no fixed coverage threshold is configured.

## Commit & Pull Request Guidelines

Use Conventional Commits such as `feat: add streak protection shop`, with focused commits. PRs should describe changes, verification, relevant plans/issues, limitations, and screenshots for UI work. Preserve unrelated working-tree changes.

## Security & Configuration

Read `README.md` for environment variables and SQLite backup procedures; `.env` is not automatically loaded. Never commit credentials, database files, or session state. Keep learning mutations behind approved-account checks, preserve revision-conflict protection, and keep offline caches read-only. E2E cleanup must target only the dedicated database under `test-results/`.
