# VIORA

AI-powered fitness and health intelligence platform built with deterministic math engines, confidence-aware nutrition logging, workout progression tracking, and explainable coaching.

## Architecture

- `apps/web` — Next.js (App Router), TypeScript, Tailwind CSS, shadcn/ui
- `packages/engine` — Pure TypeScript math (age-factored BMR/TDEE, readiness, safety rules)
- `packages/db` — PostgreSQL (Neon) + Prisma schema
- `packages/ai` — Gemini integration for food vision and evidence-based coaching
- `data` — Seed datasets and food nutrition references

## Scripts

- `npm run dev` — Run web app locally
- `npm run typecheck` — Strict TypeScript check
- `npm run lint` — ESLint with `--max-warnings 0`
- `npm run build` — Production build
