"use client";

import { useCallback, useEffect, useMemo, useRef, useState, useTransition } from "react";
import Link from "next/link";
import {
  Activity,
  AlertCircle,
  AlertTriangle,
  ArrowRight,
  BarChart3,
  Calendar,
  CalendarDays,
  Camera,
  CheckCircle2,
  Circle,
  Droplets,
  Dumbbell,
  MessageSquareText,
  UtensilsCrossed,
  Flame,
  HeartPulse,
  Moon,
  RotateCcw,
  Ruler,
  Scale,
  ShoppingCart,
  Sparkles,
  Target,
  Undo2,
} from "lucide-react";
import { kgToLb, lbToKg, ozToMl, roundTo } from "@viora/engine";
import {
  deleteSleepLogAction,
  deleteWaterLogAction,
  deleteWeightLogAction,
  logSleepAction,
  logWaterAction,
  logWeightAction,
  updateWeightLogAction,
  upsertDailyCheckInAction,
} from "@/app/actions/logging";
import { SaveStatus } from "@/components/save-status";
import { useSync } from "@/components/sync-provider";
import { Button } from "@/components/ui/button";
import { WeightTrendChart } from "@/components/weight-trend-chart";
import {
  formatRelativeDayLabel,
  type ActivityKind,
  type DashboardPageData,
} from "@/lib/dashboard";
import {
  WATER_QUICK_PRESETS_ML,
  WATER_QUICK_PRESETS_OZ,
  formatLengthDeltaDisplay,
  formatLengthDisplay,
  formatMinutesAsHoursMinutes,
  formatShortDateLabel,
  formatWaterDisplay,
  formatWeightDeltaDisplay,
  formatWeightDisplay,
  type MeasurementFieldKey,
} from "@/lib/logging";
import {
  readStoredDraft,
  useAutoSave,
} from "@/lib/use-auto-save";

interface WeightPayload {
  weightKg: number;
  loggedDate: string;
  note: string | null;
}

interface CheckInPayload {
  date: string;
  energy: number;
  soreness: number;
  stress: number;
  note: string | null;
}

type QuickFeedback = { kind: "ok" | "error"; text: string; undoId?: string } | null;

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

const GOAL_LABELS = {
  CUT: "Fat loss",
  MAINTAIN: "Maintain",
  BULK: "Muscle gain",
} as const;

const QUICK_SLEEP_PRESETS = [
  { label: "7h", minutes: 420 },
  { label: "7.5h", minutes: 450 },
  { label: "8h", minutes: 480 },
  { label: "30m nap", minutes: 30 },
] as const;

const SYMMETRY_PAIRS: Array<{
  label: string;
  leftKey: MeasurementFieldKey;
  rightKey: MeasurementFieldKey;
}> = [
  { label: "Arms", leftKey: "leftArmCm", rightKey: "rightArmCm" },
  { label: "Forearms", leftKey: "leftForearmCm", rightKey: "rightForearmCm" },
  { label: "Thighs", leftKey: "leftThighCm", rightKey: "rightThighCm" },
  { label: "Calves", leftKey: "leftCalfCm", rightKey: "rightCalfCm" },
];

const CORE_KEYS: MeasurementFieldKey[] = ["waistCm", "neckCm", "hipCm", "chestCm"];

function parseFiniteNumber(raw: string): number | null {
  const cleaned = raw.trim().replaceAll(",", "");
  if (!cleaned) return null;
  const num = Number(cleaned);
  return Number.isFinite(num) ? num : null;
}

function ActivityIcon({ kind }: { kind: ActivityKind }) {
  switch (kind) {
    case "weight":
      return <Scale className="h-3.5 w-3.5 text-viora-cyan" />;
    case "water":
      return <Droplets className="h-3.5 w-3.5 text-viora-cyan" />;
    case "sleep":
      return <Moon className="h-3.5 w-3.5 text-viora-emerald" />;
    case "checkin":
      return <HeartPulse className="h-3.5 w-3.5 text-viora-amber" />;
    case "measurement":
      return <Ruler className="h-3.5 w-3.5 text-viora-emerald" />;
    case "nutrition":
      return <UtensilsCrossed className="h-3.5 w-3.5 text-viora-emerald" />;
    case "workout":
      return <Dumbbell className="h-3.5 w-3.5 text-viora-cyan" />;
  }
}

function CompactRatingRow({
  label,
  value,
  onChange,
  activeClass,
  idPrefix,
}: {
  label: string;
  value: number;
  onChange: (next: number) => void;
  activeClass: string;
  idPrefix: string;
}) {
  return (
    <div className="flex items-center justify-between gap-2">
      <span className="w-16 text-xs text-muted-foreground">{label}</span>
      <div className="grid flex-1 grid-cols-5 gap-1" role="group" aria-label={label}>
        {[1, 2, 3, 4, 5].map((rating) => (
          <button
            key={`${idPrefix}-${rating}`}
            type="button"
            aria-pressed={value === rating}
            onClick={() => onChange(rating)}
            className={`h-7 rounded-md border font-mono text-xs font-semibold transition-colors ${
              value === rating
                ? activeClass
                : "border-border bg-background/60 text-muted-foreground hover:bg-muted hover:text-foreground"
            }`}
          >
            {rating}
          </button>
        ))}
      </div>
    </div>
  );
}

export function DashboardWorkspace({ data }: { data: DashboardPageData }) {
  const { logs, measurements, streak, goalProgress, todayChecklist } = data;
  const { profile, todayIso } = logs;
  const { notifySync } = useSync();

  const unitSystem = profile.unitSystem;
  const weightUnitLabel = unitSystem === "IMPERIAL" ? "lb" : "kg";
  const waterUnitLabel = unitSystem === "IMPERIAL" ? "fl oz" : "ml";
  const firstName = profile.name.trim().split(/\s+/)[0] || "there";

  // Dedicated dashboard draft key prevents collisions when /logs is open in another tab
  const weightDraftKey = `viora:draft:${profile.userId}:dashboard-weight`;
  const checkInDraftKey = `viora:draft:${profile.userId}:dashboard-checkin`;

  // Quick Weight auto-save (in-place update + epoch guard)
  const [weightValue, setWeightValue] = useState("");
  const [activeWeightId, setActiveWeightId] = useState<string | null>(null);
  const activeWeightIdRef = useRef<string | null>(null);
  const weightEpochRef = useRef(0);
  const [weightFeedback, setWeightFeedback] = useState<QuickFeedback>(null);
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
    debounceMs: 700,
    syncScope: "weight",
    draftKey: weightDraftKey,
  });

  // Quick Water (1-tap + Undo)
  const [waterFeedback, setWaterFeedback] = useState<QuickFeedback>(null);
  const [isWaterPending, startWaterTransition] = useTransition();

  // Quick Sleep (1-tap + Undo)
  const [sleepFeedback, setSleepFeedback] = useState<QuickFeedback>(null);
  const [isSleepPending, startSleepTransition] = useTransition();

  // Quick Daily Check-In (upsert today + idle cross-tab sync)
  const [energy, setEnergy] = useState(logs.checkIn.today?.energy ?? 3);
  const [soreness, setSoreness] = useState(logs.checkIn.today?.soreness ?? 2);
  const [stress, setStress] = useState(logs.checkIn.today?.stress ?? 2);

  const saveCheckInFn = useCallback(async (payload: CheckInPayload) => {
    const res = await upsertDailyCheckInAction(payload);
    if (!res.ok) return res;
    return { ok: true as const, data: res.id };
  }, []);

  const checkInAutoSave = useAutoSave<CheckInPayload, string>({
    saveFn: saveCheckInFn,
    debounceMs: 220,
    syncScope: "checkin",
    draftKey: checkInDraftKey,
  });

  const serverCheckInSig = logs.checkIn.today
    ? `${logs.checkIn.today.id}:${logs.checkIn.today.energy}:${logs.checkIn.today.soreness}:${logs.checkIn.today.stress}`
    : `${todayIso}:none`;
  const [prevServerCheckInSig, setPrevServerCheckInSig] = useState(serverCheckInSig);
  if (serverCheckInSig !== prevServerCheckInSig) {
    setPrevServerCheckInSig(serverCheckInSig);
    if (
      !checkInAutoSave.hasUnsaved &&
      !checkInAutoSave.pendingHint &&
      checkInAutoSave.status !== "saving" &&
      checkInAutoSave.status !== "pending" &&
      logs.checkIn.today
    ) {
      setEnergy(logs.checkIn.today.energy);
      setSoreness(logs.checkIn.today.soreness);
      setStress(logs.checkIn.today.stress);
    }
  }

  // Strict Mode-safe offline draft restore
  const hydratedRef = useRef(false);
  useEffect(() => {
    if (hydratedRef.current) return;
    const t = setTimeout(() => {
      hydratedRef.current = true;
      const wDraft = readStoredDraft<WeightPayload>(weightDraftKey);
      if (
        wDraft &&
        Number.isFinite(wDraft.weightKg) &&
        wDraft.weightKg >= 25 &&
        wDraft.weightKg <= 350
      ) {
        const display =
          unitSystem === "IMPERIAL"
            ? String(roundTo(kgToLb(wDraft.weightKg), 1))
            : String(roundTo(wDraft.weightKg, 1));
        setWeightValue(display);
        weightAutoSave.schedule(wDraft, 400);
      }

      const cDraft = readStoredDraft<CheckInPayload>(checkInDraftKey);
      if (cDraft && cDraft.date === todayIso) {
        setEnergy(cDraft.energy);
        setSoreness(cDraft.soreness);
        setStress(cDraft.stress);
        checkInAutoSave.schedule(cDraft, 400);
      }
    }, 0);
    return () => clearTimeout(t);
  }, [checkInAutoSave, checkInDraftKey, todayIso, unitSystem, weightAutoSave, weightDraftKey]);

  function handleQuickWeightChange(raw: string) {
    setWeightValue(raw);
    setWeightFeedback(null);
    if (!raw.trim()) {
      if (activeWeightIdRef.current === null) {
        weightAutoSave.cancel();
      } else {
        weightAutoSave.setHint("Keep value or reset");
      }
      return;
    }
    const num = parseFiniteNumber(raw);
    if (num === null) {
      weightAutoSave.setHint(`Waiting for valid ${weightUnitLabel}`);
      return;
    }
    const weightKg =
      unitSystem === "IMPERIAL" ? roundTo(lbToKg(num), 3) : roundTo(num, 3);
    if (weightKg < 25 || weightKg > 350) {
      const range = unitSystem === "IMPERIAL" ? "55-772 lb" : "25-350 kg";
      weightAutoSave.setHint(`Range: ${range}`);
      return;
    }
    weightAutoSave.schedule({
      weightKg,
      loggedDate: todayIso,
      note: null,
    });
  }

  function handleResetQuickWeight() {
    weightEpochRef.current += 1;
    weightAutoSave.cancel();
    activeWeightIdRef.current = null;
    setActiveWeightId(null);
    setWeightValue("");
    setWeightFeedback(null);
  }

  function handleUndoQuickWeight(id: string) {
    weightEpochRef.current += 1;
    weightAutoSave.cancel();
    activeWeightIdRef.current = null;
    setActiveWeightId(null);
    setWeightValue("");
    setWeightFeedback(null);
    startWeightDelete(async () => {
      const res = await deleteWeightLogAction({ id });
      if (!res.ok) {
        setWeightFeedback({ kind: "error", text: res.error });
        return;
      }
      notifySync("weight");
      setWeightFeedback({ kind: "ok", text: "Weigh-in undone." });
    });
  }

  function handleQuickWater(amountMl: number) {
    setWaterFeedback(null);
    startWaterTransition(async () => {
      const res = await logWaterAction({ amountMl, loggedDate: todayIso });
      if (!res.ok) {
        setWaterFeedback({ kind: "error", text: res.error });
        return;
      }
      notifySync("water");
      setWaterFeedback({
        kind: "ok",
        text: `Added ${formatWaterDisplay(amountMl, unitSystem)}.`,
        undoId: res.id,
      });
    });
  }

  function handleUndoWater(id: string) {
    setWaterFeedback(null);
    startWaterTransition(async () => {
      const res = await deleteWaterLogAction({ id });
      if (!res.ok) {
        setWaterFeedback({ kind: "error", text: res.error });
        return;
      }
      notifySync("water");
      setWaterFeedback({ kind: "ok", text: "Water log undone." });
    });
  }

  function handleQuickSleep(durationMinutes: number) {
    setSleepFeedback(null);
    startSleepTransition(async () => {
      const res = await logSleepAction({
        date: todayIso,
        durationMinutes,
        quality: null,
      });
      if (!res.ok) {
        setSleepFeedback({ kind: "error", text: res.error });
        return;
      }
      notifySync("sleep");
      setSleepFeedback({
        kind: "ok",
        text: `Logged ${formatMinutesAsHoursMinutes(durationMinutes)}.`,
        undoId: res.id,
      });
    });
  }

  function handleUndoSleep(id: string) {
    setSleepFeedback(null);
    startSleepTransition(async () => {
      const res = await deleteSleepLogAction({ id });
      if (!res.ok) {
        setSleepFeedback({ kind: "error", text: res.error });
        return;
      }
      notifySync("sleep");
      setSleepFeedback({ kind: "ok", text: "Sleep log undone." });
    });
  }

  function queueQuickCheckIn(nextEnergy: number, nextSoreness: number, nextStress: number) {
    checkInAutoSave.schedule({
      date: todayIso,
      energy: nextEnergy,
      soreness: nextSoreness,
      stress: nextStress,
      note: logs.checkIn.today?.note ?? null,
    });
  }

  const readiness = logs.readiness;
  const readinessStyle = readiness ? READINESS_STYLES[readiness.tier] : null;
  const waterPct = Math.min(
    100,
    Math.round((logs.water.todayMl / Math.max(1, logs.water.targetMl)) * 100),
  );
  const sleepTargetMinutes = Math.round(profile.targetSleepHours * 60);
  const sleepPct = Math.min(
    100,
    Math.round((logs.sleep.todayMinutes / Math.max(1, sleepTargetMinutes)) * 100),
  );

  const macroData = logs.adaptiveTdee?.macros ?? null;
  const macroTotalKcal = macroData
    ? Math.max(1, macroData.proteinG * 4 + macroData.carbsG * 4 + macroData.fatG * 9)
    : 1;
  const proteinPct = macroData
    ? Math.round(((macroData.proteinG * 4) / macroTotalKcal) * 100)
    : 0;
  const carbsPct = macroData
    ? Math.round(((macroData.carbsG * 4) / macroTotalKcal) * 100)
    : 0;
  const fatPct = macroData ? Math.max(0, 100 - proteinPct - carbsPct) : 0;

  const coreSites = useMemo(
    () => measurements.latestByField.filter((item) => CORE_KEYS.includes(item.key)),
    [measurements.latestByField],
  );

  const asymmetryAlerts = useMemo(() => {
    const map = new Map(measurements.latestByField.map((item) => [item.key, item]));
    const items: Array<{ label: string; diffCm: number }> = [];
    for (const pair of SYMMETRY_PAIRS) {
      const left = map.get(pair.leftKey)?.latestCm ?? null;
      const right = map.get(pair.rightKey)?.latestCm ?? null;
      if (left !== null && right !== null) {
        const diffCm = roundTo(left - right, 1);
        if (Math.abs(diffCm) >= 0.5) {
          items.push({ label: pair.label, diffCm });
        }
      }
    }
    return items;
  }, [measurements.latestByField]);

  const checklistItems = [
    {
      key: "weight",
      label: "Weigh-in",
      done: todayChecklist.weightLogged,
      sub:
        logs.weight.latestKg !== null
          ? formatWeightDisplay(logs.weight.latestKg, unitSystem)
          : "Not logged",
      href: "/logs",
    },
    {
      key: "water",
      label: "Hydration",
      done: todayChecklist.waterLogged,
      sub: `${waterPct}% of goal`,
      href: "/logs",
    },
    {
      key: "sleep",
      label: "Sleep",
      done: todayChecklist.sleepLogged,
      sub:
        logs.sleep.todayMinutes > 0
          ? formatMinutesAsHoursMinutes(logs.sleep.todayMinutes)
          : "Not logged",
      href: "/logs",
    },
    {
      key: "checkin",
      label: "Check-in",
      done: todayChecklist.checkInLogged,
      sub: logs.checkIn.today
        ? `E:${logs.checkIn.today.energy} \u00B7 So:${logs.checkIn.today.soreness} \u00B7 St:${logs.checkIn.today.stress}`
        : "Not logged",
      href: "/logs",
    },
  ];

  const leanPct =
    measurements.navyBodyFatPct !== null
      ? Math.max(0, Math.min(100, 100 - measurements.navyBodyFatPct))
      : null;

  return (
    <div className="space-y-6">
      {/* Greeting, Logging Streak & Today's Checklist */}
      <section className="grid gap-4 lg:grid-cols-[minmax(0,1.15fr)_minmax(0,1fr)]">
        <article className="flex flex-col justify-between gap-4 rounded-2xl border border-border bg-card p-5 sm:p-6">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="space-y-1">
              <p className="font-mono text-[11px] uppercase tracking-wider text-muted-foreground">
                {data.dateLabel}
              </p>
              <h2 className="text-xl font-semibold tracking-tight sm:text-2xl">
                {data.greeting}, {firstName}
              </h2>
              <p className="text-xs text-muted-foreground">
                {streak.isAtRisk
                  ? `Log any metric today to protect your ${streak.currentStreakDays}-day streak.`
                  : streak.currentStreakDays > 0
                    ? `Active ${streak.currentStreakDays}-day streak (${streak.activeDaysLast7}/7 days this week).`
                    : "Log your first metric below to kick off your streak."}
              </p>
            </div>

            <div className="rounded-xl border border-viora-amber/30 bg-viora-amber/10 px-3.5 py-2 text-right">
              <div className="flex items-center justify-end gap-1.5 text-viora-amber">
                <Flame className="h-4 w-4" />
                <span className="font-mono text-2xl font-bold leading-none">
                  {streak.currentStreakDays}
                </span>
              </div>
              <p className="mt-1 font-mono text-[10px] uppercase tracking-wider text-muted-foreground">
                Best {streak.longestStreakDays}d
              </p>
            </div>
          </div>

          <div className="grid grid-cols-7 gap-1.5" aria-label="7-day logging activity">
            {streak.last7Days.map((day) => (
              <div
                key={day.date}
                title={`${formatShortDateLabel(day.date)}: ${day.hasLog ? "Logged" : "No log"}`}
                className={`flex flex-col items-center gap-1 rounded-lg border px-1.5 py-2 text-center ${
                  day.hasLog
                    ? "border-viora-emerald/40 bg-viora-emerald/15 text-viora-emerald"
                    : day.isToday
                      ? "border-dashed border-viora-cyan/50 bg-viora-cyan/5 text-muted-foreground"
                      : "border-border bg-background/40 text-muted-foreground/70"
                }`}
              >
                <span className="font-mono text-[10px] uppercase">{day.dayLabel}</span>
                <span
                  className={`h-2 w-2 rounded-full ${
                    day.hasLog ? "bg-viora-emerald" : "bg-muted-foreground/30"
                  }`}
                />
              </div>
            ))}
          </div>
        </article>

        <article className="flex flex-col justify-between gap-4 rounded-2xl border border-border bg-card p-5 sm:p-6">
          <div className="flex items-center justify-between gap-2">
            <div>
              <h2 className="text-sm font-semibold tracking-tight">
                Today&apos;s Checklist
              </h2>
              <p className="text-xs text-muted-foreground">
                {todayChecklist.completedCount} of {todayChecklist.totalCount} daily
                signals synced
              </p>
            </div>
            <span className="rounded-full border border-border bg-muted/50 px-2.5 py-0.5 font-mono text-xs font-semibold text-foreground">
              {Math.round((todayChecklist.completedCount / todayChecklist.totalCount) * 100)}%
            </span>
          </div>

          <div className="grid grid-cols-2 gap-2.5">
            {checklistItems.map((item) => (
              <Link
                key={item.key}
                href={item.href}
                className={`flex items-center gap-2.5 rounded-xl border px-3 py-2.5 transition-colors hover:bg-muted/60 ${
                  item.done
                    ? "border-viora-emerald/35 bg-viora-emerald/10"
                    : "border-border bg-background/40"
                }`}
              >
                {item.done ? (
                  <CheckCircle2 className="h-4 w-4 shrink-0 text-viora-emerald" />
                ) : (
                  <Circle className="h-4 w-4 shrink-0 text-muted-foreground" />
                )}
                <div className="min-w-0">
                  <p className="text-xs font-medium text-foreground">{item.label}</p>
                  <p className="truncate font-mono text-[10px] text-muted-foreground">
                    {item.sub}
                  </p>
                </div>
              </Link>
            ))}
          </div>
        </article>
      </section>

      {/* 4-Card Engine Intelligence Strip */}
      <section className="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
        {/* Readiness */}
        <article className="flex flex-col justify-between gap-3 rounded-2xl border border-border bg-card p-5">
          <div className="space-y-3">
            <div className="flex items-center justify-between gap-2">
              <span className="inline-flex items-center gap-1.5 text-xs font-medium text-muted-foreground">
                <HeartPulse className="h-4 w-4 text-viora-emerald" />
                Readiness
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
                    -{readiness.sleepDebtPenalty} pt sleep-debt penalty
                  </p>
                ) : null}
              </div>
            ) : (
              <p className="text-xs leading-relaxed text-muted-foreground">
                Log sleep, water, or a quick check-in below to score today&apos;s
                readiness.
              </p>
            )}
          </div>
          <Link
            href="/logs"
            className="inline-flex items-center gap-1 text-xs font-medium text-viora-emerald hover:underline"
          >
            Open recovery logs <ArrowRight className="h-3 w-3" />
          </Link>
        </article>

        {/* Adaptive TDEE & Macros */}
        <article className="flex flex-col justify-between gap-3 rounded-2xl border border-border bg-card p-5">
          <div className="space-y-3">
            <div className="flex items-center justify-between gap-2">
              <span className="inline-flex items-center gap-1.5 text-xs font-medium text-muted-foreground">
                <Flame className="h-4 w-4 text-viora-amber" />
                Daily Target
              </span>
              {logs.adaptiveTdee ? (
                <span className="rounded-full border border-border bg-muted/50 px-2 py-0.5 font-mono text-[10px] uppercase text-muted-foreground">
                  {logs.adaptiveTdee.confidenceTier === "NONE"
                    ? "Baseline"
                    : `${logs.adaptiveTdee.confidenceTier} conf.`}
                </span>
              ) : null}
            </div>
            {logs.adaptiveTdee ? (
              <div className="space-y-2.5">
                <div className="flex items-baseline gap-2">
                  <span className="font-mono text-3xl font-bold text-foreground">
                    {logs.adaptiveTdee.recommendedCalories.toLocaleString("en-US")}
                  </span>
                  <span className="font-mono text-xs text-muted-foreground">kcal/d</span>
                </div>
                <p className="font-mono text-[11px] text-muted-foreground">
                  TDEE {logs.adaptiveTdee.estimatedTdee.toLocaleString("en-US")} &middot;
                  band {logs.adaptiveTdee.calorieMin}&ndash;{logs.adaptiveTdee.calorieMax}
                </p>
                {macroData ? (
                  <div className="space-y-1.5">
                    <div className="flex h-1.5 w-full overflow-hidden rounded-full bg-muted">
                      <div
                        className="h-full bg-viora-emerald"
                        style={{ width: `${proteinPct}%` }}
                      />
                      <div
                        className="h-full bg-viora-cyan"
                        style={{ width: `${carbsPct}%` }}
                      />
                      <div
                        className="h-full bg-viora-amber"
                        style={{ width: `${fatPct}%` }}
                      />
                    </div>
                    <div className="flex justify-between font-mono text-[11px]">
                      <span className="text-viora-emerald">P {macroData.proteinG}g</span>
                      <span className="text-viora-cyan">C {macroData.carbsG}g</span>
                      <span className="text-viora-amber">F {macroData.fatG}g</span>
                    </div>
                  </div>
                ) : null}
                {logs.adaptiveTdee.safetyNote ? (
                  <p className="text-[11px] text-viora-amber">
                    {logs.adaptiveTdee.safetyNote}
                  </p>
                ) : logs.adaptiveTdee.confidenceTier === "NONE" ? (
                  <p className="text-[11px] text-muted-foreground">
                    Switches to adaptive TDEE once meal calories arrive on Day 8.
                  </p>
                ) : null}
              </div>
            ) : (
              <p className="text-xs text-muted-foreground">
                Complete your body metrics in Settings to unlock calorie targets.
              </p>
            )}
          </div>
          <Link
            href="/settings"
            className="inline-flex items-center gap-1 text-xs font-medium text-viora-emerald hover:underline"
          >
            Adjust goals <ArrowRight className="h-3 w-3" />
          </Link>
        </article>

        {/* Trend Weight & Goal Progress */}
        <article className="flex flex-col justify-between gap-3 rounded-2xl border border-border bg-card p-5">
          <div className="space-y-3">
            <div className="flex items-center justify-between gap-2">
              <span className="inline-flex items-center gap-1.5 text-xs font-medium text-muted-foreground">
                <Target className="h-4 w-4 text-viora-cyan" />
                {GOAL_LABELS[profile.goal]} Goal
              </span>
              {logs.weight.outlierCount > 0 ? (
                <span className="inline-flex items-center gap-1 rounded-full border border-viora-amber/40 bg-viora-amber/10 px-2 py-0.5 font-mono text-[10px] text-viora-amber">
                  <AlertTriangle className="h-3 w-3" />
                  {logs.weight.outlierCount}
                </span>
              ) : null}
            </div>
            {logs.weight.latestTrendKg !== null || logs.weight.latestKg !== null ? (
              <div className="space-y-2.5">
                <div className="flex items-baseline gap-2">
                  <span className="font-mono text-3xl font-bold text-foreground">
                    {formatWeightDisplay(
                      logs.weight.latestTrendKg ?? logs.weight.latestKg!,
                      unitSystem,
                    )}
                  </span>
                </div>
                {goalProgress ? (
                  <div className="space-y-1.5">
                    {goalProgress.percent !== null ? (
                      <div className="h-2 w-full overflow-hidden rounded-full bg-muted">
                        <div
                          className="h-full rounded-full bg-viora-cyan transition-all"
                          style={{ width: `${goalProgress.percent}%` }}
                        />
                      </div>
                    ) : null}
                    <div className="flex justify-between gap-2 text-[11px] text-muted-foreground">
                      <span className={goalProgress.directionMismatch ? "text-viora-amber" : ""}>
                        {goalProgress.statusLabel}
                      </span>
                      {profile.targetWeightKg !== null ? (
                        <span className="font-mono text-foreground">
                          Goal {formatWeightDisplay(profile.targetWeightKg, unitSystem)}
                        </span>
                      ) : null}
                    </div>
                  </div>
                ) : null}
                <div className="flex items-center justify-between gap-2 text-[11px] text-muted-foreground">
                  <span>
                    7d:{" "}
                    <strong className="font-mono text-foreground">
                      {logs.weight.slope7d
                        ? `${formatWeightDeltaDisplay(logs.weight.slope7d.slopeKgPerWeek, unitSystem)}/wk`
                        : "--"}
                    </strong>
                  </span>
                  {logs.energyPlan?.estimatedTargetDate ? (
                    <span className="inline-flex items-center gap-1 font-mono">
                      <Calendar className="h-3 w-3 text-viora-emerald" />
                      {logs.energyPlan.estimatedTargetDate}
                    </span>
                  ) : null}
                </div>
              </div>
            ) : (
              <p className="text-xs text-muted-foreground">
                Log your first weigh-in below to track trend weight and ETA.
              </p>
            )}
          </div>
          <Link
            href="/logs"
            className="inline-flex items-center gap-1 text-xs font-medium text-viora-emerald hover:underline"
          >
            Full weight history <ArrowRight className="h-3 w-3" />
          </Link>
        </article>

        {/* Body Composition */}
        <article className="flex flex-col justify-between gap-3 rounded-2xl border border-border bg-card p-5">
          <div className="space-y-3">
            <div className="flex items-center justify-between gap-2">
              <span className="inline-flex items-center gap-1.5 text-xs font-medium text-muted-foreground">
                <Ruler className="h-4 w-4 text-viora-emerald" />
                Body Comp
              </span>
              {measurements.navyUsesMixedDates ? (
                <span className="inline-flex items-center gap-1 rounded-full border border-viora-amber/40 bg-viora-amber/10 px-2 py-0.5 font-mono text-[10px] text-viora-amber">
                  <AlertTriangle className="h-3 w-3" />
                  Mixed
                </span>
              ) : null}
            </div>
            {measurements.navyBodyFatPct !== null && leanPct !== null ? (
              <div className="space-y-2.5">
                <div className="flex items-baseline gap-1.5">
                  <span className="font-mono text-3xl font-bold text-viora-emerald">
                    {measurements.navyBodyFatPct.toFixed(1)}
                  </span>
                  <span className="font-mono text-xs text-muted-foreground">% BF</span>
                  {measurements.ffmi ? (
                    <span className="ml-auto font-mono text-[11px] text-muted-foreground">
                      FFMI {measurements.ffmi.normalizedFfmi.toFixed(1)}
                    </span>
                  ) : null}
                </div>
                <div className="flex h-2 w-full overflow-hidden rounded-full bg-muted">
                  <div className="h-full bg-viora-cyan" style={{ width: `${leanPct}%` }} />
                  <div className="h-full bg-viora-amber" style={{ width: `${100 - leanPct}%` }} />
                </div>
                {measurements.bodyComposition ? (
                  <div className="flex justify-between font-mono text-[11px]">
                    <span className="text-viora-cyan">
                      Lean {formatWeightDisplay(measurements.bodyComposition.leanMassKg, unitSystem)}
                    </span>
                    <span className="text-viora-amber">
                      Fat {formatWeightDisplay(measurements.bodyComposition.fatMassKg, unitSystem)}
                    </span>
                  </div>
                ) : null}
              </div>
            ) : (
              <div className="space-y-1.5">
                <p className="font-mono text-2xl font-bold text-foreground">
                  {measurements.bmi !== null ? `BMI ${measurements.bmi.toFixed(1)}` : "--"}
                </p>
                <p className="text-xs text-muted-foreground">
                  {measurements.bmiCategoryLabel ?? "Log core tape sites for Navy BF% and FFMI."}
                </p>
              </div>
            )}
          </div>
          <Link
            href="/measurements"
            className="inline-flex items-center gap-1 text-xs font-medium text-viora-emerald hover:underline"
          >
            Open measurements <ArrowRight className="h-3 w-3" />
          </Link>
        </article>
      </section>

      {/* Nutrition, Workouts & AI Coach Live Hub */}
      <section className="grid gap-4 lg:grid-cols-3">
        <Link
          href="/nutrition"
          className="group flex flex-col justify-between gap-3 rounded-2xl border border-border bg-card p-5 transition-colors hover:border-viora-emerald/40"
        >
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <span className="inline-flex items-center gap-1.5 text-xs font-medium text-muted-foreground">
                <UtensilsCrossed className="h-3.5 w-3.5 text-viora-emerald" />
                Nutrition Today
                <span className="ml-1 inline-flex items-center gap-0.5 rounded border border-viora-emerald/30 bg-viora-emerald/10 px-1.5 py-0.5 font-mono text-[9px] text-viora-emerald"><Camera className="h-2.5 w-2.5" /> Photo</span>
              </span>
              <ArrowRight className="h-3.5 w-3.5 text-muted-foreground transition-transform group-hover:translate-x-0.5 group-hover:text-viora-emerald" />
            </div>
            <p className="font-mono text-2xl font-bold text-foreground">
              {data.nutrition.calories}
              {data.nutrition.targetCalories !== null ? (
                <span className="text-sm font-normal text-muted-foreground">
                  {" / "}
                  {data.nutrition.targetCalories}
                </span>
              ) : null}
              <span className="ml-1 text-xs font-normal text-muted-foreground">kcal</span>
            </p>
            <p className="font-mono text-[11px] text-muted-foreground">
              P {data.nutrition.proteinG}g
              {data.nutrition.proteinTargetG !== null ? `/${data.nutrition.proteinTargetG}g` : ""}
              {" \u00B7 "}C {data.nutrition.carbsG}g
              {" \u00B7 "}F {data.nutrition.fatG}g
            </p>
          </div>
          {data.nutrition.targetCalories !== null ? (
            <div className="h-1.5 w-full overflow-hidden rounded-full bg-muted">
              <div
                className="h-full rounded-full bg-viora-emerald"
                style={{
                  width: `${Math.min(100, Math.round((data.nutrition.calories / Math.max(1, data.nutrition.targetCalories)) * 100))}%`,
                }}
              />
            </div>
          ) : (
            <p className="text-[11px] text-muted-foreground">Open to log meals &amp; AI estimates</p>
          )}
        </Link>

        <Link
          href="/workouts"
          className="group flex flex-col justify-between gap-3 rounded-2xl border border-border bg-card p-5 transition-colors hover:border-viora-cyan/40"
        >
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <span className="inline-flex items-center gap-1.5 text-xs font-medium text-muted-foreground">
                <Dumbbell className="h-3.5 w-3.5 text-viora-cyan" />
                Training (7d)
              </span>
              <ArrowRight className="h-3.5 w-3.5 text-muted-foreground transition-transform group-hover:translate-x-0.5 group-hover:text-viora-cyan" />
            </div>
            <p className="font-mono text-2xl font-bold text-foreground">
              {data.workouts.workoutsThisWeek}
              {data.workouts.trainingDaysGoal !== null ? (
                <span className="text-sm font-normal text-muted-foreground">
                  {" / "}
                  {data.workouts.trainingDaysGoal}
                </span>
              ) : null}
              <span className="ml-1 text-xs font-normal text-muted-foreground">sessions</span>
            </p>
            <p className="font-mono text-[11px] text-muted-foreground">
              {data.workouts.hardSetsThisWeek} sets
              {" \u00B7 "}
              {formatWeightDisplay(data.workouts.volumeKgThisWeek, logs.profile.unitSystem)}
              {data.workouts.prsLast30Days > 0 ? ` \u00B7 ${data.workouts.prsLast30Days} PR (30d)` : ""}
            </p>
          </div>
          <p className="truncate text-[11px] text-muted-foreground">
            {data.workouts.topMuscles.length > 0
              ? `Top: ${data.workouts.topMuscles.map((m) => `${m.label} ${m.sets}`).join(" \u00B7 ")}`
              : "Start a workout template or log sets"}
          </p>
        </Link>

        <Link
          href="/coach"
          className="group flex flex-col justify-between gap-3 rounded-2xl border border-viora-emerald/35 bg-viora-emerald/5 p-5 transition-colors hover:border-viora-emerald/60"
        >
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <span className="inline-flex items-center gap-1.5 text-xs font-medium text-viora-emerald">
                <MessageSquareText className="h-3.5 w-3.5" />
                Explainable AI Coach
              </span>
              <ArrowRight className="h-3.5 w-3.5 text-viora-emerald transition-transform group-hover:translate-x-0.5" />
            </div>
            <p className="text-sm font-semibold text-foreground">
              Ask about calories, readiness, or today&apos;s session
            </p>
            <p className="text-xs text-muted-foreground">
              Grounded directly in your real logs, allergies, equipment, and injury notes.
            </p>
          </div>
          <span className="inline-flex items-center gap-1.5 font-mono text-[11px] font-semibold text-viora-emerald">
            <Sparkles className="h-3.5 w-3.5" />
            Open Coach Chat
          </span>
        </Link>
      </section>

      {/* Meal Planner & Analytics Quick Hub */}
      <section className="grid gap-4 md:grid-cols-2">
        <Link
          href="/planner"
          className="group flex flex-col justify-between gap-3 rounded-2xl border border-border bg-card p-5 transition-colors hover:border-viora-cyan/40"
        >
          <div className="space-y-1.5">
            <div className="flex items-center justify-between">
              <span className="inline-flex items-center gap-1.5 text-xs font-medium text-muted-foreground">
                <CalendarDays className="h-3.5 w-3.5 text-viora-cyan" />
                Weekly Meal Planner
              </span>
              <ArrowRight className="h-3.5 w-3.5 text-muted-foreground transition-transform group-hover:translate-x-0.5 group-hover:text-viora-cyan" />
            </div>
            {data.planner.hasPlan ? (
              <>
                <p className="font-mono text-lg font-bold text-foreground">
                  {data.planner.todayLoggedCount}/{data.planner.todayMealsCount}
                  <span className="ml-1.5 font-sans text-xs font-normal text-muted-foreground">
                    today&apos;s planned meals logged
                  </span>
                </p>
                <p className="truncate text-xs text-muted-foreground">
                  {data.planner.nextMealName
                    ? `Next: ${data.planner.nextMealName}`
                    : `Week of ${data.planner.weekStartIso}`}
                </p>
              </>
            ) : (
              <>
                <p className="text-sm font-semibold text-foreground">
                  Build your 7-day menu &amp; grocery list
                </p>
                <p className="text-xs text-muted-foreground">
                  Tailored to your Adaptive TDEE macros, diet, allergies, and cook-time limit.
                </p>
              </>
            )}
          </div>
          {data.planner.hasPlan ? (
            <span className="inline-flex items-center gap-1.5 font-mono text-[11px] text-viora-cyan">
              <ShoppingCart className="h-3.5 w-3.5" />
              {data.planner.groceriesRemaining} of {data.planner.groceriesTotal} grocery items left
            </span>
          ) : null}
        </Link>

        <Link
          href="/analytics"
          className="group flex flex-col justify-between gap-3 rounded-2xl border border-border bg-card p-5 transition-colors hover:border-viora-amber/40"
        >
          <div className="space-y-1.5">
            <div className="flex items-center justify-between">
              <span className="inline-flex items-center gap-1.5 text-xs font-medium text-muted-foreground">
                <BarChart3 className="h-3.5 w-3.5 text-viora-amber" />
                Analytics &amp; Data Export
              </span>
              <ArrowRight className="h-3.5 w-3.5 text-muted-foreground transition-transform group-hover:translate-x-0.5 group-hover:text-viora-amber" />
            </div>
            <p className="text-sm font-semibold text-foreground">
              Calories vs. weight, e1RM curves &amp; recovery
            </p>
            <p className="text-xs text-muted-foreground">
              Inspect 14D / 30D / 90D / 1Y trends and download CSV or full JSON backups anytime.
            </p>
          </div>
          <span className="font-mono text-[11px] text-viora-amber">
            Open Analytics Lab
          </span>
        </Link>
      </section>

      {/* Auto-Saving Quick Actions Strip */}
      <section className="grid gap-4 lg:grid-cols-3">
        {/* Quick Weight */}
        <article className="flex flex-col justify-between gap-3 rounded-2xl border border-border bg-card p-5">
          <div className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="inline-flex items-center gap-1.5 text-sm font-semibold">
                <Scale className="h-4 w-4 text-viora-cyan" />
                Quick Weigh-In
              </span>
              <div className="flex items-center gap-1.5">
                <SaveStatus
                  status={weightAutoSave.status}
                  lastSavedAt={weightAutoSave.lastSavedAt}
                  error={weightAutoSave.error}
                  pendingHint={weightAutoSave.pendingHint}
                  onRetry={() => void weightAutoSave.retry()}
                  idleLabel="Auto-save"
                />
                {activeWeightId ? (
                  <button
                    type="button"
                    onClick={handleResetQuickWeight}
                    aria-label="Start new weigh-in"
                    className="inline-flex h-6 w-6 items-center justify-center rounded border border-border text-muted-foreground hover:bg-muted hover:text-foreground"
                  >
                    <RotateCcw className="h-3 w-3" />
                  </button>
                ) : null}
              </div>
            </div>

            <div className="flex items-center gap-2">
              <input
                type="number"
                step="0.1"
                inputMode="decimal"
                aria-label={`Quick weight in ${weightUnitLabel}`}
                value={weightValue}
                onChange={(e) => handleQuickWeightChange(e.target.value)}
                placeholder={
                  logs.weight.latestKg !== null
                    ? formatWeightDisplay(logs.weight.latestKg, unitSystem).split(" ")[0]
                    : unitSystem === "IMPERIAL"
                      ? "165.0"
                      : "75.0"
                }
                className="h-10 w-full rounded-lg border border-input bg-background px-3 font-mono text-sm outline-none focus:border-ring focus:ring-2 focus:ring-ring/30"
              />
              <span className="shrink-0 font-mono text-xs text-muted-foreground">
                {weightUnitLabel}
              </span>
            </div>

            {activeWeightId ? (
              <div className="flex items-center justify-between text-[11px] text-muted-foreground">
                <span>Saved today &middot; edits update in place</span>
                <button
                  type="button"
                  disabled={isWeightDeleting}
                  onClick={() => handleUndoQuickWeight(activeWeightId)}
                  className="inline-flex items-center gap-1 font-mono text-viora-coral hover:underline disabled:opacity-50"
                >
                  <Undo2 className="h-3 w-3" />
                  Undo
                </button>
              </div>
            ) : weightFeedback ? (
              <p
                className={`text-[11px] ${
                  weightFeedback.kind === "ok"
                    ? "text-viora-emerald"
                    : "text-viora-coral"
                }`}
              >
                {weightFeedback.text}
              </p>
            ) : (
              <p className="text-[11px] text-muted-foreground">
                Type today&apos;s weight &mdash; syncs automatically with no save button.
              </p>
            )}
          </div>
        </article>

        {/* Quick Hydration & Sleep */}
        <article className="flex flex-col justify-between gap-3 rounded-2xl border border-border bg-card p-5">
          <div className="space-y-3">
            <div className="flex items-center justify-between gap-2">
              <span className="inline-flex items-center gap-1.5 text-sm font-semibold">
                <Droplets className="h-4 w-4 text-viora-cyan" />
                Water &amp; Sleep
              </span>
              <span className="font-mono text-[11px] text-muted-foreground">
                {formatWaterDisplay(logs.water.todayMl, unitSystem)} /{" "}
                {formatWaterDisplay(logs.water.targetMl, unitSystem)}
              </span>
            </div>

            <div className="h-1.5 w-full overflow-hidden rounded-full bg-muted">
              <div
                className="h-full rounded-full bg-viora-cyan transition-all"
                style={{ width: `${waterPct}%` }}
              />
            </div>

            <div className="grid grid-cols-3 gap-1.5">
              {(unitSystem === "IMPERIAL"
                ? WATER_QUICK_PRESETS_OZ
                : WATER_QUICK_PRESETS_ML
              ).map((preset) => (
                <Button
                  key={`dash-w-${preset}`}
                  type="button"
                  variant="outline"
                  size="sm"
                  disabled={isWaterPending}
                  onClick={() =>
                    handleQuickWater(
                      unitSystem === "IMPERIAL" ? Math.round(ozToMl(preset)) : preset,
                    )
                  }
                  className="font-mono text-[11px]"
                >
                  +{preset} {waterUnitLabel}
                </Button>
              ))}
            </div>

            {waterFeedback ? (
              <div className="flex items-center justify-between gap-2 text-[11px]">
                <span
                  className={`inline-flex items-center gap-1 ${
                    waterFeedback.kind === "ok"
                      ? "text-viora-emerald"
                      : "text-viora-coral"
                  }`}
                >
                  {waterFeedback.kind === "ok" ? (
                    <CheckCircle2 className="h-3 w-3" />
                  ) : (
                    <AlertCircle className="h-3 w-3" />
                  )}
                  {waterFeedback.text}
                </span>
                {waterFeedback.undoId ? (
                  <button
                    type="button"
                    disabled={isWaterPending}
                    onClick={() => handleUndoWater(waterFeedback.undoId!)}
                    className="inline-flex items-center gap-1 font-mono text-viora-coral hover:underline"
                  >
                    <Undo2 className="h-3 w-3" />
                    Undo
                  </button>
                ) : null}
              </div>
            ) : null}

            <div className="space-y-2 border-t border-border pt-2.5">
              <div className="flex items-center justify-between text-[11px]">
                <span className="inline-flex items-center gap-1 text-muted-foreground">
                  <Moon className="h-3 w-3 text-viora-emerald" />
                  Sleep ({sleepPct}%)
                </span>
                <span className="font-mono text-foreground">
                  {logs.sleep.todayMinutes > 0
                    ? formatMinutesAsHoursMinutes(logs.sleep.todayMinutes)
                    : "0m"}{" "}
                  / {profile.targetSleepHours}h
                </span>
              </div>
              <div className="grid grid-cols-4 gap-1.5">
                {QUICK_SLEEP_PRESETS.map((preset) => (
                  <button
                    key={preset.label}
                    type="button"
                    disabled={isSleepPending}
                    onClick={() => handleQuickSleep(preset.minutes)}
                    className="h-7 rounded-md border border-border bg-background/60 font-mono text-[10px] text-muted-foreground transition-colors hover:bg-muted hover:text-foreground disabled:opacity-50"
                  >
                    {preset.label}
                  </button>
                ))}
              </div>
              {sleepFeedback ? (
                <div className="flex items-center justify-between gap-2 text-[11px]">
                  <span
                    className={
                      sleepFeedback.kind === "ok"
                        ? "text-viora-emerald"
                        : "text-viora-coral"
                    }
                  >
                    {sleepFeedback.text}
                  </span>
                  {sleepFeedback.undoId ? (
                    <button
                      type="button"
                      disabled={isSleepPending}
                      onClick={() => handleUndoSleep(sleepFeedback.undoId!)}
                      className="inline-flex items-center gap-1 font-mono text-viora-coral hover:underline"
                    >
                      <Undo2 className="h-3 w-3" />
                      Undo
                    </button>
                  ) : null}
                </div>
              ) : null}
            </div>
          </div>
        </article>

        {/* Quick Check-In */}
        <article className="flex flex-col justify-between gap-3 rounded-2xl border border-border bg-card p-5">
          <div className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="inline-flex items-center gap-1.5 text-sm font-semibold">
                <Sparkles className="h-4 w-4 text-viora-emerald" />
                Quick Check-In
              </span>
              <SaveStatus
                status={checkInAutoSave.status}
                lastSavedAt={checkInAutoSave.lastSavedAt}
                error={checkInAutoSave.error}
                pendingHint={checkInAutoSave.pendingHint}
                onRetry={() => void checkInAutoSave.retry()}
                idleLabel={logs.checkIn.today ? "Synced" : "Tap to log"}
              />
            </div>

            <div className="space-y-2.5">
              <CompactRatingRow
                idPrefix="dash-energy"
                label="Energy"
                value={energy}
                onChange={(next) => {
                  setEnergy(next);
                  queueQuickCheckIn(next, soreness, stress);
                }}
                activeClass="border-viora-emerald/50 bg-viora-emerald/20 text-viora-emerald"
              />
              <CompactRatingRow
                idPrefix="dash-soreness"
                label="Soreness"
                value={soreness}
                onChange={(next) => {
                  setSoreness(next);
                  queueQuickCheckIn(energy, next, stress);
                }}
                activeClass="border-viora-amber/50 bg-viora-amber/20 text-viora-amber"
              />
              <CompactRatingRow
                idPrefix="dash-stress"
                label="Stress"
                value={stress}
                onChange={(next) => {
                  setStress(next);
                  queueQuickCheckIn(energy, soreness, next);
                }}
                activeClass="border-viora-coral/50 bg-viora-coral/20 text-viora-coral"
              />
            </div>

            <p className="text-[11px] text-muted-foreground">
              Updates today&apos;s readiness score instantly across all open tabs.
            </p>
          </div>
        </article>
      </section>

      {/* Weight Trend Chart */}
      <section className="rounded-2xl border border-border bg-card p-5 sm:p-6">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-base font-semibold tracking-tight">
              Weight Trend (EWMA Smoothed)
            </h2>
            <p className="text-xs text-muted-foreground">
              Raw weigh-ins vs. gap-aware trend line with outlier dampening.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2 font-mono text-xs">
            {logs.weight.slope28d ? (
              <span className="rounded-lg border border-border bg-muted/40 px-2.5 py-1 text-foreground">
                28d: {formatWeightDeltaDisplay(logs.weight.slope28d.slopeKgPerWeek, unitSystem)}/wk
              </span>
            ) : null}
            {logs.weight.trendDeltaFromStartKg !== null ? (
              <span className="rounded-lg border border-border bg-muted/40 px-2.5 py-1 text-foreground">
                Total: {formatWeightDeltaDisplay(logs.weight.trendDeltaFromStartKg, unitSystem)}
              </span>
            ) : null}
          </div>
        </div>
        <WeightTrendChart
          points={logs.weight.trendPoints}
          targetWeightKg={profile.targetWeightKg}
          unitSystem={unitSystem}
        />
      </section>

      {/* Bottom Row: Core Measurements Snapshot & Unified Activity Feed */}
      <section className="grid gap-6 lg:grid-cols-2">
        {/* Measurements & Recovery Snapshot */}
        <article className="rounded-2xl border border-border bg-card p-5 sm:p-6">
          <div className="mb-4 flex items-center justify-between gap-2">
            <div>
              <h2 className="text-base font-semibold tracking-tight">
                Measurements &amp; Recovery Pulse
              </h2>
              <p className="text-xs text-muted-foreground">
                Latest core tape readings, 7-day averages, and symmetry alerts.
              </p>
            </div>
            <Link
              href="/measurements"
              className="text-xs font-medium text-viora-emerald hover:underline"
            >
              Manage
            </Link>
          </div>

          <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
            {coreSites.map((site) => (
              <div
                key={site.key}
                className="rounded-xl border border-border bg-background/40 p-3"
              >
                <p className="text-[11px] text-muted-foreground">{site.label}</p>
                <p className="mt-1 font-mono text-sm font-bold text-foreground">
                  {site.latestCm !== null
                    ? formatLengthDisplay(site.latestCm, unitSystem)
                    : "--"}
                </p>
                {site.deltaCm !== null ? (
                  <p className="mt-0.5 font-mono text-[10px] text-muted-foreground">
                    {formatLengthDeltaDisplay(site.deltaCm, unitSystem)}
                  </p>
                ) : null}
              </div>
            ))}
          </div>

          <div className="mt-4 grid gap-2.5 sm:grid-cols-2">
            <div className="rounded-xl border border-border bg-background/40 p-3 text-xs">
              <p className="text-[11px] text-muted-foreground">7-day sleep debt</p>
              <p className="mt-1 font-mono text-base font-semibold text-foreground">
                {logs.sleep.debt7d ? `${logs.sleep.debt7d.sleepDebtHours}h` : "--"}
                {logs.sleep.debt7d ? (
                  <span className="ml-2 text-xs font-normal text-muted-foreground">
                    (avg {logs.sleep.debt7d.avgSleepHours}h)
                  </span>
                ) : null}
              </p>
            </div>
            <div className="rounded-xl border border-border bg-background/40 p-3 text-xs">
              <p className="text-[11px] text-muted-foreground">7-day hydration</p>
              <p className="mt-1 font-mono text-base font-semibold text-foreground">
                {logs.water.adherence7d
                  ? formatWaterDisplay(logs.water.adherence7d.avgDailyMl, unitSystem)
                  : "--"}
                {logs.water.adherence7d ? (
                  <span className="ml-2 text-xs font-normal text-muted-foreground">
                    ({logs.water.adherence7d.daysMetTarget}/{logs.water.adherence7d.loggedDays} hit)
                  </span>
                ) : null}
              </p>
            </div>
          </div>

          {asymmetryAlerts.length > 0 ? (
            <div className="mt-4 rounded-xl border border-viora-amber/30 bg-viora-amber/10 p-3 text-xs">
              <p className="mb-1.5 flex items-center gap-1.5 font-medium text-viora-amber">
                <AlertTriangle className="h-3.5 w-3.5" />
                Bilateral asymmetry (&gt; 0.5 cm)
              </p>
              <div className="flex flex-wrap gap-2 font-mono text-[11px]">
                {asymmetryAlerts.map((item) => (
                  <span key={item.label} className="text-foreground">
                    {item.label}: {formatLengthDeltaDisplay(item.diffCm, unitSystem)} L-R
                  </span>
                ))}
              </div>
            </div>
          ) : null}

          {measurements.navyUsesMixedDates ? (
            <p className="mt-3 text-[11px] text-viora-amber">
              Navy BF% currently blends waist/neck/hip from different dates. Log them
              together in <Link href="/measurements" className="underline">Measurements</Link> for highest precision.
            </p>
          ) : null}
        </article>

        {/* Unified Recent Activity Feed */}
        <article className="rounded-2xl border border-border bg-card p-5 sm:p-6">
          <div className="mb-4 flex items-center justify-between gap-2">
            <div>
              <h2 className="text-base font-semibold tracking-tight">
                Recent Activity
              </h2>
              <p className="text-xs text-muted-foreground">
                Latest synced updates across weight, water, sleep, check-ins, and
                tape sites.
              </p>
            </div>
            <Activity className="h-4 w-4 text-muted-foreground" />
          </div>

          {data.recentActivity.length === 0 ? (
            <p className="text-sm text-muted-foreground">
              Nothing logged yet &mdash; use the quick actions above to get started.
            </p>
          ) : (
            <ul className="space-y-2">
              {data.recentActivity.map((item) => (
                <li key={`${item.kind}-${item.id}`}>
                  <Link
                    href={item.href}
                    className="flex items-start gap-3 rounded-xl border border-border/70 bg-background/40 px-3.5 py-2.5 transition-colors hover:bg-muted/50"
                  >
                    <span className="mt-0.5 inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border border-border bg-card">
                      <ActivityIcon kind={item.kind} />
                    </span>
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-xs font-medium text-foreground">
                        {item.title}
                      </p>
                      {item.detail ? (
                        <p className="truncate text-[11px] text-muted-foreground">
                          {item.detail}
                        </p>
                      ) : null}
                    </div>
                    <span className="shrink-0 font-mono text-[10px] text-muted-foreground">
                      {formatRelativeDayLabel(item.date, todayIso)}
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </article>
      </section>
    </div>
  );
}
