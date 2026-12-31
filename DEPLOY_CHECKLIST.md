# VIORA — Production Deployment & Phone QA Checklist

## 1. Environment Variables (Vercel Project Settings)
Configure all required server-side secrets in Vercel (do **not** commit `.env`):

- `DATABASE_URL` — Neon pooled Postgres connection string
- `DIRECT_URL` — Neon direct Postgres connection string
- `AUTH_SECRET` — strong random secret for NextAuth v5 sessions
- `AUTH_GOOGLE_ID` — Google OAuth Client ID
- `AUTH_GOOGLE_SECRET` — Google OAuth Client Secret
- `GEMINI_API_KEY` — Gemini API key (Nutrition text/photo, AI Coach, Weekly Meal Planner)
- `RESEND_API_KEY` — Resend API key for feedback submissions
- `FEEDBACK_TO_EMAIL` — destination inbox for feedback
- `FEEDBACK_FROM_EMAIL` — verified sender address in Resend
- *(Optional)* `GEMINI_MODEL` — defaults to `gemini-3.5-flash-lite`
- *(Optional)* `NEXT_PUBLIC_APP_URL` — canonical production origin (e.g. `https://your-domain.vercel.app`)

## 2. Vercel Monorepo Build Settings
- **Framework Preset:** Next.js
- **Root Directory:** `apps/web`
- **Database Schema Sync:** Run `npm run db:push --workspace=packages/db` from the repo root whenever `packages/db/prisma/schema.prisma` changes.
- **Google OAuth Redirect URI:** Add `https://<your-production-domain>/api/auth/callback/google` in Google Cloud Console.

## 3. Automated Smoke Checks After Deploy
- `GET /` → `200` (check `X-Frame-Options: DENY`, `X-Content-Type-Options: nosniff`, `Permissions-Policy: camera=(self)`)
- `GET /api/health` → `200` with `"database": "reachable"`
- `GET /manifest.webmanifest` → `200`
- `GET /robots.txt` and `GET /sitemap.xml` → `200`
- `GET /api/export?format=json&scope=all` (signed out) → `401`
- Protected routes (`/dashboard`, `/nutrition`, `/planner`, `/workouts`, `/coach`, `/analytics`, `/logs`, `/measurements`, `/settings`) signed out → `307` redirect to `/login`

## 4. Deferred Real-Device Phone QA Checklist
- **Food Photo Vision (`/nutrition` -> AI tab):**
  - Tap **Take Photo** (`capture="environment"`) on iOS Safari / Android Chrome and confirm the rear camera opens.
  - Pick an iPhone Photos library image (HEIC) and verify automatic JPEG conversion + canvas compression (`<= ~650 KB`) completes without errors.
  - Scan a clear plate and verify **Photo read:** summary, calorie uncertainty bands, and allergen/diet warnings populate cleanly.
  - Scan a non-food image and confirm it rejects cleanly without inventing items.
- **Mobile Navigation & PWA:**
  - Confirm the workspace nav bar scrolls horizontally on narrow screens instead of stacking into multiple rows.
  - Test **Add to Home Screen** on Android Chrome / iOS Safari and verify the VIORA icon, dark splash color, and standalone launch to `/dashboard`.
- **End-to-End Core Flow:**
  - Generate a 7-day plan on `/planner`, swap one meal, check off a grocery item, and log a meal into today's `/nutrition`.
  - Ask `/coach` a question referencing your latest logs and verify structured evidence bullets + next step render.
  - Inspect `/analytics` across `14D / 30D / 90D / 1Y` and download a JSON backup + CSV from `/settings` or `/analytics`.
- **Privacy & Security Note:** No offline caching Service Worker is registered intentionally so private health records and session cookies do not persist stale across sign-outs or deployments.

## 5. Google OAuth Consent Screen & Social Preview
- **Privacy Policy URL:** `https://<your-production-domain>/privacy`
- **Terms of Service URL:** `https://<your-production-domain>/terms`
- **OpenGraph Social Preview:** `GET /opengraph-image` -> `200` (`image/png`, 1200x630)
- **Automated CI:** GitHub Actions (`.github/workflows/ci.yml`) runs `db:generate`, `typecheck`, `lint`, and `test` on pushes and PRs to `main`.
