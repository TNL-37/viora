export default function Loading() {
  return (
    <main className="mx-auto min-h-screen w-full max-w-6xl space-y-6 px-4 py-8 sm:px-6 lg:py-12">
      <div className="space-y-2 border-b border-border pb-6">
        <div className="h-3 w-28 animate-pulse rounded bg-muted" />
        <div className="h-8 w-56 animate-pulse rounded-lg bg-muted" />
        <div className="h-4 w-80 max-w-full animate-pulse rounded bg-muted/70" />
        <div className="flex gap-2 pt-3">
          {Array.from({ length: 5 }).map((_, idx) => (
            <div key={idx} className="h-9 w-24 shrink-0 animate-pulse rounded-lg bg-muted" />
          ))}
        </div>
      </div>

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {Array.from({ length: 4 }).map((_, idx) => (
          <div
            key={idx}
            className="h-28 animate-pulse rounded-2xl border border-border bg-card"
          />
        ))}
      </div>

      <div className="h-64 animate-pulse rounded-2xl border border-border bg-card" />
    </main>
  );
}
