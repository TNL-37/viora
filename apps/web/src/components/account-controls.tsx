"use client";

import { useState, useTransition } from "react";
import {
  AlertCircle,
  Download,
  FileJson,
  FileSpreadsheet,
  Loader2,
  ShieldCheck,
  Trash2,
} from "lucide-react";
import { deleteAccountAction } from "@/app/actions/account";
import { Button } from "@/components/ui/button";

export function AccountControls({ userEmail }: { userEmail: string }) {
  const [confirmText, setConfirmText] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();

  const canDelete = confirmText.trim() === "DELETE" && !isPending;

  function handleDelete(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!canDelete) return;
    setError(null);
    startTransition(async () => {
      const res = await deleteAccountAction({ confirmation: confirmText.trim() });
      if (res && !res.ok) {
        setError(res.error);
      }
    });
  }

  return (
    <section className="space-y-6 rounded-2xl border border-border bg-card p-5 sm:p-6">
      <div className="space-y-1 border-b border-border pb-4">
        <p className="inline-flex items-center gap-1.5 font-mono text-[11px] font-semibold uppercase tracking-[0.18em] text-viora-cyan">
          <ShieldCheck className="h-3.5 w-3.5" />
          Data &amp; Account Controls
        </p>
        <h2 className="text-lg font-semibold text-foreground">
          Export backup or manage account
        </h2>
        <p className="text-xs text-muted-foreground">
          Signed in as <span className="font-mono text-foreground">{userEmail || "your account"}</span>. Exported files omit authentication tokens and credentials.
        </p>
      </div>

      {/* Export shortcuts */}
      <div className="space-y-3">
        <div className="flex flex-wrap items-center gap-2">
          <a
            href="/api/export?format=json&scope=all"
            className="inline-flex h-9 items-center gap-2 rounded-lg border border-viora-emerald/40 bg-viora-emerald/15 px-4 text-xs font-semibold text-viora-emerald transition-colors hover:bg-viora-emerald/25"
          >
            <FileJson className="h-4 w-4" />
            <span>Download Full Backup (JSON)</span>
          </a>
          <a
            href="/api/export?format=csv&scope=nutrition"
            className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-border bg-background px-3 text-xs font-medium text-foreground transition-colors hover:bg-muted"
          >
            <FileSpreadsheet className="h-3.5 w-3.5 text-viora-cyan" />
            <span>Nutrition CSV</span>
          </a>
          <a
            href="/api/export?format=csv&scope=workouts"
            className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-border bg-background px-3 text-xs font-medium text-foreground transition-colors hover:bg-muted"
          >
            <FileSpreadsheet className="h-3.5 w-3.5 text-viora-cyan" />
            <span>Workouts CSV</span>
          </a>
          <a
            href="/analytics"
            className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-border bg-background px-3 text-xs font-medium text-muted-foreground transition-colors hover:text-foreground"
          >
            <Download className="h-3.5 w-3.5" />
            <span>More CSV exports</span>
          </a>
        </div>
      </div>

      {/* Danger Zone */}
      <form
        onSubmit={handleDelete}
        className="space-y-3 rounded-xl border border-viora-coral/35 bg-viora-coral/5 p-4"
      >
        <div className="space-y-1">
          <h3 className="flex items-center gap-1.5 text-sm font-semibold text-viora-coral">
            <Trash2 className="h-4 w-4" />
            Delete account &amp; all data
          </h3>
          <p className="text-xs text-muted-foreground">
            Permanently removes your profile, logs, measurements, meals, workouts, meal plans, and AI Coach history from Postgres. Download a backup above first if you want to keep your records.
          </p>
        </div>

        <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
          <input
            type="text"
            value={confirmText}
            onChange={(e) => setConfirmText(e.target.value)}
            placeholder="Type DELETE to confirm"
            aria-label="Type DELETE to confirm account deletion"
            disabled={isPending}
            className="h-9 flex-1 rounded-lg border border-viora-coral/40 bg-background px-3 font-mono text-xs text-foreground outline-none focus:border-viora-coral"
          />
          <Button
            type="submit"
            variant="outline"
            disabled={!canDelete}
            className="h-9 gap-1.5 border-viora-coral/50 text-xs font-semibold text-viora-coral hover:bg-viora-coral/15 disabled:opacity-45"
          >
            {isPending ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <Trash2 className="h-3.5 w-3.5" />
            )}
            <span>{isPending ? "Deleting..." : "Delete Account"}</span>
          </Button>
        </div>

        {error ? (
          <p role="alert" className="flex items-center gap-1.5 text-xs text-viora-coral">
            <AlertCircle className="h-3.5 w-3.5 shrink-0" />
            <span>{error}</span>
          </p>
        ) : null}
      </form>
    </section>
  );
}
