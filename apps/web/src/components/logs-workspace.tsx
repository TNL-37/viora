"use client";

import { useCallback, useEffect, useRef, useState, useTransition } from "react";
import {
  AlertCircle,
  AlertTriangle,
  CheckCircle2,
  Droplets,
  Flame,
  HeartPulse,
  Moon,
  Plus,
  RotateCcw,
  Scale,
  Sparkles,
  Trash2,
  Undo2,
} from "lucide-react";
import { kgToLb, lbToKg, ozToMl, roundTo } from "@viora/engine";
import {
  deleteDailyCheckInAction,
  deleteSleepLogAction,
  deleteWaterLogAction,
  deleteWeightLogAction,
  logSleepAction,
  logWaterAction,
  logWeightAction,
  updateSleepLogAction,
  updateWeightLogAction,
  upsertDailyCheckInAction,
} from "@/app/actions/logging";
import { SaveStatus } from "@/components/save-status";
import { useSync } from "@/components/sync-provider";
import { Button } from "@/components/ui/button";
import { WeightTrendChart } from "@/components/weight-trend-chart";
import {
  WATER_QUICK_PRESETS_ML,
  WATER_QUICK_PRESETS_OZ,
  formatMinutesAsHoursMinutes,
  formatShortDateLabel,
  formatWaterDisplay,
  formatWeightDeltaDisplay,
  formatWeightDisplay,
} from "@/lib/logging";
import type { LogsPageData } from "@/lib/logging-queries";
import {
  readStoredDraft,
  removeStoredDraft,
  useAutoSave,
  writeStoredDraft,
} from "@/lib/use-auto-save";

type Feedback = { kind: "ok" | "error"; text: string; undoId?: string } | null;

interface WeightPayload {
  weightKg: number;
  loggedDate: string;
  note: string | null;
}

interface SleepPayload {
  date: string;
  durationMinutes: number;
  quality: number | null;
}

interface CheckInPayload {
  date: string;
  energy: number;
  soreness: number;
  stress: number;
  note: string | null;
}

const READINESS_STYLES = {
  PEAK: {
    badge: "border-viora-emerald/40 bg-viora-emerald/15 text-viora-emerald",
    text: "text-viora-emerald",
    bar: "bg-viora-emerald",
    label: "Peak",
  },
  GOOD: {
    badge: "border-viora-cyan/40 bg-viora-cyan/15 text-viora-cyan",
    text: "text-viora-cyan",
    bar: "bg-viora-cyan",
    label: "Good",
  },
  MODERATE: {
    badge: "border-viora-amber/40 bg-viora-amber/15 text-viora-amber",
    text: "text-viora-amber",
    bar: "bg-viora-amber",
    label: "Moderate",
  },
  LOW: {
    badge: "border-viora-coral/40 bg-viora-coral/15 text-viora-coral",
    text: "text-viora-coral",
    bar: "bg-viora-coral",
    label: "Low",
  },
} as const;

const RECOMMENDATION_LABELS = {
  PUSH: "Push load",
  NORMAL: "Planned volume",
  REDUCE_VOLUME: "Trim volume",
  RECOVERY: "Active recovery",
} as const;

const SLEEP_PRESETS = [
  { label: "6h", hours: "6", minutes: "0" },
  { label: "7h", hours: "7", minutes: "0" },
  { label: "7.5h", hours: "7", minutes: "30" },
  { label: "8h", hours: "8", minutes: "0" },
  { label: "30m nap", hours: "0", minutes: "30" },
] as const;

function parseFiniteNumber(raw: string): number | null {
  const cleaned = raw.trim().replaceAll(",", "");
  if (!cleaned) return null;
  const num = Number(cleaned);
  return Number.isFinite(num) ? num : null;
}

function StatusBanner({
  feedback,
  onUndo,
  undoDisabled,
}: {
  feedback: Feedback;
  onUndo?: (id: string) => void;
  undoDisabled?: boolean;
}) {
  if (!feedback) return null;
  const isOk = feedback.kind === "ok";
  return (
    <div
      className={`flex items-center justify-between gap-2 rounded-lg border px-3 py-2 text-xs ${
        isOk
          ? "border-viora-emerald/40 bg-viora-emerald/10 text-viora-emerald"
          : "border-viora-coral/40 bg-viora-coral/10 text-viora-coral"
      }`}
    >
      <div className="flex items-start gap-2">
        {isOk ? (
          <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0" />
        ) : (
          <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
        )}
        <span>{feedback.text}</span>
      </div>
      {feedback.undoId && onUndo ? (
        <button
          type="button"
          disabled={undoDisabled}
          onClick={() => onUndo(feedback.undoId!)}
          className="inline-flex shrink-0 items-center gap-1 rounded border border-current/30 px-2 py-0.5 font-mono text-[10px] hover:bg-background/40 disabled:opacity-50"
        >
          <Undo2 className="h-3 w-3" />
          Undo
        </button>
      ) : null}
    </div>
  );
}

function RatingScale({
  idPrefix,
  label,
  lowLabel,
  highLabel,
  value,
  onChange,
  accentClass,
}: {
  idPrefix: string;
  label: string;
  lowLabel: string;
  highLabel: string;
  value: number;
  onChange: (next: number) => void;
  accentClass: string;
}) {
  return (
    <div className="space-y-1.5">
      <div className="flex items-center justify-between text-xs">
        <span className="font-medium text-foreground">{label}</span>
        <span className="font-mono text-muted-foreground">
          {value}/5 &middot;{" "}
          {value <= 2 ? lowLabel : value >= 4 ? highLabel : "Moderate"}
        </span>
      </div>
      <div className="grid grid-cols-5 gap-1.5" role="group" aria-label={label}>
        {[1, 2, 3, 4, 5].map((rating) => {
          const active = value === rating;
          return (
            <button
              key={`${idPrefix}-${rating}`}
              type="button"
              onClick={() => onChange(rating)}
              aria-pressed={active}
              className={`h-9 rounded-lg border font-mono text-sm font-semibold transition-colors ${
                active
                  ? accentClass
                  : "border-border bg-background/60 text-muted-foreground hover:bg-muted hover:text-foreground"
              }`}
            >
              {rating}
            </button>
          );
        })}
      </div>
      <div className="flex justify-between text-[11px] text-muted-foreground">
        <span>{lowLabel}</span>
        <span>{highLabel}</span>
      </div>
    </div>
  );
}

export function LogsWorkspace({ data }: { data: LogsPageData }) {
  const { profile, todayIso } = data;
  const { notifySync } = useSync();
  const unitSystem = profile.unitSystem;
  const weightUnitLabel = unitSystem === "IMPERIAL" ? "lb" : "kg";
  const waterUnitLabel = unitSystem === "IMPERIAL" ? "fl oz" : "ml";
  const userPrefix = `viora:draft:${profile.userId}`;
  const waterDraftKey = `${userPrefix}:water-custom`;
  const weightDraftKey = `${userPrefix}:weight`;
  const sleepDraftKey = `${userPrefix}:sleep`;
  const checkInDraftKey = `${userPrefix}:checkin`;

  // Weight state (auto-save + in-place update to avoid duplicate rows)
  const [weightValue, setWeightValue] = useState("");
  const [weightDate, setWeightDate] = useState(todayIso);
  const [weightNote, setWeightNote] = useState("");
  const [activeWeightId, setActiveWeightId] = useState<string | null>(null);
  const activeWeightIdRef = useRef<string | null>(null);
  const weightEpochRef = useRef(0);
  const [weightFeedback, setWeightFeedback] = useState<Feedback>(null);
  const [deletingWeightId, setDeletingWeightId] = useState<string | null>(null);
  const [isWeightDeleting, startWeightDelete] = useTransition();

  const saveWeightFn = useCallback(async (payload: WeightPayload) => {
    const epoch = weightEpochRef.current;
    const existingId = activeWeightIdRef.current;
    const res = existingId
      ? await updateWeightLogAction({ id: existingId, ...payload })
      : await logWeightAction(payload);
    if (!res.ok) return res;
    if (epoch !== weightEpochRef.current) {
      return { ok: true as const, data: undefined };
    }
    activeWeightIdRef.current = res.id;
    return { ok: true as const, data: res.id };
  }, []);

  const weightAutoSave = useAutoSave<WeightPayload, string>({
    saveFn: saveWeightFn,
    onSaved: (id) => {
      if (id) setActiveWeightId(id);
      setWeightFeedback(null);
    },
    debounceMs: 750,
    syncScope: "weight",
    draftKey: weightDraftKey,
  });

  // Water state (1-tap presets instant + Undo; custom draft remembered)
  const [waterCustom, setWaterCustom] = useState("");
  const [waterDate, setWaterDate] = useState(todayIso);
  const [waterFeedback, setWaterFeedback] = useState<Feedback>(null);
  const [deletingWaterId, setDeletingWaterId] = useState<string | null>(null);
  const [isWaterPending, startWaterTransition] = useTransition();

  // Sleep state (auto-save once user touches a field or preset)
  const [sleepDate, setSleepDate] = useState(todayIso);
  const [sleepHours, setSleepHours] = useState("7");
  const [sleepMinutes, setSleepMinutes] = useState("30");
  const [sleepQuality, setSleepQuality] = useState<number | null>(null);
  const [activeSleepId, setActiveSleepId] = useState<string | null>(null);
  const activeSleepIdRef = useRef<string | null>(null);
  const sleepEpochRef = useRef(0);
  const [sleepFeedback, setSleepFeedback] = useState<Feedback>(null);
  const [deletingSleepId, setDeletingSleepId] = useState<string | null>(null);
  const [isSleepDeleting, startSleepDelete] = useTransition();

  const saveSleepFn = useCallback(async (payload: SleepPayload) => {
    const epoch = sleepEpochRef.current;
    const existingId = activeSleepIdRef.current;
    const res = existingId
      ? await updateSleepLogAction({ id: existingId, ...payload })
      : await logSleepAction(payload);
    if (!res.ok) return res;
    if (epoch !== sleepEpochRef.current) {
      return { ok: true as const, data: undefined };
    }
    activeSleepIdRef.current = res.id;
    return { ok: true as const, data: res.id };
  }, []);

  const sleepAutoSave = useAutoSave<SleepPayload, string>({
    saveFn: saveSleepFn,
    onSaved: (id) => {
      if (id) setActiveSleepId(id);
      setSleepFeedback(null);
    },
    debounceMs: 650,
    syncScope: "sleep",
    draftKey: sleepDraftKey,
  });

  // Daily check-in state (unique upsert per user+date)
  const [checkInDate, setCheckInDate] = useState(todayIso);
  const [energy, setEnergy] = useState(data.checkIn.today?.energy ?? 3);
  const [soreness, setSoreness] = useState(data.checkIn.today?.soreness ?? 2);
  const [stress, setStress] = useState(data.checkIn.today?.stress ?? 2);
  const [checkInNote, setCheckInNote] = useState(data.checkIn.today?.note ?? "");
  const [checkInFeedback, setCheckInFeedback] = useState<Feedback>(null);
  const [deletingCheckInId, setDeletingCheckInId] = useState<string | null>(null);
  const [isCheckInDeleting, startCheckInDelete] = useTransition();

  const saveCheckInFn = useCallback(async (payload: CheckInPayload) => {
    const res = await upsertDailyCheckInAction(payload);
    if (!res.ok) return res;
    return { ok: true as const, data: res.id };
  }, []);

  const checkInAutoSave = useAutoSave<CheckInPayload, string>({
    saveFn: saveCheckInFn,
    onSaved: () => {
      setCheckInFeedback(null);
    },
    debounceMs: 250,
    syncScope: "checkin",
    draftKey: checkInDraftKey,
  });

  const existingCheckInForDate =
    data.checkIn.recentEntries.find((entry) => entry.date === checkInDate) ?? null;

  // Keep check-in inputs synced when another tab updates the same date (only when idle)
  const serverCheckInSig = existingCheckInForDate
    ? `${existingCheckInForDate.id}:${existingCheckInForDate.energy}:${existingCheckInForDate.soreness}:${existingCheckInForDate.stress}:${existingCheckInForDate.note ?? ""}`
    : `${checkInDate}:none`;
  const [prevServerCheckInSig, setPrevServerCheckInSig] = useState(serverCheckInSig);
  if (serverCheckInSig !== prevServerCheckInSig) {
    setPrevServerCheckInSig(serverCheckInSig);
    if (!checkInAutoSave.hasUnsaved && !checkInAutoSave.pendingHint && checkInAutoSave.status !== "saving" && checkInAutoSave.status !== "pending") {
      if (existingCheckInForDate) {
        setEnergy(existingCheckInForDate.energy);
        setSoreness(existingCheckInForDate.soreness);
        setStress(existingCheckInForDate.stress);
        setCheckInNote(existingCheckInForDate.note ?? "");
      }
    }
  }

  // Restore any offline/unsaved drafts once on mount (async timer avoids sync setState in effect)
  const hydratedRef = useRef(false);
  useEffect(() => {
    if (hydratedRef.current) return;
    const t = setTimeout(() => {
      hydratedRef.current = true;
      const wDraft = readStoredDraft<WeightPayload>(weightDraftKey);
      if (wDraft && Number.isFinite(wDraft.weightKg) && wDraft.weightKg >= 25 && wDraft.weightKg <= 350) {
        const display =
          unitSystem === "IMPERIAL"
            ? String(roundTo(kgToLb(wDraft.weightKg), 1))
            : String(roundTo(wDraft.weightKg, 1));
        setWeightValue(display);
        setWeightDate(wDraft.loggedDate || todayIso);
        setWeightNote(wDraft.note ?? "");
        weightAutoSave.schedule(wDraft, 400);
      }

      const waterDraft = readStoredDraft<string>(waterDraftKey);
      if (waterDraft) {
        setWaterCustom(waterDraft);
      }

      const sDraft = readStoredDraft<SleepPayload>(sleepDraftKey);
      if (sDraft && sDraft.durationMinutes >= 15 && sDraft.durationMinutes <= 1440) {
        setSleepDate(sDraft.date || todayIso);
        setSleepHours(String(Math.floor(sDraft.durationMinutes / 60)));
        setSleepMinutes(String(sDraft.durationMinutes % 60));
        setSleepQuality(sDraft.quality ?? null);
        sleepAutoSave.schedule(sDraft, 400);
      }

      const cDraft = readStoredDraft<CheckInPayload>(checkInDraftKey);
      if (cDraft && cDraft.date) {
        setCheckInDate(cDraft.date);
        setEnergy(cDraft.energy);
        setSoreness(cDraft.soreness);
        setStress(cDraft.stress);
        setCheckInNote(cDraft.note ?? "");
        checkInAutoSave.schedule(cDraft, 400);
      }
    }, 0);
    return () => clearTimeout(t);
  }, [
    checkInAutoSave,
    checkInDraftKey,
    sleepAutoSave,
    sleepDraftKey,
    todayIso,
    unitSystem,
    waterDraftKey,
    weightAutoSave,
    weightDraftKey,
  ]);

  // Weight auto-save handlers
  function queueWeight(nextRaw: string, nextDate: string, nextNote: string, delay?: number) {
    setWeightFeedback(null);
    if (!nextRaw.trim()) {
      if (activeWeightIdRef.current === null) {
        weightAutoSave.cancel();
      } else {
        weightAutoSave.setHint("Keep a weight or delete entry");
      }
      return;
    }
    const num = parseFiniteNumber(nextRaw);
    if (num === null) {
      weightAutoSave.setHint(`Waiting for valid ${weightUnitLabel}`);
      return;
    }
    const weightKg =
      unitSystem === "IMPERIAL" ? roundTo(lbToKg(num), 3) : roundTo(num, 3);
    if (weightKg < 25 || weightKg > 350) {
      const range = unitSystem === "IMPERIAL" ? "55-772 lb" : "25-350 kg";
      weightAutoSave.setHint(`Waiting for valid weight (${range})`);
      return;
    }
    weightAutoSave.schedule(
      {
        weightKg,
        loggedDate: nextDate || todayIso,
        note: nextNote.trim() || null,
      },
      delay,
    );
  }

  function handleNewWeight() {
    weightEpochRef.current += 1;
    weightAutoSave.cancel();
    activeWeightIdRef.current = null;
    setActiveWeightId(null);
    setWeightValue("");
    setWeightDate(todayIso);
    setWeightNote("");
    setWeightFeedback(null);
  }

  function handleDeleteWeight(id: string) {
    setWeightFeedback(null);
    setDeletingWeightId(id);
    if (id === activeWeightIdRef.current) {
      weightEpochRef.current += 1;
      weightAutoSave.cancel();
      activeWeightIdRef.current = null;
      setActiveWeightId(null);
      setWeightValue("");
      setWeightNote("");
    }
    startWeightDelete(async () => {
      const res = await deleteWeightLogAction({ id });
      setDeletingWeightId(null);
      if (!res.ok) {
        setWeightFeedback({ kind: "error", text: res.error });
        return;
      }
      notifySync("weight");
      setWeightFeedback({ kind: "ok", text: "Weight entry removed." });
    });
  }

  // Hydration handlers (additive: instant presets + Undo; custom Enter/click-to-add)
  function submitWaterMl(amountMl: number) {
    setWaterFeedback(null);
    startWaterTransition(async () => {
      const res = await logWaterAction({
        amountMl,
        loggedDate: waterDate,
      });
      if (!res.ok) {
        setWaterFeedback({ kind: "error", text: res.error });
        return;
      }
      setWaterCustom("");
      removeStoredDraft(waterDraftKey);
      notifySync("water");
      setWaterFeedback({
        kind: "ok",
        text: `Synced +${formatWaterDisplay(amountMl, unitSystem)}.`,
        undoId: res.id,
      });
    });
  }

  function handleWaterCustomChange(raw: string) {
    setWaterCustom(raw);
    if (raw.trim()) {
      writeStoredDraft(waterDraftKey, raw);
    } else {
      removeStoredDraft(waterDraftKey);
    }
  }

  function handleWaterCustomSubmit(e: React.FormEvent) {
    e.preventDefault();
    const num = parseFiniteNumber(waterCustom);
    if (num === null) {
      setWaterFeedback({
        kind: "error",
        text: `Enter a valid amount in ${waterUnitLabel}.`,
      });
      return;
    }
    const amountMl =
      unitSystem === "IMPERIAL" ? Math.round(ozToMl(num)) : Math.round(num);
    submitWaterMl(amountMl);
  }

  function handleDeleteWater(id: string) {
    setWaterFeedback(null);
    setDeletingWaterId(id);
    startWaterTransition(async () => {
      const res = await deleteWaterLogAction({ id });
      setDeletingWaterId(null);
      if (!res.ok) {
        setWaterFeedback({ kind: "error", text: res.error });
        return;
      }
      notifySync("water");
      setWaterFeedback({ kind: "ok", text: "Water entry removed." });
    });
  }

  // Sleep auto-save handlers
  function queueSleep(
    nextDate: string,
    nextHours: string,
    nextMinutes: string,
    nextQuality: number | null,
    delay?: number,
  ) {
    setSleepFeedback(null);
    const hrs = parseFiniteNumber(nextHours) ?? 0;
    const mins = parseFiniteNumber(nextMinutes) ?? 0;
    const durationMinutes = Math.round(hrs * 60 + mins);
    if (durationMinutes < 15 || durationMinutes > 1440) {
      sleepAutoSave.setHint("Waiting for 15m to 24h total");
      return;
    }
    sleepAutoSave.schedule(
      {
        date: nextDate || todayIso,
        durationMinutes,
        quality: nextQuality,
      },
      delay,
    );
  }

  function handleNewSleep() {
    sleepEpochRef.current += 1;
    sleepAutoSave.cancel();
    activeSleepIdRef.current = null;
    setActiveSleepId(null);
    setSleepDate(todayIso);
    setSleepHours("7");
    setSleepMinutes("30");
    setSleepQuality(null);
    setSleepFeedback(null);
  }

  function handleDeleteSleep(id: string) {
    setSleepFeedback(null);
    setDeletingSleepId(id);
    if (id === activeSleepIdRef.current) {
      sleepEpochRef.current += 1;
      sleepAutoSave.cancel();
      activeSleepIdRef.current = null;
      setActiveSleepId(null);
    }
    startSleepDelete(async () => {
      const res = await deleteSleepLogAction({ id });
      setDeletingSleepId(null);
      if (!res.ok) {
        setSleepFeedback({ kind: "error", text: res.error });
        return;
      }
      notifySync("sleep");
      setSleepFeedback({ kind: "ok", text: "Sleep entry removed." });
    });
  }

  // Daily Check-In auto-save handlers
  function handleCheckInDateChange(nextDate: string) {
    // Flush any pending tap on previous date before switching
    void checkInAutoSave.flush();
    setCheckInDate(nextDate);
    setCheckInFeedback(null);
    const match = data.checkIn.recentEntries.find((e) => e.date === nextDate);
    if (match) {
      setEnergy(match.energy);
      setSoreness(match.soreness);
      setStress(match.stress);
      setCheckInNote(match.note ?? "");
    } else {
      setEnergy(3);
      setSoreness(2);
      setStress(2);
      setCheckInNote("");
    }
  }

  function queueCheckIn(
    nextEnergy: number,
    nextSoreness: number,
    nextStress: number,
    nextNote: string,
    delay = 250,
  ) {
    setCheckInFeedback(null);
    checkInAutoSave.schedule(
      {
        date: checkInDate || todayIso,
        energy: nextEnergy,
        soreness: nextSoreness,
        stress: nextStress,
        note: nextNote.trim() || null,
      },
      delay,
    );
  }

  function handleDeleteCheckIn(id: string) {
    setCheckInFeedback(null);
    setDeletingCheckInId(id);
    if (id === existingCheckInForDate?.id) {
      checkInAutoSave.cancel();
    }
    startCheckInDelete(async () => {
      const res = await deleteDailyCheckInAction({ id });
      setDeletingCheckInId(null);
      if (!res.ok) {
        setCheckInFeedback({ kind: "error", text: res.error });
        return;
      }
      notifySync("checkin");
      setCheckInFeedback({ kind: "ok", text: "Check-in removed." });
      if (id === existingCheckInForDate?.id) {
        setEnergy(3);
        setSoreness(2);
        setStress(2);
        setCheckInNote("");
      }
    });
  }

  const readiness = data.readiness;
  const readinessStyle = readiness ? READINESS_STYLES[readiness.tier] : null;
  const waterPct = Math.min(
    100,
    Math.round((data.water.todayMl / Math.max(1, data.water.targetMl)) * 100),
  );
  const sleepTargetMinutes = Math.round(profile.targetSleepHours * 60);
  const sleepPct = Math.min(
    100,
    Math.round((data.sleep.todayMinutes / Math.max(1, sleepTargetMinutes)) * 100),
  );

  const readinessComponents = readiness
    ? [
        { label: "Sleep duration", value: readiness.componentScores.sleepDuration },
        { label: "Sleep quality", value: readiness.componentScores.sleepQuality },
        { label: "Freshness (soreness)", value: readiness.componentScores.soreness },
        { label: "Calmness (stress)", value: readiness.componentScores.stress },
        { label: "Hydration", value: readiness.componentScores.hydration },
        { label: "Energy", value: readiness.componentScores.energy },
      ].filter((item): item is { label: string; value: number } => item.value !== null)
    : [];

  return (
    <div className="space-y-6">
      {/* Top Engine Intelligence Summary */}
      <section className="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
        <article className="rounded-2xl border border-border bg-card p-5">
          <div className="mb-3 flex items-center justify-between gap-2">
            <span className="inline-flex items-center gap-1.5 text-xs font-medium text-muted-foreground">
              <HeartPulse className="h-4 w-4 text-viora-emerald" />
              Readiness Today
            </span>
            {readiness && readinessStyle ? (
              <span
                className={`rounded-full border px-2 py-0.5 font-mono text-[10px] font-semibold uppercase ${readinessStyle.badge}`}
              >
                {readinessStyle.label}
              </span>
            ) : null}
          </div>
          {readiness && readinessStyle ? (
            <div className="space-y-2.5">
              <div className="flex items-baseline gap-2">
                <span className={`font-mono text-3xl font-bold ${readinessStyle.text}`}>
                  {readiness.score}
                </span>
                <span className="font-mono text-xs text-muted-foreground">/ 100</span>
                <span className="ml-auto text-xs font-medium text-foreground">
                  {RECOMMENDATION_LABELS[readiness.recommendation]}
                </span>
              </div>
              <div className="h-2 w-full overflow-hidden rounded-full bg-muted">
                <div
                  className={`h-full rounded-full transition-all ${readinessStyle.bar}`}
                  style={{ width: `${readiness.score}%` }}
                />
              </div>
              <p className="text-xs leading-relaxed text-muted-foreground">
                {readiness.summary}
              </p>
              {readiness.sleepDebtPenalty > 0 ? (
                <p className="font-mono text-[11px] text-viora-amber">
                  Includes -{readiness.sleepDebtPenalty} pt sleep-debt penalty
                </p>
              ) : null}
            </div>
          ) : (
            <p className="text-sm text-muted-foreground">
              Log today&apos;s sleep, water, or check-in to unlock your readiness
              score and training guidance.
            </p>
          )}
        </article>

        <article className="rounded-2xl border border-border bg-card p-5">
          <div className="mb-3 flex items-center justify-between gap-2">
            <span className="inline-flex items-center gap-1.5 text-xs font-medium text-muted-foreground">
              <Flame className="h-4 w-4 text-viora-amber" />
              Adaptive TDEE
            </span>
            {data.adaptiveTdee ? (
              <span className="rounded-full border border-border bg-muted/50 px-2 py-0.5 font-mono text-[10px] font-medium uppercase text-muted-foreground">
                {data.adaptiveTdee.confidenceTier} conf.
              </span>
            ) : null}
          </div>
          {data.adaptiveTdee && data.energyPlan ? (
            <div className="space-y-2">
              <div className="flex items-baseline gap-2">
                <span className="font-mono text-3xl font-bold text-foreground">
                  {data.adaptiveTdee.estimatedTdee.toLocaleString("en-US")}
                </span>
                <span className="font-mono text-xs text-muted-foreground">kcal/d</span>
              </div>
              <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs">
                <span className="text-muted-foreground">
                  Target:{" "}
                  <strong className="font-mono text-viora-emerald">
                    {data.adaptiveTdee.recommendedCalories.toLocaleString("en-US")}
                  </strong>{" "}
                  <span className="font-mono text-[11px] text-muted-foreground">
                    ({data.adaptiveTdee.calorieMin}&ndash;{data.adaptiveTdee.calorieMax})
                  </span>
                </span>
              </div>
              {data.adaptiveTdee.macros ? (
                <div className="flex items-center gap-3 font-mono text-[11px] text-muted-foreground">
                  <span>P {data.adaptiveTdee.macros.proteinG}g</span>
                  <span>C {data.adaptiveTdee.macros.carbsG}g</span>
                  <span>F {data.adaptiveTdee.macros.fatG}g</span>
                </div>
              ) : null}
              <p className="text-[11px] leading-relaxed text-muted-foreground">
                {data.adaptiveTdee.confidenceTier === "NONE"
                  ? "Using static Mifflin-St Jeor baseline until meal logs land on Day 8."
                  : `Blended from ${data.adaptiveTdee.weightDayCount} weigh-in & ${data.adaptiveTdee.calorieDayCount} calorie days.`}
              </p>
              {data.adaptiveTdee.safetyNote ? (
                <p className="text-[11px] text-viora-amber">
                  {data.adaptiveTdee.safetyNote}
                </p>
              ) : null}
            </div>
          ) : (
            <p className="text-sm text-muted-foreground">
              Finish height, DOB, sex, and weight in Settings to calculate your
              baseline and adaptive TDEE.
            </p>
          )}
        </article>

        <article className="rounded-2xl border border-border bg-card p-5">
          <div className="mb-3 flex items-center justify-between gap-2">
            <span className="inline-flex items-center gap-1.5 text-xs font-medium text-muted-foreground">
              <Scale className="h-4 w-4 text-viora-cyan" />
              Trend Weight
            </span>
            {data.weight.outlierCount > 0 ? (
              <span className="inline-flex items-center gap-1 rounded-full border border-viora-amber/40 bg-viora-amber/10 px-2 py-0.5 font-mono text-[10px] text-viora-amber">
                <AlertTriangle className="h-3 w-3" />
                {data.weight.outlierCount} outlier
                {data.weight.outlierCount === 1 ? "" : "s"}
              </span>
            ) : null}
          </div>
          {data.weight.latestTrendKg !== null ? (
            <div className="space-y-2">
              <div className="flex items-baseline gap-2">
                <span className="font-mono text-3xl font-bold text-foreground">
                  {formatWeightDisplay(data.weight.latestTrendKg, unitSystem)}
                </span>
              </div>
              <div className="space-y-1 text-xs text-muted-foreground">
                <div className="flex justify-between gap-2">
                  <span>Latest scale</span>
                  <span className="font-mono text-foreground">
                    {data.weight.latestKg !== null
                      ? formatWeightDisplay(data.weight.latestKg, unitSystem)
                      : "--"}
                  </span>
                </div>
                <div className="flex justify-between gap-2">
                  <span>7-day slope</span>
                  <span className="font-mono text-foreground">
                    {data.weight.slope7d
                      ? `${formatWeightDeltaDisplay(data.weight.slope7d.slopeKgPerWeek, unitSystem)}/wk`
                      : "Need 2+ days"}
                  </span>
                </div>
                <div className="flex justify-between gap-2">
                  <span>28-day slope</span>
                  <span className="font-mono text-foreground">
                    {data.weight.slope28d
                      ? `${formatWeightDeltaDisplay(data.weight.slope28d.slopeKgPerWeek, unitSystem)}/wk`
                      : "Need 2+ days"}
                  </span>
                </div>
              </div>
            </div>
          ) : (
            <p className="text-sm text-muted-foreground">
              No weigh-ins logged yet. Record today&apos;s scale weight below.
            </p>
          )}
        </article>

        <article className="rounded-2xl border border-border bg-card p-5">
          <div className="mb-3 flex items-center gap-1.5 text-xs font-medium text-muted-foreground">
            <Sparkles className="h-4 w-4 text-viora-cyan" />
            Today&apos;s Recovery
          </div>
          <div className="space-y-3">
            <div className="space-y-1">
              <div className="flex justify-between text-xs">
                <span className="inline-flex items-center gap-1 text-muted-foreground">
                  <Droplets className="h-3.5 w-3.5 text-viora-cyan" />
                  Water
                </span>
                <span className="font-mono text-foreground">
                  {formatWaterDisplay(data.water.todayMl, unitSystem)} /{" "}
                  {formatWaterDisplay(data.water.targetMl, unitSystem)}
                </span>
              </div>
              <div className="h-1.5 w-full overflow-hidden rounded-full bg-muted">
                <div
                  className="h-full rounded-full bg-viora-cyan transition-all"
                  style={{ width: `${waterPct}%` }}
                />
              </div>
            </div>

            <div className="space-y-1">
              <div className="flex justify-between text-xs">
                <span className="inline-flex items-center gap-1 text-muted-foreground">
                  <Moon className="h-3.5 w-3.5 text-viora-emerald" />
                  Sleep
                </span>
                <span className="font-mono text-foreground">
                  {data.sleep.todayMinutes > 0
                    ? formatMinutesAsHoursMinutes(data.sleep.todayMinutes)
                    : "0m"}{" "}
                  / {profile.targetSleepHours}h
                </span>
              </div>
              <div className="h-1.5 w-full overflow-hidden rounded-full bg-muted">
                <div
                  className="h-full rounded-full bg-viora-emerald transition-all"
                  style={{ width: `${sleepPct}%` }}
                />
              </div>
            </div>

            <div className="flex justify-between border-t border-border pt-2 text-[11px] text-muted-foreground">
              <span>7-day sleep debt</span>
              <span className="font-mono text-foreground">
                {data.sleep.debt7d ? `${data.sleep.debt7d.sleepDebtHours}h` : "--"}
              </span>
            </div>
          </div>
        </article>
      </section>

      {/* Interactive Weight Trend Chart */}
      <section className="rounded-2xl border border-border bg-card p-5 sm:p-6">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-base font-semibold tracking-tight">
              Weight Trend (EWMA Smoothed)
            </h2>
            <p className="text-xs text-muted-foreground">
              Gap-aware smoothing dampens daily water fluctuations and flags
              sudden jumps (&gt; 2 kg within 3 days).
            </p>
          </div>
          {data.weight.trendDeltaFromStartKg !== null ? (
            <span className="rounded-lg border border-border bg-muted/40 px-2.5 py-1 font-mono text-xs text-foreground">
              Overall:{" "}
              {formatWeightDeltaDisplay(
                data.weight.trendDeltaFromStartKg,
                unitSystem,
              )}
            </span>
          ) : null}
        </div>
        <WeightTrendChart
          points={data.weight.trendPoints}
          targetWeightKg={profile.targetWeightKg}
          unitSystem={unitSystem}
        />
      </section>

      {/* Readiness Component Breakdown */}
      {readiness && readinessComponents.length > 0 ? (
        <section className="rounded-2xl border border-border bg-card p-5">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-sm font-semibold tracking-tight">
              Readiness Breakdown
            </h2>
            <span className="font-mono text-[11px] text-muted-foreground">
              Weighted across {readinessComponents.length} logged signal
              {readinessComponents.length === 1 ? "" : "s"} today
            </span>
          </div>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {readinessComponents.map((comp) => (
              <div
                key={comp.label}
                className="space-y-1.5 rounded-xl border border-border bg-background/50 p-3"
              >
                <div className="flex items-center justify-between text-xs">
                  <span className="text-muted-foreground">{comp.label}</span>
                  <span className="font-mono font-semibold text-foreground">
                    {Math.round(comp.value)}
                  </span>
                </div>
                <div className="h-1.5 w-full overflow-hidden rounded-full bg-muted">
                  <div
                    className={`h-full rounded-full ${
                      comp.value >= 75
                        ? "bg-viora-emerald"
                        : comp.value >= 50
                          ? "bg-viora-cyan"
                          : "bg-viora-amber"
                    }`}
                    style={{ width: `${Math.min(100, Math.max(0, comp.value))}%` }}
                  />
                </div>
              </div>
            ))}
          </div>
        </section>
      ) : null}

      {/* Daily Logging Forms & Recent History */}
      <section className="grid gap-6 lg:grid-cols-2">
        {/* Weight Log Card */}
        <article className="flex flex-col rounded-2xl border border-border bg-card p-5 sm:p-6">
          <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Scale className="h-4 w-4 text-viora-cyan" />
              <h2 className="text-base font-semibold">Log Weight</h2>
            </div>
            <div className="flex items-center gap-2">
              <SaveStatus
                status={weightAutoSave.status}
                lastSavedAt={weightAutoSave.lastSavedAt}
                error={weightAutoSave.error}
                pendingHint={weightAutoSave.pendingHint}
                onRetry={() => void weightAutoSave.retry()}
              />
              {activeWeightId ? (
                <button
                  type="button"
                  onClick={handleNewWeight}
                  className="inline-flex items-center gap-1 rounded-md border border-border px-2 py-0.5 text-[11px] font-medium text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
                >
                  <RotateCcw className="h-3 w-3" />
                  New
                </button>
              ) : null}
            </div>
          </div>

          <div className="space-y-3">
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="space-y-1">
                <label
                  htmlFor="weight-value"
                  className="text-xs font-medium text-muted-foreground"
                >
                  Weight ({weightUnitLabel})
                </label>
                <input
                  id="weight-value"
                  type="number"
                  step="0.1"
                  inputMode="decimal"
                  value={weightValue}
                  onChange={(e) => {
                    const next = e.target.value;
                    setWeightValue(next);
                    queueWeight(next, weightDate, weightNote);
                  }}
                  placeholder={
                    data.weight.latestKg !== null
                      ? formatWeightDisplay(data.weight.latestKg, unitSystem).split(" ")[0]
                      : unitSystem === "IMPERIAL"
                        ? "165.0"
                        : "75.0"
                  }
                  className="h-10 w-full rounded-lg border border-input bg-background px-3 font-mono text-sm outline-none focus:border-ring focus:ring-2 focus:ring-ring/30"
                />
              </div>
              <div className="space-y-1">
                <label
                  htmlFor="weight-date"
                  className="text-xs font-medium text-muted-foreground"
                >
                  Date
                </label>
                <input
                  id="weight-date"
                  type="date"
                  value={weightDate}
                  max={todayIso}
                  onChange={(e) => {
                    const next = e.target.value;
                    setWeightDate(next);
                    queueWeight(weightValue, next, weightNote, 200);
                  }}
                  className="h-10 w-full rounded-lg border border-input bg-background px-3 font-mono text-sm outline-none focus:border-ring focus:ring-2 focus:ring-ring/30"
                />
              </div>
            </div>

            <div className="space-y-1">
              <label
                htmlFor="weight-note"
                className="text-xs font-medium text-muted-foreground"
              >
                Note (optional)
              </label>
              <input
                id="weight-note"
                type="text"
                maxLength={200}
                value={weightNote}
                onChange={(e) => {
                  const next = e.target.value;
                  setWeightNote(next);
                  queueWeight(weightValue, weightDate, next);
                }}
                placeholder="e.g., Morning fasted, post-travel"
                className="h-10 w-full rounded-lg border border-input bg-background px-3 text-sm outline-none focus:border-ring focus:ring-2 focus:ring-ring/30"
              />
            </div>

            <p className="text-[11px] text-muted-foreground">
              {activeWeightId
                ? "Editing this entry updates it in place. Click New to log another weigh-in."
                : "Type a valid weight and it syncs to Neon automatically."}
            </p>

            <StatusBanner feedback={weightFeedback} />
          </div>

          <div className="mt-5 flex-1 border-t border-border pt-4">
            <h3 className="mb-2.5 text-xs font-semibold uppercase tracking-wider text-muted-foreground">
              Recent Weigh-ins
            </h3>
            {data.weight.recentEntries.length === 0 ? (
              <p className="text-xs text-muted-foreground">No weigh-ins yet.</p>
            ) : (
              <ul className="max-h-64 space-y-1.5 overflow-y-auto pr-1">
                {data.weight.recentEntries.map((entry) => (
                  <li
                    key={entry.id}
                    className={`flex items-center justify-between gap-3 rounded-lg border px-3 py-2 text-xs ${
                      entry.id === activeWeightId
                        ? "border-viora-cyan/40 bg-viora-cyan/10"
                        : "border-border/70 bg-background/40"
                    }`}
                  >
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-2">
                        <span className="font-mono font-semibold text-foreground">
                          {formatWeightDisplay(entry.weightKg, unitSystem)}
                        </span>
                        <span className="font-mono text-[11px] text-muted-foreground">
                          {formatShortDateLabel(entry.localDate)}
                        </span>
                      </div>
                      {entry.note ? (
                        <p className="truncate text-[11px] text-muted-foreground">
                          {entry.note}
                        </p>
                      ) : null}
                    </div>
                    <button
                      type="button"
                      onClick={() => handleDeleteWeight(entry.id)}
                      disabled={isWeightDeleting && deletingWeightId === entry.id}
                      aria-label={`Delete weigh-in from ${formatShortDateLabel(entry.localDate)}`}
                      className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-viora-coral/15 hover:text-viora-coral disabled:opacity-50"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </article>

        {/* Hydration Log Card */}
        <article className="flex flex-col rounded-2xl border border-border bg-card p-5 sm:p-6">
          <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Droplets className="h-4 w-4 text-viora-cyan" />
              <h2 className="text-base font-semibold">Hydration</h2>
            </div>
            <span className="font-mono text-xs text-muted-foreground">
              {waterPct}% &middot; Instant tap-sync
            </span>
          </div>

          <div className="mb-4 space-y-2 rounded-xl border border-border bg-background/40 p-3">
            <div className="flex items-baseline justify-between gap-2">
              <span className="font-mono text-lg font-bold text-viora-cyan">
                {formatWaterDisplay(data.water.todayMl, unitSystem)}
              </span>
              <span className="font-mono text-xs text-muted-foreground">
                Target {formatWaterDisplay(data.water.targetMl, unitSystem)}
              </span>
            </div>
            <div className="h-2 w-full overflow-hidden rounded-full bg-muted">
              <div
                className="h-full rounded-full bg-viora-cyan transition-all"
                style={{ width: `${waterPct}%` }}
              />
            </div>
            {data.water.adherence7d ? (
              <p className="text-[11px] text-muted-foreground">
                7-day avg:{" "}
                <strong className="font-mono text-foreground">
                  {formatWaterDisplay(data.water.adherence7d.avgDailyMl, unitSystem)}
                </strong>{" "}
                ({data.water.adherence7d.daysMetTarget}/
                {data.water.adherence7d.loggedDays} logged days hit target)
              </p>
            ) : null}
          </div>

          <div className="space-y-3">
            <div className="grid grid-cols-3 gap-2">
              {(unitSystem === "IMPERIAL"
                ? WATER_QUICK_PRESETS_OZ
                : WATER_QUICK_PRESETS_ML
              ).map((preset) => (
                <Button
                  key={`water-${preset}`}
                  type="button"
                  variant="outline"
                  disabled={isWaterPending}
                  onClick={() =>
                    submitWaterMl(
                      unitSystem === "IMPERIAL" ? Math.round(ozToMl(preset)) : preset,
                    )
                  }
                  className="font-mono text-xs"
                >
                  +{preset} {waterUnitLabel}
                </Button>
              ))}
            </div>

            <form onSubmit={handleWaterCustomSubmit} className="space-y-3">
              <div className="grid gap-3 sm:grid-cols-2">
                <div className="space-y-1">
                  <label
                    htmlFor="water-custom"
                    className="text-xs font-medium text-muted-foreground"
                  >
                    Custom ({waterUnitLabel}) &middot; Enter to add
                  </label>
                  <input
                    id="water-custom"
                    type="number"
                    step={unitSystem === "IMPERIAL" ? "0.5" : "50"}
                    inputMode="decimal"
                    value={waterCustom}
                    onChange={(e) => handleWaterCustomChange(e.target.value)}
                    placeholder={unitSystem === "IMPERIAL" ? "12" : "350"}
                    className="h-10 w-full rounded-lg border border-input bg-background px-3 font-mono text-sm outline-none focus:border-ring focus:ring-2 focus:ring-ring/30"
                  />
                </div>
                <div className="space-y-1">
                  <label
                    htmlFor="water-date"
                    className="text-xs font-medium text-muted-foreground"
                  >
                    Date
                  </label>
                  <input
                    id="water-date"
                    type="date"
                    value={waterDate}
                    max={todayIso}
                    onChange={(e) => setWaterDate(e.target.value)}
                    className="h-10 w-full rounded-lg border border-input bg-background px-3 font-mono text-sm outline-none focus:border-ring focus:ring-2 focus:ring-ring/30"
                  />
                </div>
              </div>

              <StatusBanner
                feedback={waterFeedback}
                onUndo={handleDeleteWater}
                undoDisabled={isWaterPending}
              />

              <div className="flex items-center gap-2">
                <Button type="submit" disabled={isWaterPending} size="sm">
                  <Plus className="mr-1.5 h-3.5 w-3.5" />
                  {isWaterPending && !deletingWaterId ? "Adding..." : "Add custom"}
                </Button>
                <span className="text-[11px] text-muted-foreground">
                  Additive logs wait for Enter/Add to prevent double-logging.
                </span>
              </div>
            </form>
          </div>

          <div className="mt-5 flex-1 border-t border-border pt-4">
            <h3 className="mb-2.5 text-xs font-semibold uppercase tracking-wider text-muted-foreground">
              Recent Entries
            </h3>
            {data.water.recentEntries.length === 0 ? (
              <p className="text-xs text-muted-foreground">No water logs yet.</p>
            ) : (
              <ul className="max-h-56 space-y-1.5 overflow-y-auto pr-1">
                {data.water.recentEntries.map((entry) => (
                  <li
                    key={entry.id}
                    className="flex items-center justify-between gap-3 rounded-lg border border-border/70 bg-background/40 px-3 py-2 text-xs"
                  >
                    <div className="flex items-center gap-2">
                      <span className="font-mono font-semibold text-foreground">
                        {formatWaterDisplay(entry.amountMl, unitSystem)}
                      </span>
                      <span className="font-mono text-[11px] text-muted-foreground">
                        {formatShortDateLabel(entry.localDate)}
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={() => handleDeleteWater(entry.id)}
                      disabled={isWaterPending}
                      aria-label={`Delete water entry from ${formatShortDateLabel(entry.localDate)}`}
                      className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-viora-coral/15 hover:text-viora-coral disabled:opacity-50"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </article>

        {/* Sleep Log Card */}
        <article className="flex flex-col rounded-2xl border border-border bg-card p-5 sm:p-6">
          <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Moon className="h-4 w-4 text-viora-emerald" />
              <h2 className="text-base font-semibold">Sleep &amp; Naps</h2>
            </div>
            <div className="flex items-center gap-2">
              <SaveStatus
                status={sleepAutoSave.status}
                lastSavedAt={sleepAutoSave.lastSavedAt}
                error={sleepAutoSave.error}
                pendingHint={sleepAutoSave.pendingHint}
                onRetry={() => void sleepAutoSave.retry()}
              />
              {activeSleepId ? (
                <button
                  type="button"
                  onClick={handleNewSleep}
                  className="inline-flex items-center gap-1 rounded-md border border-border px-2 py-0.5 text-[11px] font-medium text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
                >
                  <RotateCcw className="h-3 w-3" />
                  Add nap
                </button>
              ) : null}
            </div>
          </div>

          {data.sleep.debt7d ? (
            <div className="mb-4 grid grid-cols-3 gap-2 rounded-xl border border-border bg-background/40 p-3 text-center text-xs">
              <div>
                <p className="text-[11px] text-muted-foreground">7d avg</p>
                <p className="font-mono font-semibold text-foreground">
                  {data.sleep.debt7d.avgSleepHours}h
                </p>
              </div>
              <div>
                <p className="text-[11px] text-muted-foreground">Debt</p>
                <p className="font-mono font-semibold text-viora-amber">
                  {data.sleep.debt7d.sleepDebtHours}h
                </p>
              </div>
              <div>
                <p className="text-[11px] text-muted-foreground">Net balance</p>
                <p
                  className={`font-mono font-semibold ${
                    data.sleep.debt7d.netSleepBalanceHours >= 0
                      ? "text-viora-emerald"
                      : "text-viora-coral"
                  }`}
                >
                  {data.sleep.debt7d.netSleepBalanceHours > 0 ? "+" : ""}
                  {data.sleep.debt7d.netSleepBalanceHours}h
                </p>
              </div>
            </div>
          ) : null}

          <div className="space-y-3">
            <div className="flex flex-wrap gap-1.5">
              {SLEEP_PRESETS.map((preset) => (
                <button
                  key={preset.label}
                  type="button"
                  onClick={() => {
                    setSleepHours(preset.hours);
                    setSleepMinutes(preset.minutes);
                    queueSleep(sleepDate, preset.hours, preset.minutes, sleepQuality, 150);
                  }}
                  className="rounded-md border border-border bg-background/60 px-2.5 py-1 font-mono text-[11px] text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
                >
                  {preset.label}
                </button>
              ))}
            </div>

            <div className="grid gap-3 sm:grid-cols-3">
              <div className="space-y-1">
                <label
                  htmlFor="sleep-date"
                  className="text-xs font-medium text-muted-foreground"
                >
                  Date
                </label>
                <input
                  id="sleep-date"
                  type="date"
                  value={sleepDate}
                  max={todayIso}
                  onChange={(e) => {
                    const next = e.target.value;
                    setSleepDate(next);
                    queueSleep(next, sleepHours, sleepMinutes, sleepQuality, 200);
                  }}
                  className="h-10 w-full rounded-lg border border-input bg-background px-3 font-mono text-sm outline-none focus:border-ring focus:ring-2 focus:ring-ring/30"
                />
              </div>
              <div className="space-y-1">
                <label
                  htmlFor="sleep-hours"
                  className="text-xs font-medium text-muted-foreground"
                >
                  Hours
                </label>
                <input
                  id="sleep-hours"
                  type="number"
                  min="0"
                  max="24"
                  value={sleepHours}
                  onChange={(e) => {
                    const next = e.target.value;
                    setSleepHours(next);
                    queueSleep(sleepDate, next, sleepMinutes, sleepQuality);
                  }}
                  className="h-10 w-full rounded-lg border border-input bg-background px-3 font-mono text-sm outline-none focus:border-ring focus:ring-2 focus:ring-ring/30"
                />
              </div>
              <div className="space-y-1">
                <label
                  htmlFor="sleep-minutes"
                  className="text-xs font-medium text-muted-foreground"
                >
                  Minutes
                </label>
                <input
                  id="sleep-minutes"
                  type="number"
                  min="0"
                  max="59"
                  value={sleepMinutes}
                  onChange={(e) => {
                    const next = e.target.value;
                    setSleepMinutes(next);
                    queueSleep(sleepDate, sleepHours, next, sleepQuality);
                  }}
                  className="h-10 w-full rounded-lg border border-input bg-background px-3 font-mono text-sm outline-none focus:border-ring focus:ring-2 focus:ring-ring/30"
                />
              </div>
            </div>

            <div className="space-y-1.5">
              <div className="flex items-center justify-between text-xs">
                <span className="font-medium text-muted-foreground">
                  Sleep quality (optional)
                </span>
                <span className="font-mono text-[11px] text-muted-foreground">
                  {sleepQuality ? `${sleepQuality}/5` : "Not rated"}
                </span>
              </div>
              <div className="grid grid-cols-5 gap-1.5">
                {[1, 2, 3, 4, 5].map((q) => (
                  <button
                    key={`sleep-q-${q}`}
                    type="button"
                    aria-pressed={sleepQuality === q}
                    onClick={() => {
                      const nextQ = sleepQuality === q ? null : q;
                      setSleepQuality(nextQ);
                      queueSleep(sleepDate, sleepHours, sleepMinutes, nextQ, 180);
                    }}
                    className={`h-8 rounded-lg border font-mono text-xs font-semibold transition-colors ${
                      sleepQuality === q
                        ? "border-viora-emerald/50 bg-viora-emerald/20 text-viora-emerald"
                        : "border-border bg-background/60 text-muted-foreground hover:bg-muted hover:text-foreground"
                    }`}
                  >
                    {q}
                  </button>
                ))}
              </div>
            </div>

            <p className="text-[11px] text-muted-foreground">
              {activeSleepId
                ? "Adjustments update this entry live. Click Add nap to log split sleep separately."
                : "Tap a preset or adjust duration/quality to auto-save."}
            </p>

            <StatusBanner feedback={sleepFeedback} />
          </div>

          <div className="mt-5 flex-1 border-t border-border pt-4">
            <h3 className="mb-2.5 text-xs font-semibold uppercase tracking-wider text-muted-foreground">
              Recent Sleep Logs
            </h3>
            {data.sleep.recentEntries.length === 0 ? (
              <p className="text-xs text-muted-foreground">No sleep logs yet.</p>
            ) : (
              <ul className="max-h-56 space-y-1.5 overflow-y-auto pr-1">
                {data.sleep.recentEntries.map((entry) => (
                  <li
                    key={entry.id}
                    className={`flex items-center justify-between gap-3 rounded-lg border px-3 py-2 text-xs ${
                      entry.id === activeSleepId
                        ? "border-viora-emerald/40 bg-viora-emerald/10"
                        : "border-border/70 bg-background/40"
                    }`}
                  >
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-mono font-semibold text-foreground">
                        {formatMinutesAsHoursMinutes(entry.durationMinutes)}
                      </span>
                      <span className="font-mono text-[11px] text-muted-foreground">
                        {formatShortDateLabel(entry.date)}
                      </span>
                      {entry.quality !== null ? (
                        <span className="rounded bg-viora-emerald/15 px-1.5 py-0.5 font-mono text-[10px] text-viora-emerald">
                          Q {entry.quality}/5
                        </span>
                      ) : null}
                    </div>
                    <button
                      type="button"
                      onClick={() => handleDeleteSleep(entry.id)}
                      disabled={isSleepDeleting && deletingSleepId === entry.id}
                      aria-label={`Delete sleep entry from ${formatShortDateLabel(entry.date)}`}
                      className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-viora-coral/15 hover:text-viora-coral disabled:opacity-50"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </article>

        {/* Daily Check-In Card */}
        <article className="flex flex-col rounded-2xl border border-border bg-card p-5 sm:p-6">
          <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <HeartPulse className="h-4 w-4 text-viora-emerald" />
              <h2 className="text-base font-semibold">Daily Check-In</h2>
            </div>
            <SaveStatus
              status={checkInAutoSave.status}
              lastSavedAt={checkInAutoSave.lastSavedAt}
              error={checkInAutoSave.error}
              pendingHint={checkInAutoSave.pendingHint}
              onRetry={() => void checkInAutoSave.retry()}
              idleLabel={existingCheckInForDate ? "Synced" : "Tap to auto-save"}
            />
          </div>

          <div className="space-y-4">
            <div className="space-y-1">
              <label
                htmlFor="checkin-date"
                className="text-xs font-medium text-muted-foreground"
              >
                Date
              </label>
              <input
                id="checkin-date"
                type="date"
                value={checkInDate}
                max={todayIso}
                onChange={(e) => handleCheckInDateChange(e.target.value)}
                className="h-10 w-full rounded-lg border border-input bg-background px-3 font-mono text-sm outline-none focus:border-ring focus:ring-2 focus:ring-ring/30"
              />
            </div>

            <RatingScale
              idPrefix="energy"
              label="Energy"
              lowLabel="Drained"
              highLabel="Energized"
              value={energy}
              onChange={(next) => {
                setEnergy(next);
                queueCheckIn(next, soreness, stress, checkInNote, 200);
              }}
              accentClass="border-viora-emerald/50 bg-viora-emerald/20 text-viora-emerald"
            />

            <RatingScale
              idPrefix="soreness"
              label="Soreness"
              lowLabel="Fresh"
              highLabel="Very sore"
              value={soreness}
              onChange={(next) => {
                setSoreness(next);
                queueCheckIn(energy, next, stress, checkInNote, 200);
              }}
              accentClass="border-viora-amber/50 bg-viora-amber/20 text-viora-amber"
            />

            <RatingScale
              idPrefix="stress"
              label="Stress"
              lowLabel="Calm"
              highLabel="High stress"
              value={stress}
              onChange={(next) => {
                setStress(next);
                queueCheckIn(energy, soreness, next, checkInNote, 200);
              }}
              accentClass="border-viora-coral/50 bg-viora-coral/20 text-viora-coral"
            />

            <div className="space-y-1">
              <label
                htmlFor="checkin-note"
                className="text-xs font-medium text-muted-foreground"
              >
                Note (optional)
              </label>
              <input
                id="checkin-note"
                type="text"
                maxLength={300}
                value={checkInNote}
                onChange={(e) => {
                  const next = e.target.value;
                  setCheckInNote(next);
                  queueCheckIn(energy, soreness, stress, next, 650);
                }}
                placeholder="e.g., Heavy legs after squats, travel day"
                className="h-10 w-full rounded-lg border border-input bg-background px-3 text-sm outline-none focus:border-ring focus:ring-2 focus:ring-ring/30"
              />
            </div>

            <StatusBanner feedback={checkInFeedback} />

            {existingCheckInForDate ? (
              <div className="flex items-center justify-between pt-1">
                <span className="text-[11px] text-muted-foreground">
                  Every tap updates {formatShortDateLabel(checkInDate)} automatically.
                </span>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  disabled={isCheckInDeleting && deletingCheckInId === existingCheckInForDate.id}
                  onClick={() => handleDeleteCheckIn(existingCheckInForDate.id)}
                >
                  <Trash2 className="mr-1.5 h-3.5 w-3.5" />
                  Remove
                </Button>
              </div>
            ) : null}
          </div>

          <div className="mt-5 flex-1 border-t border-border pt-4">
            <h3 className="mb-2.5 text-xs font-semibold uppercase tracking-wider text-muted-foreground">
              Recent Check-Ins
            </h3>
            {data.checkIn.recentEntries.length === 0 ? (
              <p className="text-xs text-muted-foreground">No check-ins yet.</p>
            ) : (
              <ul className="max-h-48 space-y-1.5 overflow-y-auto pr-1">
                {data.checkIn.recentEntries.map((entry) => (
                  <li
                    key={entry.id}
                    className={`flex items-center justify-between gap-3 rounded-lg border px-3 py-2 text-xs ${
                      entry.date === checkInDate
                        ? "border-viora-emerald/40 bg-viora-emerald/10"
                        : "border-border/70 bg-background/40"
                    }`}
                  >
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2 font-mono text-[11px]">
                        <span className="font-semibold text-foreground">
                          {formatShortDateLabel(entry.date)}
                        </span>
                        <span className="text-viora-emerald">E:{entry.energy}</span>
                        <span className="text-viora-amber">So:{entry.soreness}</span>
                        <span className="text-viora-coral">St:{entry.stress}</span>
                      </div>
                      {entry.note ? (
                        <p className="truncate text-[11px] text-muted-foreground">
                          {entry.note}
                        </p>
                      ) : null}
                    </div>
                    <button
                      type="button"
                      onClick={() => handleDeleteCheckIn(entry.id)}
                      disabled={isCheckInDeleting && deletingCheckInId === entry.id}
                      aria-label={`Delete check-in from ${formatShortDateLabel(entry.date)}`}
                      className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-viora-coral/15 hover:text-viora-coral disabled:opacity-50"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </article>
      </section>
    </div>
  );
}
