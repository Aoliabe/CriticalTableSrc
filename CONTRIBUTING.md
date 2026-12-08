# Contributing to CriticalTable

Thanks for helping. CriticalTable is MIT licensed, and by sending a pull request you agree that your contribution is
released under the same license (see [LICENSE](LICENSE)).

## Getting started

- Node 24 and MySQL 8.
- `npm install` at the root, then `npm run server` and `npm run dev`.
- The database is created by the server on start (`apps/server/src/schema.ts`). Every schema change also gets a numbered
  file in `apps/server/migrations/` and a row in its README.

## Before opening a pull request

- `npm run typecheck` and `npm test` pass (the server tests start a throwaway MySQL; set `MYSQLD_PATH`, or
  `TEST_DB_HOST` / `TEST_DB_PORT` / `TEST_DB_USER` / `TEST_DB_PASSWORD` to use an existing server).
- Run `npm run test:e2e` when you change something a player sees.
- Keep one change per pull request, and say what it does and why.

## How the code is laid out

- `apps/web` – the React pages (Vite, multi-page).
- `apps/server` – Express and Socket.IO. Each feature in `src/features/<name>` has routes, a service and a repository:
  SQL lives only in repositories and `schema.ts`, services don't import Express or the database, and features don't
  import each other (`app.ts` wires them). `test/layers.test.ts` checks these rules.
- `packages/shared` – types and rules used by both sides.

## Style

- English for code, comments and commit messages.
- Words a player sees on the profile go into `apps/web/src/i18n/wordings.csv` (key, English, Português).
- No instruction texts inside the pages: the interface should explain itself.
- Keep each file's line endings.

## Content and safety

- Never commit secrets (`.env`), personal data or copyrighted game material.
- Report security problems privately to criticaltablevtt@gmail.com instead of opening a public issue.
