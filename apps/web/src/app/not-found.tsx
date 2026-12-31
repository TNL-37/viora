import Link from "next/link";
import { Compass } from "lucide-react";

export default function NotFound() {
  return (
    <main className="mx-auto flex min-h-screen w-full max-w-lg flex-col items-center justify-center px-4 py-12 text-center">
      <div className="w-full space-y-4 rounded-2xl border border-border bg-card p-8">
        <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl border border-viora-cyan/35 bg-viora-cyan/10">
          <Compass className="h-6 w-6 text-viora-cyan" />
        </div>
        <div className="space-y-1.5">
          <p className="font-mono text-xs font-semibold uppercase tracking-[0.2em] text-viora-cyan">
            404 Not Found
          </p>
          <h1 className="text-xl font-semibold text-foreground">
            That page does not exist
          </h1>
          <p className="text-sm text-muted-foreground">
            Head back to your dashboard or return to the landing page.
          </p>
        </div>
        <div className="flex flex-wrap items-center justify-center gap-2 pt-2">
          <Link
            href="/dashboard"
            className="inline-flex h-9 items-center justify-center rounded-lg border border-viora-emerald/40 bg-viora-emerald/15 px-4 text-xs font-semibold text-viora-emerald transition-colors hover:bg-viora-emerald/25"
          >
            Go to Dashboard
          </Link>
          <Link
            href="/"
            className="inline-flex h-9 items-center justify-center rounded-lg border border-border bg-background px-4 text-xs font-medium text-foreground transition-colors hover:bg-muted"
          >
            Back Home
          </Link>
        </div>
      </div>
    </main>
  );
}
