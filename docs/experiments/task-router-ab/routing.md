## Route work by ownership

Choose the module that owns the requested behavior. Read its entry point, relevant tests and listed spec. Follow related modules only to verify a shared contract.

| Behavior | Entry point | Spec |
| --- | --- | --- |
| Exercise assembly, submit and feedback | `src/pages/ExercisePage.tsx`, `src/exercise/` | `docs/superpowers/specs/2026-08-31-sql-click-learning-design.md` |
| Query demos | `src/course/query-demo/`, `src/exercise/QueryDemo.tsx` | `docs/superpowers/specs/2026-10-08-query-demos-design.md` |
| Accounts and progress sync | `src/auth/`, `src/progress/remote/`, `server/progress/` | `docs/superpowers/specs/2026-09-28-sql-v3-accounts-design.md` |
| Growth and review | `src/progress/growth/`, `src/progress/review/` | `docs/superpowers/specs/2026-09-03-sql-v2-rewards-design.md`, `docs/superpowers/specs/2026-10-08-smart-review-design.md` |
| Shared layout and navigation | `src/layout/`, `src/app/hash-route.ts` | `docs/superpowers/specs/2026-09-02-visual-refresh-design.md` |

Before changing UI, read `DESIGN.md` and the applicable feature spec. Reuse established components and style tokens.
