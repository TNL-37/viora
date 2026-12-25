"use client";

import { useCallback, useEffect, useId, useMemo, useRef, useState } from "react";
import { useSync, type SyncScope } from "@/components/sync-provider";

export type AutoSaveStatus =
  | "idle"
  | "pending"
  | "saving"
  | "saved"
  | "error"
  | "offline";

export type AutoSaveResult<TData = string> =
  | { ok: true; data?: TData }
  | { ok: false; error: string; fieldErrors?: Record<string, string> };

export interface UseAutoSaveOptions<TPayload, TData = string> {
  saveFn: (payload: TPayload) => Promise<AutoSaveResult<TData>>;
  onSaved?: (data: TData | undefined, payload: TPayload) => void;
  onError?: (error: string, fieldErrors?: Record<string, string>) => void;
  debounceMs?: number;
  syncScope: SyncScope;
  draftKey?: string;
}

export interface UseAutoSaveHandle<TPayload> {
  status: AutoSaveStatus;
  lastSavedAt: number | null;
  error: string | null;
  pendingHint: string | null;
  hasUnsaved: boolean;
  schedule: (payload: TPayload, delayOverrideMs?: number) => void;
  saveNow: (payload: TPayload) => Promise<void>;
  setHint: (hint: string | null) => void;
  flush: () => Promise<void>;
  retry: () => Promise<void>;
  cancel: () => void;
  clearDraft: () => void;
}

interface StoredDraft<T> {
  version: 1;
  savedAt: number;
  data: T;
}

export function readStoredDraft<T>(key: string | undefined): T | null {
  if (!key || typeof window === "undefined") return null;
  try {
    const raw = window.localStorage.getItem(key);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<StoredDraft<T>>;
    if (parsed && parsed.version === 1 && "data" in parsed && parsed.data !== undefined) {
      return parsed.data;
    }
    return null;
  } catch {
    return null;
  }
}

export function writeStoredDraft<T>(key: string | undefined, data: T): void {
  if (!key || typeof window === "undefined") return;
  try {
    const wrapped: StoredDraft<T> = {
      version: 1,
      savedAt: Date.now(),
      data,
    };
    window.localStorage.setItem(key, JSON.stringify(wrapped));
  } catch {
    // Ignore storage quota or private-mode failures
  }
}

export function removeStoredDraft(key: string | undefined): void {
  if (!key || typeof window === "undefined") return;
  try {
    window.localStorage.removeItem(key);
  } catch {
    // Ignore storage errors
  }
}

export function useAutoSave<TPayload, TData = string>(
  options: UseAutoSaveOptions<TPayload, TData>,
): UseAutoSaveHandle<TPayload> {
  const {
    saveFn,
    onSaved,
    onError,
    debounceMs = 650,
    syncScope,
    draftKey,
  } = options;

  const sourceId = useId();
  const { notifySync, setBusy } = useSync();

  const [status, setStatus] = useState<AutoSaveStatus>("idle");
  const [lastSavedAt, setLastSavedAt] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pendingHint, setPendingHint] = useState<string | null>(null);
  const [hasUnsaved, setHasUnsaved] = useState(false);

  const saveFnRef = useRef(saveFn);
  const onSavedRef = useRef(onSaved);
  const onErrorRef = useRef(onError);
  const draftKeyRef = useRef(draftKey);
  const syncScopeRef = useRef(syncScope);

  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const retryTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const inFlightRef = useRef(false);
  const queuedPayloadRef = useRef<TPayload | null>(null);
  const lastFailedPayloadRef = useRef<TPayload | null>(null);
  const seqRef = useRef(0);
  const lastSavedSeqRef = useRef(0);
  const mountedRef = useRef(true);
  const retriedOnceRef = useRef(false);

  useEffect(() => {
    saveFnRef.current = saveFn;
    onSavedRef.current = onSaved;
    onErrorRef.current = onError;
    draftKeyRef.current = draftKey;
    syncScopeRef.current = syncScope;
  });

  const clearDraft = useCallback(() => {
    removeStoredDraft(draftKeyRef.current);
  }, []);

  const clearTimers = useCallback(() => {
    if (timerRef.current !== null) {
      clearTimeout(timerRef.current);
      timerRef.current = null;
    }
    if (retryTimerRef.current !== null) {
      clearTimeout(retryTimerRef.current);
      retryTimerRef.current = null;
    }
  }, []);

  const drainQueueRef = useRef<() => Promise<void>>(async () => {});

  const drainQueue = useCallback(async () => {
    if (inFlightRef.current) return;
    if (queuedPayloadRef.current === null) return;

    if (typeof navigator !== "undefined" && !navigator.onLine) {
      if (mountedRef.current) {
        setStatus("offline");
        setError(null);
      }
      setBusy(sourceId, true);
      return;
    }

    const payload = queuedPayloadRef.current;
    const payloadSeq = seqRef.current;
    queuedPayloadRef.current = null;
    inFlightRef.current = true;
    setBusy(sourceId, true);

    if (mountedRef.current) {
      setStatus("saving");
      setError(null);
      setPendingHint(null);
    }

    let result: AutoSaveResult<TData>;
    try {
      result = await saveFnRef.current(payload);
    } catch {
      result = {
        ok: false,
        error: "Connection dropped. Kept locally \u2014 retrying automatically.",
      };
    }

    inFlightRef.current = false;

    if (!result.ok) {
      lastFailedPayloadRef.current = payload;
      const offlineNow = typeof navigator !== "undefined" && !navigator.onLine;
      if (mountedRef.current) {
        setStatus(offlineNow ? "offline" : "error");
        setError(result.error);
        setHasUnsaved(true);
      }
      onErrorRef.current?.(result.error, result.fieldErrors);

      // Single gentle auto-retry on network-like errors without user action
      if (!offlineNow && !retriedOnceRef.current && !result.fieldErrors) {
        retriedOnceRef.current = true;
        retryTimerRef.current = setTimeout(() => {
          retryTimerRef.current = null;
          if (queuedPayloadRef.current === null && lastFailedPayloadRef.current !== null) {
            queuedPayloadRef.current = lastFailedPayloadRef.current;
            void drainQueueRef.current();
          }
        }, 3500);
      }
      setBusy(sourceId, true);
      return;
    }

    retriedOnceRef.current = false;
    lastFailedPayloadRef.current = null;
    lastSavedSeqRef.current = Math.max(lastSavedSeqRef.current, payloadSeq);
    onSavedRef.current?.(result.data, payload);
    notifySync(syncScopeRef.current);

    if (queuedPayloadRef.current !== null) {
      void drainQueueRef.current();
      return;
    }

    removeStoredDraft(draftKeyRef.current);
    setBusy(sourceId, false);
    if (mountedRef.current) {
      setStatus("saved");
      setLastSavedAt(Date.now());
      setError(null);
      setHasUnsaved(false);
    }
  }, [notifySync, setBusy, sourceId]);

  useEffect(() => {
    drainQueueRef.current = drainQueue;
  }, [drainQueue]);

  const schedule = useCallback(
    (payload: TPayload, delayOverrideMs?: number) => {
      if (retryTimerRef.current !== null) {
        clearTimeout(retryTimerRef.current);
        retryTimerRef.current = null;
      }
      retriedOnceRef.current = false;
      seqRef.current += 1;
      queuedPayloadRef.current = payload;
      writeStoredDraft(draftKeyRef.current, payload);
      setBusy(sourceId, true);
      setHasUnsaved(true);
      setError(null);
      setPendingHint(null);

      if (typeof navigator !== "undefined" && !navigator.onLine) {
        setStatus("offline");
        return;
      }

      if (!inFlightRef.current) {
        setStatus("pending");
      }

      if (timerRef.current !== null) {
        clearTimeout(timerRef.current);
      }
      const delay = delayOverrideMs ?? debounceMs;
      timerRef.current = setTimeout(() => {
        timerRef.current = null;
        void drainQueueRef.current();
      }, delay);
    },
    [debounceMs, setBusy, sourceId],
  );

  const flush = useCallback(async () => {
    if (timerRef.current !== null) {
      clearTimeout(timerRef.current);
      timerRef.current = null;
    }
    if (queuedPayloadRef.current !== null) {
      await drainQueueRef.current();
    } else if (lastFailedPayloadRef.current !== null) {
      queuedPayloadRef.current = lastFailedPayloadRef.current;
      await drainQueueRef.current();
    }
  }, []);

  const saveNow = useCallback(
    async (payload: TPayload) => {
      schedule(payload, 0);
      await flush();
    },
    [flush, schedule],
  );

  const retry = useCallback(async () => {
    retriedOnceRef.current = false;
    await flush();
  }, [flush]);

  const cancel = useCallback(() => {
    clearTimers();
    queuedPayloadRef.current = null;
    lastFailedPayloadRef.current = null;
    retriedOnceRef.current = false;
    removeStoredDraft(draftKeyRef.current);
    setBusy(sourceId, false);
    if (mountedRef.current) {
      setHasUnsaved(false);
      setError(null);
      setPendingHint(null);
      if (!inFlightRef.current) {
        setStatus((prev) => (prev === "saved" ? "saved" : "idle"));
      }
    }
  }, [clearTimers, setBusy, sourceId]);

  const setHint = useCallback((hint: string | null) => {
    if (mountedRef.current) {
      setPendingHint(hint);
    }
  }, []);

  useEffect(() => {
    mountedRef.current = true;

    const handleVisibility = () => {
      if (document.visibilityState === "hidden") {
        void flush();
      }
    };
    const handlePageHide = () => {
      void flush();
    };
    const handleOnline = () => {
      if (queuedPayloadRef.current !== null || lastFailedPayloadRef.current !== null) {
        retriedOnceRef.current = false;
        void flush();
      }
    };

    document.addEventListener("visibilitychange", handleVisibility);
    window.addEventListener("pagehide", handlePageHide);
    window.addEventListener("online", handleOnline);

    return () => {
      mountedRef.current = false;
      document.removeEventListener("visibilitychange", handleVisibility);
      window.removeEventListener("pagehide", handlePageHide);
      window.removeEventListener("online", handleOnline);
      if (timerRef.current !== null) {
        clearTimeout(timerRef.current);
        timerRef.current = null;
      }
      if (retryTimerRef.current !== null) {
        clearTimeout(retryTimerRef.current);
        retryTimerRef.current = null;
      }
      if (queuedPayloadRef.current !== null) {
        void drainQueueRef.current();
      }
      setBusy(sourceId, false);
    };
  }, [flush, setBusy, sourceId]);

  return useMemo(
    () => ({
      status,
      lastSavedAt,
      error,
      pendingHint,
      hasUnsaved,
      schedule,
      saveNow,
      setHint,
      flush,
      retry,
      cancel,
      clearDraft,
    }),
    [
      status,
      lastSavedAt,
      error,
      pendingHint,
      hasUnsaved,
      schedule,
      saveNow,
      setHint,
      flush,
      retry,
      cancel,
      clearDraft,
    ],
  );
}
