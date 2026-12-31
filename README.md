# VIORA

Evidence-based fitness, nutrition, meal planning, and health intelligence platform built with deterministic math engines, confidence-aware tracking, and explainable AI coaching.

## Core Modules

- **`/dashboard`** — Live command hub syncing daily logs, streak tracking, nutrition macros, 7-day training volume, current weekly meal plan progress, and AI Coach shortcuts.
- **`/nutrition`** — Local curated database + live Open Food Facts global lookup, Gemini text meal estimation, and browser-compressed **Food Photo Vision** scanning with magic-byte upload validation, calorie uncertainty bands, and deterministic diet/allergen checks.
- **`/planner`** — Postgres-persisted 7-day meal planner calibrated to Adaptive TDEE/energy targets, diet, allergies, disliked foods, cuisines, and cook-time limits. Includes week navigation, single-meal swaps with preference notes, 1-click meal logging, aisle-grouped checkable grocery list, copy-to-clipboard, and print view.
- **`/workouts`** — Exercise library, equipment & injury safety filters, starter splits, live set logging, automatic PR detection, and progressive overload recommendations.
- **`/coach`** — Grounded AI Coach backed by live `@viora/engine` metrics, Postgres chat persistence, structured evidence bullets, and youth safety rules.
- **`/analytics` & `/api/export`** — Interactive `14D` / `30D` / `90D` / `1Y` charts (calories vs. smoothed weight, macro stack, per-exercise estimated 1RM curves, muscle volume, sleep/readiness, measurement deltas) plus RFC 4180 CSV and JSON backups.
- **`/logs` & `/measurements`** — Daily weight (EMA trend), water, sleep, check-ins, and 12-site body measurements (metric/imperial).
- **`/settings` & PWA** — Live target recalculation, backup downloads, `DELETE`-confirmed cascading account removal, installable web manifest + icons, `/api/health`, `robots.txt`, `sitemap.xml`, and HTTP security headers (`Permissions-Policy: camera=(self)`).

## Architecture

- **`apps/web`** — Next.js 16 (App Router), React 19, TypeScript, Tailwind CSS, shadcn/ui, NextAuth v5, server actions, and Gemini providers (`src/lib/*-provider.ts`, centralized via `src/lib/ai-config.ts`).
- **`packages/engine`** — Pure TypeScript math engines (`energy`, `adaptive`, `smoothing`, `body`, `recovery`, `training`, `units`) with unit tests.
- **`packages/db`** — PostgreSQL (Neon) + Prisma schema and seed scripts (`seed.ts`, `seed-workouts.ts`).

## Scripts

- `npm run dev` — Start the Next.js web app locally
- `npm run typecheck` — Strict TypeScript check across `@viora/engine` and `apps/web`
- `npm run lint` — ESLint with `--max-warnings 0`
- `npm test` — Run all unit tests across `@viora/engine` and `apps/web`
- `npm run build` — Production build for `apps/web`
- `npm run db:generate --workspace=packages/db` — Generate Prisma Client
- `npm run db:push --workspace=packages/db` — Push schema changes to PostgreSQL

## Setup & Deployment

1. Copy `.env.example` to `.env` in the repository root and fill in your credentials.
2. Push schema & run seeds if starting from a fresh database.
3. See [`DEPLOY_CHECKLIST.md`](./DEPLOY_CHECKLIST.md) for Vercel monorepo settings, Google OAuth callbacks, smoke checks, and the mobile camera QA checklist.
