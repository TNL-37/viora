"use client";

import { AlertCircle, Check, Loader2, WifiOff } from "lucide-react";
import type { AutoSaveStatus } from "@/lib/use-auto-save";

interface SaveStatusProps {
  status: AutoSaveStatus;
  lastSavedAt: number | null;
  error?: string | null;
  pendingHint?: string | null;
  onRetry?: () => void;
  idleLabel?: string;
}

function formatTimeShort(ms: number): string {
  try {
    return new Intl.DateTimeFormat("en-US", {
      hour: "numeric",
      minute: "2-digit",
    }).format(new Date(ms));
  } catch {
    return "just now";
  }
}

export function SaveStatus({
  status,
  lastSavedAt,
  error,
  pendingHint,
  onRetry,
  idleLabel = "Auto-save on",
}: SaveStatusProps) {
  if (pendingHint) {
    return (
      <span className="inline-flex items-center gap-1.5 rounded-full border border-viora-amber/30 bg-viora-amber/10 px-2.5 py-0.5 font-mono text-[10px] text-viora-amber">
        <span className="h-1.5 w-1.5 rounded-full bg-viora-amber" />
        <span>{pendingHint}</span>
      </span>
    );
  }

  if (status === "saving") {
    return (
      <span
        aria-live="polite"
        className="inline-flex items-center gap-1.5 rounded-full border border-viora-cyan/30 bg-viora-cyan/10 px-2.5 py-0.5 font-mono text-[10px] text-viora-cyan"
      >
        <Loader2 className="h-3 w-3 animate-spin" />
        <span>Saving...</span>
      </span>
    );
  }

  if (status === "pending") {
    return (
      <span
        aria-live="polite"
        className="inline-flex items-center gap-1.5 rounded-full border border-viora-amber/30 bg-viora-amber/10 px-2.5 py-0.5 font-mono text-[10px] text-viora-amber"
      >
        <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-viora-amber" />
        <span>Syncing soon...</span>
      </span>
    );
  }

  if (status === "offline") {
    return (
      <span
        aria-live="polite"
        className="inline-flex items-center gap-1.5 rounded-full border border-viora-amber/40 bg-viora-amber/10 px-2.5 py-0.5 font-mono text-[10px] text-viora-amber"
      >
        <WifiOff className="h-3 w-3" />
        <span>Saved locally &middot; offline</span>
      </span>
    );
  }

  if (status === "error") {
    return (
      <span
        role="alert"
        className="inline-flex items-center gap-1.5 rounded-full border border-viora-coral/40 bg-viora-coral/10 px-2.5 py-0.5 font-mono text-[10px] text-viora-coral"
      >
        <AlertCircle className="h-3 w-3 shrink-0" />
        <span className="max-w-[200px] truncate">{error ?? "Sync failed"}</span>
        {onRetry ? (
          <button
            type="button"
            onClick={onRetry}
            className="ml-1 underline underline-offset-2 hover:text-foreground"
          >
            Retry
          </button>
        ) : null}
      </span>
    );
  }

  if (status === "saved" && lastSavedAt !== null) {
    return (
      <span
        aria-live="polite"
        className="inline-flex items-center gap-1 rounded-full border border-viora-emerald/35 bg-viora-emerald/10 px-2.5 py-0.5 font-mono text-[10px] text-viora-emerald"
      >
        <Check className="h-3 w-3" />
        <span>Saved &middot; {formatTimeShort(lastSavedAt)}</span>
      </span>
    );
  }

  return (
    <span className="inline-flex items-center gap-1.5 rounded-full border border-border bg-muted/40 px-2.5 py-0.5 font-mono text-[10px] text-muted-foreground">
      <span className="h-1.5 w-1.5 rounded-full bg-viora-emerald/70" />
      <span>{idleLabel}</span>
    </span>
  );
}
