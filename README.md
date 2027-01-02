# VIORA

[![CI](https://github.com/TNL-37/viora/actions/workflows/ci.yml/badge.svg)](https://github.com/TNL-37/viora/actions)

**Live Demo:** https://viora-pro.vercel.app  
**Checks:** 47/47 unit tests passing | **Schema:** 23 Prisma models | **Tracking:** 13 body-measurement sites | **Routes:** 15 app routes, 3 API routes

Evidence-based fitness, nutrition, meal planning, and health intelligence platform built as a TypeScript monorepo with deterministic math engines, confidence-aware tracking, and explainable AI coaching.

## Features

- **Live Command Center (`/dashboard`):** Syncs daily logs, streaks, nutrition macros, 7-day training volume, weekly meal plan progress, quick-log cards, and AI Coach shortcuts.
- **Frictionless Onboarding & Settings:** Fresh accounts can jump straight into `/dashboard` via one-click **Skip for now** (`skipOnboardingAction`, keeping default preferences and surfacing a skipped-setup banner linking to Settings). Body metrics (`sex`, `heightCm`, `startingWeightKg`, `targetWeightKg`, `weeklyRateKg`) and identity fields (`name`, `dateOfBirth`) accept `null` safely with null-aware previews and auto-saving Settings that revalidate `/dashboard`, `/nutrition`, `/planner`, `/workouts`, `/coach`, and `/analytics`.
- **Nutrition & Food Photo Vision (`/nutrition`):** Combines a curated local food database, live Open Food Facts global lookup, Gemini text meal estimation, and browser-compressed food photo scanning with magic-byte upload validation, calorie uncertainty bands, and deterministic diet/allergen checks.
- **Adaptive Meal Planner (`/planner`):** Postgres-persisted 7-day plans calibrated to Adaptive TDEE/energy targets, diet preference, allergies, disliked foods, cuisines, and cook-time limits, with week navigation, single-meal swaps, 1-click logging, aisle-grouped checkable grocery lists, copy-to-clipboard, and print view.
- **Workout Tracking (`/workouts`):** Exercise library, equipment and injury safety filters, starter splits, live set logging, automatic PR detection, and progressive overload guidance.
- **Grounded AI Coach (`/coach`):** Reads live `@viora/engine` metrics with Postgres-persisted chat, structured evidence bullets, and youth safety rules (no calorie deficits for users under 18).
- **Body Composition & 13-Site Measurements (`/measurements` & `/logs`):** Daily weight (EMA trend), water, sleep, check-ins, and 13-site tape tracking (including `shouldersCm`) in metric or imperial units stored canonically in `cm`/`kg`. Onboarding offers selective **Enter / Skip** controls per site (plus **Skip all**), and history rows support **Edit / add** to update saved entries or add other sites later. Computes U.S. Navy body-fat %, WHtR, WHR, FFMI, and left/right symmetry.
- **Analytics, Exports & PWA (`/analytics`, `/api/export`):** Interactive `14D` / `30D` / `90D` / `1Y` charts (calories vs. smoothed weight, macro stack, per-exercise estimated 1RM curves, muscle volume, sleep/readiness, measurement deltas), RFC 4180 CSV and JSON backups, `DELETE`-confirmed cascading account removal, Peaked Metabolic V branding, web manifest, `robots.txt`, and `sitemap.xml`.

## Architecture

| Workspace | Role | Key Contents |
| :--- | :--- | :--- |
| `apps/web` | Next.js App Router frontend, auth, server actions & API | React UI, NextAuth v5, server actions (`account`, `coach`, `feedback`, `logging`, `nutrition`, `planner`, `profile`, `workouts`); providers: `coach-provider.ts`, `planner-provider.ts` (centralized in `src/lib/ai-config.ts`) |
| `packages/engine` | Deterministic math & sports-science engines | Pure TS modules: `adaptive`, `body`, `energy`, `recovery`, `smoothing`, `training`, `types`, `units` + unit tests |
| `packages/db` | Database layer (PostgreSQL / Neon + Prisma 7) | `prisma/schema.prisma` (23 models), `prisma7.config.ts`, `seed.ts`, `seed-workouts.ts` |

**Core Stack Versions (from workspace manifests):** Next.js `16.5.3` · React `19.3.1` · NextAuth `^5.0.0-beta.32` · Zod `^4.6.7` · Prisma `^7.10.1` · pg `^8.23.1` · Tailwind CSS `4.3.3` · TypeScript `^5`

**Prisma Models (23):** `User`, `Account`, `Session`, `VerificationToken`, `UserProfile`, `WeightLog`, `BodyMeasurement`, `WaterLog`, `SleepLog`, `DailyCheckIn`, `FoodItem`, `MealLog`, `MealLogItem`, `Exercise`, `WorkoutTemplate`, `WorkoutTemplateExercise`, `WorkoutSession`, `WorkoutExercise`, `WorkoutSet`, `CoachMessage`, `MealPlan`, `MealPlanEntry`, `GroceryItem`

## Routes & API Endpoints

### App Routes (15)

| Path | Purpose |
| :--- | :--- |
| `/` | Landing page and sign-in entry point |
| `/analytics` | Interactive `14D` / `30D` / `90D` / `1Y` charts (weight trend, macros, e1RM, muscle volume, readiness, deltas) |
| `/coach` | Grounded AI Coach backed by live `@viora/engine` metrics, persisted chat, evidence bullets, and youth safety rules |
| `/dashboard` | Live command hub: readiness, EMA trend weight, macros, 7-day volume, meal plan status, quick logs, and skipped-setup banner |
| `/feedback` | Private feedback form for bug reports, math questions, and feature ideas (sign-in required) |
| `/login` | Authentication (Google OAuth via NextAuth v5) |
| `/logs` | Daily weight (EMA trend), water, sleep, and check-in logs with auto-save |
| `/measurements` | 13-site body measurements, U.S. Navy body-fat %, WHtR, WHR, L/R symmetry checks, and history Edit / add workflow |
| `/nutrition` | Local food DB + live Open Food Facts lookup, Gemini text estimation, and Food Photo Vision scanning |
| `/onboarding` | Optional setup wizard with one-click Skip for now and selective 13-site measurement entry |
| `/planner` | 7-day meal planner calibrated to Adaptive TDEE/targets, swaps, 1-click logging, grocery list, copy, and print view |
| `/privacy` | Privacy Policy covering account data, Neon PostgreSQL storage, and user controls |
| `/settings` | Auto-saving profile preferences, null-safe skipped fields, backup downloads, and DELETE-confirmed account removal |
| `/terms` | Terms of Use for VIORA and educational fitness estimates |
| `/workouts` | Exercise library, equipment/injury safety filters, starter splits, live set logging, PR detection, and overload guidance |

### API Routes (3)

| Method(s) | Path | Purpose |
| :--- | :--- | :--- |
| `GET, POST` | `/api/auth/[...nextauth]` | NextAuth v5 authentication and OAuth callback handlers |
| `GET` | `/api/export` | RFC 4180 CSV and JSON backup exports across user data scopes |
| `GET` | `/api/health` | Liveness/health check endpoint |

## Body Measurement Matrix (13 Sites)

Defined in `apps/web/src/lib/logging.ts` (`MEASUREMENT_FIELDS`) and stored as nullable canonical centimeters in `BodyMeasurement`. Imperial inputs convert automatically in the UI.

| Group | Key | Label | Bounds (cm) |
| :--- | :--- | :--- | :--- |
| Core | `waistCm` | Waist | 40—200 cm |
| Core | `neckCm` | Neck | 20—80 cm |
| Core | `hipCm` | Hip | 50—200 cm |
| Upper Body | `chestCm` | Chest | 50—200 cm |
| Upper Body | `shouldersCm` | Shoulders | 60—200 cm |
| Upper Body | `leftArmCm` | Left arm | 15—70 cm |
| Upper Body | `rightArmCm` | Right arm | 15—70 cm |
| Upper Body | `leftForearmCm` | Left forearm | 12—50 cm |
| Upper Body | `rightForearmCm` | Right forearm | 12—50 cm |
| Lower Body | `leftThighCm` | Left thigh | 25—110 cm |
| Lower Body | `rightThighCm` | Right thigh | 25—110 cm |
| Lower Body | `leftCalfCm` | Left calf | 20—70 cm |
| Lower Body | `rightCalfCm` | Right calf | 20—70 cm |

Core sites (waist, neck, and hip for female estimates) power U.S. Navy body-fat %, WHtR, and WHR. Paired upper/lower sites power left/right symmetry checks on `/measurements`, and all 13 sites are included in `/analytics` deltas and CSV/JSON exports.

## Onboarding & Consistency Guarantees

- **One-click skip path:** New accounts on `/onboarding` can click **Skip for now** (`skipOnboardingAction`) to set `onboardingCompletedAt` with default preferences (`METRIC`, `MODERATE`, `MAINTAIN`, `NON_VEGETARIAN`) and land on `/dashboard?welcome=1&skipped=1`.
- **Optional nullable metrics:** Identity and body fields accept `null` in both onboarding and Settings auto-save; downstream queries safely guard against missing `sex`, `heightCm`, weight targets, or `dateOfBirth`.
- **Selective measurement logging:** Onboarding Section 5 asks whether to add measurements first, offers **Enter / Skip** per site across Core / Upper Body / Lower Body (plus **Skip all**), and stores only entered sites. Existing rows can be reopened via **Edit / add** on `/measurements`.
- **Immediate revalidation:** Profile updates revalidate `/dashboard`, `/nutrition`, `/planner`, `/workouts`, `/coach`, and `/analytics`.

## Environment Variables

Copy `.env.example` to `.env` in the repository root and fill in your credentials (values are intentionally omitted here).

| Variable | Status | Notes |
| :--- | :--- | :--- |
| `DATABASE_URL` | Listed | Neon PostgreSQL (pooled runtime + direct schema push URLs) |
| `DIRECT_URL` | Listed | Configured in .env.example |
| `AUTH_SECRET` | Listed | NextAuth v5 (generate with: npx auth secret) |
| `AUTH_GOOGLE_ID` | Listed | Google OAuth (add https://<domain>/api/auth/callback/google in Google Cloud Console) |
| `AUTH_GOOGLE_SECRET` | Listed | Configured in .env.example |
| `GEMINI_API_KEY` | Listed | Gemini API (Nutrition text/photo vision, AI Coach, Weekly Meal Planner) |
| `GEMINI_MODEL` | Optional | Optional model override (defaults to gemini-3.5-flash-lite) |
| `RESEND_API_KEY` | Listed | Resend (in-app /feedback delivery) |
| `FEEDBACK_TO_EMAIL` | Listed | Configured in .env.example |
| `FEEDBACK_FROM_EMAIL` | Listed | Configured in .env.example |
| `NEXT_PUBLIC_APP_URL` | Optional | Optional canonical production URL for robots.txt, sitemap.xml, and metadataBase |

## Performance, Privacy & Security

- **Production Performance:** Vercel serverless functions pinned to `sin1` with production `pg` pool reuse, parallelized query waterfalls, deduplicated log queries, throttled focus refreshes, skipped signed-out auth lookups, and cached app icons, plus Next.js router `staleTimes`.
- **HTTP Security Headers (`next.config.ts`):** Configures `Permissions-Policy`, `X-Content-Type-Options`, `X-Frame-Options`, `Referrer-Policy`, `Strict-Transport-Security` (including `Permissions-Policy: camera=(self)` for Food Photo Vision).
- **Upload & Safety Guards:** Food Photo Vision compresses images in the browser and validates magic bytes before AI estimation. Meal plans enforce deterministic diet/allergen checks, and AI coaching applies youth safety rules for accounts under 18.
- **Account Control & Backups:** Full JSON and RFC 4180 CSV exports live at `/api/export`. Account deletion in `/settings` requires explicit `DELETE` confirmation and cascades across user records.

## Deployment Guide

1. Provision PostgreSQL (Neon) and configure root `.env` (local) or Vercel project environment variables (production), including Google OAuth callback URLs.
2. Push the Prisma 7 schema using `packages/db/prisma7.config.ts` (loads `DIRECT_URL` or `DATABASE_URL` from root `.env`) and run seed scripts if initializing an empty database.
3. Deploy `apps/web` on Vercel (functions pinned to `sin1` to stay close to the database region).
4. Follow [DEPLOY_CHECKLIST.md](./DEPLOY_CHECKLIST.md) for Vercel monorepo settings, OAuth callbacks, smoke checks, and the mobile camera QA checklist.

## Local Development

```bash
cp .env.example .env
npm install
npm run db:generate --workspace=packages/db
npm run db:push --workspace=packages/db
npm run dev
```

### Workspace Scripts

| Command | Purpose |
| :--- | :--- |
| `npm run dev` | Start the Next.js web app locally |
| `npm run build` | Production build for `apps/web` |
| `npm run lint` | ESLint across the workspace (`--max-warnings 0`) |
| `npm run typecheck` | Strict TypeScript checks across `@viora/engine` and `apps/web` |
| `npm run test` | Run unit tests across `@viora/engine` and `apps/web` |
| `npm run db:generate --workspace=packages/db` | `prisma generate` |
| `npm run db:push --workspace=packages/db` | `prisma db push` |
| `npm run db:studio --workspace=packages/db` | `prisma studio` |

## CI & Quality Gates

- `.github/workflows/ci.yml` — CI (jobs: `verify`)

## Recent Changes

- `7af73e4` — docs(readme): expand README with architecture, routes, 13-site matrix, env vars, and CI
- `71bb7f6` — feat(measurements): add shoulders, selective onboarding entry, and history editing
- `1c6faf3` — feat(onboarding): add one-click skip-all setup for new accounts
- `04c3a78` — feat(onboarding): allow skipping unknown metrics and revalidate settings targets
- `b1ab0f6` — fix(ci): remove unused eslint-disable in opengraph-image
- `7bb892a` — perf(web): enable router staleTimes, parallelize query waterfalls, deduplicate logs
- `47cf90f` — perf(web): throttle passive focus refreshes, skip signed-out auth lookups, cache icons
- `982012f` — perf(deploy): pin Vercel functions to sin1 and reuse production pg pool

## Licensing

No `LICENSE` file is currently present in the repository root.

