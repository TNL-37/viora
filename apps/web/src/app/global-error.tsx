"use client";

export default function GlobalError({
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return (
    <html lang="en" className="dark">
      <body className="flex min-h-screen items-center justify-center bg-[#090d16] px-4 text-slate-100 antialiased">
        <div className="w-full max-w-md space-y-4 rounded-2xl border border-slate-800 bg-slate-900/90 p-8 text-center">
          <h1 className="text-xl font-semibold">VIORA hit a critical error</h1>
          <p className="text-sm text-slate-400">
            Reload the screen to recover cleanly. Your logged data is safe.
          </p>
          <button
            type="button"
            onClick={() => reset()}
            className="inline-flex h-10 items-center justify-center rounded-lg border border-emerald-500/40 bg-emerald-500/15 px-5 text-sm font-medium text-emerald-400 hover:bg-emerald-500/25"
          >
            Reload App
          </button>
        </div>
      </body>
    </html>
  );
}
