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
