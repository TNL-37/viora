"use client";

import { useEffect } from "react";
import Link from "next/link";
import { AlertTriangle, RotateCcw } from "lucide-react";

export default function AppError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    console.error("[viora-error]", error.digest ?? "no-digest");
  }, [error]);

  return (
    <main className="mx-auto flex min-h-screen w-full max-w-lg flex-col items-center justify-center px-4 py-12 text-center">
      <div className="w-full space-y-4 rounded-2xl border border-viora-coral/35 bg-card p-8">
        <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl border border-viora-coral/35 bg-viora-coral/10">
          <AlertTriangle className="h-6 w-6 text-viora-coral" />
        </div>
        <div className="space-y-1.5">
          <h1 className="text-xl font-semibold text-foreground">
            Something went wrong
          </h1>
          <p className="text-sm text-muted-foreground">
            An unexpected error interrupted this screen. Your saved logs remain intact.
          </p>
          {error.digest ? (
            <p className="font-mono text-[11px] text-muted-foreground">
              Reference: {error.digest}
            </p>
          ) : null}
        </div>
        <div className="flex flex-wrap items-center justify-center gap-2 pt-2">
          <button
            type="button"
            onClick={() => reset()}
            className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-viora-emerald/40 bg-viora-emerald/15 px-4 text-xs font-semibold text-viora-emerald transition-colors hover:bg-viora-emerald/25"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            <span>Try again</span>
          </button>
          <Link
            href="/dashboard"
            className="inline-flex h-9 items-center justify-center rounded-lg border border-border bg-background px-4 text-xs font-medium text-foreground transition-colors hover:bg-muted"
          >
            Open Dashboard
          </Link>
        </div>
      </div>
    </main>
  );
}
