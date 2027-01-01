"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import { useRouter } from "next/navigation";

export type SyncScope =
  | "profile"
  | "weight"
  | "water"
  | "sleep"
  | "checkin"
  | "measurements" | "nutrition" | "workouts" | "coach" | "planner"
  | "all";

export interface SyncMessage {
  senderId: string;
  scope: SyncScope;
  at: number;
}

interface SyncContextValue {
  isOnline: boolean;
  isSyncing: boolean;
  dirtyCount: number;
  lastSyncedAt: number | null;
  notifySync: (scope: SyncScope) => void;
  setBusy: (sourceId: string, busy: boolean) => void;
  refreshNow: () => void;
}

const CHANNEL_NAME = "viora-sync";
const MIN_REFRESH_GAP_MS = 2500;
const PASSIVE_REFRESH_GAP_MS = 60_000;

const SyncContext = createContext<SyncContextValue | null>(null);

function subscribeOnline(callback: () => void): () => void {
  window.addEventListener("online", callback);
  window.addEventListener("offline", callback);
  return () => {
    window.removeEventListener("online", callback);
    window.removeEventListener("offline", callback);
  };
}

function getOnlineSnapshot(): boolean {
  return typeof navigator === "undefined" ? true : navigator.onLine;
}

function getOnlineServerSnapshot(): boolean {
  return true;
}

function createTabId(): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return crypto.randomUUID();
  }
  return `tab-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

export function SyncProvider({ children }: { children: React.ReactNode }) {
  const router = useRouter();
  const isOnline = useSyncExternalStore(
    subscribeOnline,
    getOnlineSnapshot,
    getOnlineServerSnapshot,
  );

  const [dirtyCount, setDirtyCount] = useState(0);
  const [isSyncing, setIsSyncing] = useState(false);
  const [lastSyncedAt, setLastSyncedAt] = useState<number | null>(null);

  const tabIdRef = useRef<string | null>(null);
  const channelRef = useRef<BroadcastChannel | null>(null);
  const busySourcesRef = useRef<Set<string>>(new Set());
  const needsRefreshRef = useRef(false);
  const lastRefreshAtRef = useRef(0);
  const syncTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const triggerRefresh = useCallback(
    (force = false, minGapMs = MIN_REFRESH_GAP_MS) => {
      if (typeof navigator !== "undefined" && !navigator.onLine) return;
      if (!force && busySourcesRef.current.size > 0) {
        needsRefreshRef.current = true;
        return;
      }
      const now = Date.now();
      if (!force && now - lastRefreshAtRef.current < minGapMs) {
        return;
      }
      lastRefreshAtRef.current = now;
      needsRefreshRef.current = false;
      setIsSyncing(true);
      router.refresh();
      if (syncTimerRef.current !== null) {
        clearTimeout(syncTimerRef.current);
      }
      syncTimerRef.current = setTimeout(() => {
        setIsSyncing(false);
        setLastSyncedAt(Date.now());
        syncTimerRef.current = null;
      }, 650);
    },
    [router],
  );

  const setBusy = useCallback(
    (sourceId: string, busy: boolean) => {
      const set = busySourcesRef.current;
      const had = set.has(sourceId);
      if (busy && !had) {
        set.add(sourceId);
        setDirtyCount(set.size);
      } else if (!busy && had) {
        set.delete(sourceId);
        setDirtyCount(set.size);
        if (set.size === 0 && needsRefreshRef.current) {
          triggerRefresh(false);
        }
      }
    },
    [triggerRefresh],
  );

  const notifySync = useCallback((scope: SyncScope) => {
    const now = Date.now();
    setLastSyncedAt(now);
    const channel = channelRef.current;
    if (!channel) return;
    if (!tabIdRef.current) {
      tabIdRef.current = createTabId();
    }
    if (lastRefreshAtRef.current === 0) {
      lastRefreshAtRef.current = Date.now();
    }
    const payload: SyncMessage = {
      senderId: tabIdRef.current,
      scope,
      at: now,
    };
    try {
      channel.postMessage(payload);
    } catch {
      // Ignore BroadcastChannel errors (closed context, etc.)
    }
  }, []);

  const refreshNow = useCallback(() => {
    triggerRefresh(true);
  }, [triggerRefresh]);

  useEffect(() => {
    if (!tabIdRef.current) {
      tabIdRef.current = createTabId();
    }

    let channel: BroadcastChannel | null = null;
    if (typeof BroadcastChannel !== "undefined") {
      try {
        channel = new BroadcastChannel(CHANNEL_NAME);
        channelRef.current = channel;
        channel.onmessage = (event: MessageEvent<SyncMessage>) => {
          const msg = event.data;
          if (!msg || msg.senderId === tabIdRef.current) return;
          triggerRefresh(false);
        };
      } catch {
        channelRef.current = null;
      }
    }

    const handleFocus = () => {
      triggerRefresh(false, PASSIVE_REFRESH_GAP_MS);
    };

    const handleVisibility = () => {
      if (document.visibilityState === "visible") {
        triggerRefresh(false, PASSIVE_REFRESH_GAP_MS);
      }
    };

    const handleOnline = () => {
      triggerRefresh(false);
    };

    window.addEventListener("focus", handleFocus);
    document.addEventListener("visibilitychange", handleVisibility);
    window.addEventListener("online", handleOnline);

    return () => {
      window.removeEventListener("focus", handleFocus);
      document.removeEventListener("visibilitychange", handleVisibility);
      window.removeEventListener("online", handleOnline);
      if (syncTimerRef.current !== null) {
        clearTimeout(syncTimerRef.current);
        syncTimerRef.current = null;
      }
      if (channel) {
        channel.close();
        channelRef.current = null;
      }
    };
  }, [triggerRefresh]);

  const value = useMemo<SyncContextValue>(
    () => ({
      isOnline,
      isSyncing,
      dirtyCount,
      lastSyncedAt,
      notifySync,
      setBusy,
      refreshNow,
    }),
    [isOnline, isSyncing, dirtyCount, lastSyncedAt, notifySync, setBusy, refreshNow],
  );

  return <SyncContext.Provider value={value}>{children}</SyncContext.Provider>;
}

const FALLBACK_SYNC: SyncContextValue = {
  isOnline: true,
  isSyncing: false,
  dirtyCount: 0,
  lastSyncedAt: null,
  notifySync: () => {},
  setBusy: () => {},
  refreshNow: () => {},
};

export function useSync(): SyncContextValue {
  return useContext(SyncContext) ?? FALLBACK_SYNC;
}
