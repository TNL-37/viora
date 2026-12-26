import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { auth } from "@/auth";

export default async function HomePage() {
  const session = await auth();
  const isSignedIn = Boolean(session?.user?.id);

  const pillars = [
    {
      label: "Track",
      title: "Confidence-Aware Logging",
      description:
        "Indian & general food database, calorie uncertainty bands, 12 body measurements, workouts with Ghost Pace, water, and sleep.",
      dotClass: "bg-viora-emerald",
    },
    {
      label: "Understand",
      title: "Testable Math Engines",
      description:
        "Adaptive TDEE, Banister fitness-fatigue readiness, plateau detective, and personal correlations backed by real sample sizes.",
      dotClass: "bg-viora-cyan",
    },
    {
      label: "Improve",
      title: "Explainable AI Coach",
      description:
        "Deterministic allergen filters and age-aware safety floors in code. Gemini only explains the evidence\u2014never guesses targets.",
      dotClass: "bg-viora-amber",
    },
  ];

  return (
    <main className="min-h-screen bg-background px-6 py-16 text-foreground">
      <div className="mx-auto flex max-w-5xl flex-col gap-12">
        <header className="flex flex-wrap items-center justify-between gap-4 border-b border-border pb-6">
          <div className="flex items-center gap-3">
            <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-primary/15 text-sm font-bold text-primary ring-1 ring-primary/30">
              V
            </span>
            <span className="text-xl font-semibold tracking-tight">VIORA</span>
          </div>

          <div className="flex items-center gap-2.5">
            {isSignedIn ? (
              <>
                <Link
                  href="/logs"
                  className="inline-flex h-9 items-center justify-center rounded-md border border-border px-3.5 text-xs font-medium text-foreground transition-colors hover:bg-muted"
                >
                  Daily Logs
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
          <p className="font-mono text-xs tracking-widest text-muted-foreground uppercase">
            Athletic Precision Design System
          </p>
          <h1 className="max-w-3xl text-4xl font-semibold tracking-tight sm:text-5xl">
            Your body produces the data.{" "}
            <span className="text-primary">VIORA finds what works.</span>
          </h1>
          <p className="max-w-2xl text-base leading-relaxed text-muted-foreground sm:text-lg">
            One unified platform for nutrition, gym progression, body
            measurements, sleep, and hydration&mdash;powered by deterministic math
            and explainable AI.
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
              <Link
                href="/measurements"
                className="inline-flex h-11 items-center justify-center rounded-lg border border-border bg-card px-5 text-sm font-medium text-foreground transition-colors hover:bg-muted"
              >
                View Measurements
              </Link>
            ) : null}
          </div>
        </section>

        <section className="grid gap-4 md:grid-cols-3">
          {pillars.map((pillar) => (
            <article
              key={pillar.label}
              className="flex flex-col gap-3 rounded-xl border border-border bg-card p-6"
            >
              <div className="flex items-center gap-2">
                <span className={`h-2 w-2 rounded-full ${pillar.dotClass}`} />
                <span className="font-mono text-xs tracking-wider text-muted-foreground uppercase">
                  {pillar.label}
                </span>
              </div>
              <h2 className="text-lg font-semibold text-card-foreground">
                {pillar.title}
              </h2>
              <p className="text-sm leading-relaxed text-muted-foreground">
                {pillar.description}
              </p>
            </article>
          ))}
        </section>
      </div>
    </main>
  );
}
