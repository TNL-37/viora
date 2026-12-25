"use client";

import { RefreshCw, WifiOff } from "lucide-react";
import { useSync } from "@/components/sync-provider";

export function NavSyncBadge() {
  const { isOnline, isSyncing, dirtyCount, refreshNow } = useSync();

  if (!isOnline) {
    return (
      <span
        title="Changes are saved locally and sync automatically when you reconnect."
        className="inline-flex h-8 items-center gap-1.5 rounded-md border border-viora-amber/40 bg-viora-amber/10 px-2.5 font-mono text-[11px] text-viora-amber"
      >
        <WifiOff className="h-3.5 w-3.5" />
        <span>Offline</span>
      </span>
    );
  }

  const label = isSyncing
    ? "Syncing..."
    : dirtyCount > 0
      ? "Saving..."
      : "Auto-sync";

  return (
    <button
      type="button"
      onClick={refreshNow}
      title="Auto-save & cross-tab sync active. Click to refresh now."
      className="inline-flex h-8 items-center gap-1.5 rounded-md border border-border bg-card px-2.5 font-mono text-[11px] text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
    >
      {isSyncing || dirtyCount > 0 ? (
        <RefreshCw className="h-3 w-3 animate-spin text-viora-cyan" />
      ) : (
        <span className="h-1.5 w-1.5 rounded-full bg-viora-emerald" />
      )}
      <span>{label}</span>
    </button>
  );
}
