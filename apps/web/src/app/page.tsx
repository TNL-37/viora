import Link from "next/link";
import { cookies } from "next/headers";
import Image from "next/image";
import {
  ArrowRight,
  BarChart3,
  CalendarDays,
  Camera,
  Dumbbell,
  MessageSquareText,
  Scale,
} from "lucide-react";
import { auth } from "@/auth";

const MODULES = [
  {
    label: "Nutrition & Vision",
    title: "Text, Global DB & Photo Scan",
    description:
      "Search curated Indian and global foods or Open Food Facts, describe meals in plain text, or scan compressed meal photos with calorie uncertainty bands and deterministic allergen checks.",
    dotClass: "bg-viora-emerald",
    Icon: Camera,
  },
  {
    label: "Meal Planning",
    title: "7-Day Menus & Merged Groceries",
    description:
      "Generate weekly menus matched to your Adaptive TDEE macros, diet, allergies, disliked foods, and cook-time limit with single-meal swaps and an aisle-grouped grocery checklist.",
    dotClass: "bg-viora-cyan",
    Icon: CalendarDays,
  },
  {
    label: "Training",
    title: "Progressive Workouts & PRs",
    description:
      "Equipment-aware starter splits, injury safety flags, live set logging, automatic personal record detection, and next-session overload recommendations.",
    dotClass: "bg-viora-amber",
    Icon: Dumbbell,
  },
  {
    label: "Intelligence",
    title: "Testable Math Engines",
    description:
      "Pure TypeScript Adaptive TDEE, EMA weight smoothing, Navy body fat, hydration/sleep readiness, and age-aware safety floors backed by unit tests.",
    dotClass: "bg-viora-emerald",
    Icon: Scale,
  },
  {
    label: "Coaching",
    title: "Explainable AI Coach",
    description:
      "Postgres-persisted coaching grounded in your real logs, workouts, allergies, and injury flags, returning structured evidence bullets and one concrete next step.",
    dotClass: "bg-viora-cyan",
    Icon: MessageSquareText,
  },
  {
    label: "Analytics & Ownership",
    title: "Progress Curves & Full Export",
    description:
      "Track calories vs. smoothed weight, macro balance, estimated 1RM curves, muscle volume, recovery trends, and download spreadsheet-safe CSV or full JSON backups anytime.",
    dotClass: "bg-viora-amber",
    Icon: BarChart3,
  },
];

export default async function HomePage() {
  const cookieStore = await cookies();
  const hasSessionCookie =
    cookieStore.has("authjs.session-token") ||
    cookieStore.has("__Secure-authjs.session-token");
  const session = hasSessionCookie ? await auth() : null;
  const isSignedIn = Boolean(session?.user?.id);

  return (
    <main className="min-h-screen bg-background px-6 py-14 text-foreground sm:py-16">
      <div className="mx-auto flex max-w-5xl flex-col gap-12">
        <header className="flex flex-wrap items-center justify-between gap-4 border-b border-border pb-6">
          <div className="flex items-center gap-3">
            <Image src="/icon-192.png" alt="VIORA" width={36} height={36} priority className="h-9 w-9 rounded-lg object-cover ring-1 ring-white/15" />
            <span className="text-xl font-semibold tracking-tight">VIORA</span>
          </div>

          <div className="flex items-center gap-2.5">
            {isSignedIn ? (
              <>
                <Link
                  href="/planner"
                  className="hidden h-9 items-center justify-center rounded-md border border-border px-3.5 text-xs font-medium text-foreground transition-colors hover:bg-muted sm:inline-flex"
                >
                  Meal Planner
                </Link>
                <Link
                  href="/analytics"
                  className="hidden h-9 items-center justify-center rounded-md border border-border px-3.5 text-xs font-medium text-foreground transition-colors hover:bg-muted sm:inline-flex"
                >
                  Analytics
                </Link>
                <Link
                  href="/dashboard"
                  className="inline-flex h-9 items-center justify-center gap-1.5 rounded-md bg-primary px-4 text-xs font-medium text-primary-foreground transition-opacity hover:opacity-90"
                >
                  Open Dashboard
                  <ArrowRight className="h-3.5 w-3.5" />
                </Link>
              </>
            ) : (
              <Link
                href="/login?callbackUrl=/dashboard"
                className="inline-flex h-9 items-center justify-center gap-1.5 rounded-md bg-primary px-4 text-xs font-medium text-primary-foreground transition-opacity hover:opacity-90"
              >
                Sign in
                <ArrowRight className="h-3.5 w-3.5" />
              </Link>
            )}
          </div>
        </header>

        <section className="flex flex-col gap-5">
          <p className="font-mono text-xs uppercase tracking-widest text-muted-foreground">
            Deterministic Math &middot; Explainable AI &middot; Own Your Data
          </p>
          <h1 className="max-w-3xl text-4xl font-semibold tracking-tight sm:text-5xl">
            Your body produces the data.{" "}
            <span className="text-primary">VIORA finds what works.</span>
          </h1>
          <p className="max-w-2xl text-base leading-relaxed text-muted-foreground sm:text-lg">
            One unified platform for nutrition photo scanning, weekly meal planning, gym
            progression, body measurements, sleep, hydration, and evidence-based AI coaching.
          </p>
          <div className="flex flex-wrap items-center gap-3 pt-1">
            <Link
              href={isSignedIn ? "/dashboard" : "/login?callbackUrl=/dashboard"}
              className="inline-flex h-11 items-center justify-center gap-2 rounded-lg bg-primary px-5 text-sm font-medium text-primary-foreground transition-opacity hover:opacity-90"
            >
              {isSignedIn ? "Go to Dashboard" : "Get Started"}
              <ArrowRight className="h-4 w-4" />
            </Link>
            {isSignedIn ? (
              <>
                <Link
                  href="/nutrition"
                  className="inline-flex h-11 items-center justify-center rounded-lg border border-border bg-card px-5 text-sm font-medium text-foreground transition-colors hover:bg-muted"
                >
                  Log Meal / Scan Photo
                </Link>
                <Link
                  href="/workouts"
                  className="inline-flex h-11 items-center justify-center rounded-lg border border-border bg-card px-5 text-sm font-medium text-foreground transition-colors hover:bg-muted"
                >
                  Workouts
                </Link>
              </>
            ) : null}
          </div>
        </section>

        <section className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
          {MODULES.map(({ label, title, description, dotClass, Icon }) => (
            <article
              key={label}
              className="flex flex-col gap-3 rounded-xl border border-border bg-card p-6"
            >
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <span className={`h-2 w-2 rounded-full ${dotClass}`} />
                  <span className="font-mono text-[11px] uppercase tracking-wider text-muted-foreground">
                    {label}
                  </span>
                </div>
                <Icon className="h-4 w-4 text-muted-foreground" />
              </div>
              <h2 className="text-base font-semibold text-card-foreground">{title}</h2>
              <p className="text-sm leading-relaxed text-muted-foreground">{description}</p>
            </article>
          ))}
        </section>

        <footer className="flex flex-wrap items-center justify-between gap-3 border-t border-border pt-6 text-xs text-muted-foreground">
          <span>VIORA &mdash; Built for clear math, food-safety checks, and private data ownership.</span>
          <div className="flex items-center gap-4">
            <Link href={isSignedIn ? "/settings" : "/login?callbackUrl=/settings"} className="hover:text-foreground">
              Data Export &amp; Account
            </Link>
            <Link href="/privacy" className="hover:text-foreground">Privacy</Link>
            <Link href="/terms" className="hover:text-foreground">Terms</Link>
            <Link href={isSignedIn ? "/feedback" : "/login?callbackUrl=/feedback"} className="hover:text-foreground">
              Feedback
            </Link>
          </div>
        </footer>
      </div>
    </main>
  );
}
