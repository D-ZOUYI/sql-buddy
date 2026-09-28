# Repository Guidelines

## Project Structure & Module Organization

This repository is a React 19 + TypeScript + Vite SQL learning app.

- `src/app/`, `src/layout/`, and `src/pages/` contain routing, shell layout, and page-level features.
- `src/course/` holds the SQL course and chapter data; `src/composer/`, `src/exercise/`, and `src/validation/` implement token assembly, exercise UI, and answer checking.
- `src/progress/` owns local persistence, growth rewards, streaks, calendar state, and migrations.
- `src/ui/` contains reusable visual components; shared CSS lives in `src/styles/`.
- Unit tests live beside implementation files as `*.test.ts` or `*.test.tsx`; browser flows are in `e2e/`.
- Static assets belong in `public/` (for example, `public/images/growth/`). Product notes and plans live in `docs/`.

## Build, Test, and Development Commands

Run these from the repository root:

```powershell
npm run dev       # Start the Vite development server
npm test          # Run the Vitest unit/component suite
npm run coverage  # Run Vitest with V8 coverage reporting
npm run build     # Type-check and create the production bundle
npm run e2e       # Run Playwright browser tests
```

Use Node.js 22.22.2 or newer as specified by `package.json`. Run `npm install` after dependency changes.

## Coding Style & Naming Conventions

Use two-space indentation, TypeScript strict mode, and React function components. Name components and files in `PascalCase` (`GrowthStatus.tsx`), utilities in `camelCase` (`hash-route.ts`), and tests with the implementation name plus `.test`. Prefer explicit types, readonly props, semantic HTML, and existing CSS custom properties. Keep reward rules and persistence in `src/progress/`; UI components should consume actions and receipts rather than duplicate business logic. Use `apply_patch` for focused edits and avoid committing generated output such as `dist/`, `coverage/`, or `test-results/`.

## Testing Guidelines

Add or update a focused Vitest test beside every behavior change. Use Testing Library roles and accessible names instead of implementation-only selectors. Add Playwright coverage for responsive or multi-page behavior, including both desktop and 390px mobile layouts when relevant. Before opening a PR, run `npm test`, `npm run build`, and the relevant `npm run e2e` project.

## Commit & Pull Request Guidelines

Follow the existing Conventional Commit style: `feat:`, `fix:`, `test:`, or `docs:` followed by a concise imperative summary (for example, `feat: add streak protection shop`). Keep commits small and single-purpose. Pull requests should describe the user-visible change, list verification commands, link any relevant plan or issue, and include screenshots for visual changes. Preserve unrelated working-tree changes and call out any known limitations.
