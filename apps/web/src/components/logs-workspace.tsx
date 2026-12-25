"use client";

import { useState, useTransition } from "react";
import {
  AlertCircle,
  AlertTriangle,
  CheckCircle2,
  Droplets,
  Flame,
  HeartPulse,
  Moon,
  Plus,
  Scale,
  Sparkles,
  Trash2,
} from "lucide-react";
import { lbToKg, ozToMl, roundTo } from "@viora/engine";
import {
  deleteDailyCheckInAction,
  deleteSleepLogAction,
  deleteWaterLogAction,
  deleteWeightLogAction,
  logSleepAction,
  logWaterAction,
  logWeightAction,
  upsertDailyCheckInAction,
} from "@/app/actions/logging";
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

type Feedback = { kind: "ok" | "error"; text: string } | null;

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

function StatusBanner({ feedback }: { feedback: Feedback }) {
  if (!feedback) return null;
  const isOk = feedback.kind === "ok";
  return (
    <div
      className={`flex items-start gap-2 rounded-lg border px-3 py-2 text-xs ${
        isOk
          ? "border-viora-emerald/40 bg-viora-emerald/10 text-viora-emerald"
          : "border-viora-coral/40 bg-viora-coral/10 text-viora-coral"
      }`}
    >
      {isOk ? (
        <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0" />
      ) : (
        <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
      )}
      <span>{feedback.text}</span>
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
          {value}/5 &middot; {value <= 2 ? lowLabel : value >= 4 ? highLabel : "Moderate"}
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
  const unitSystem = profile.unitSystem;
  const weightUnitLabel = unitSystem === "IMPERIAL" ? "lb" : "kg";
  const waterUnitLabel = unitSystem === "IMPERIAL" ? "fl oz" : "ml";

  // Weight state
  const [weightValue, setWeightValue] = useState("");
  const [weightDate, setWeightDate] = useState(todayIso);
  const [weightNote, setWeightNote] = useState("");
  const [weightFeedback, setWeightFeedback] = useState<Feedback>(null);
  const [deletingWeightId, setDeletingWeightId] = useState<string | null>(null);
  const [isWeightPending, startWeightTransition] = useTransition();

  // Water state
  const [waterCustom, setWaterCustom] = useState("");
  const [waterDate, setWaterDate] = useState(todayIso);
  const [waterFeedback, setWaterFeedback] = useState<Feedback>(null);
  const [deletingWaterId, setDeletingWaterId] = useState<string | null>(null);
  const [isWaterPending, startWaterTransition] = useTransition();

  // Sleep state
  const [sleepDate, setSleepDate] = useState(todayIso);
  const [sleepHours, setSleepHours] = useState("7");
  const [sleepMinutes, setSleepMinutes] = useState("30");
  const [sleepQuality, setSleepQuality] = useState<number | null>(null);
  const [sleepFeedback, setSleepFeedback] = useState<Feedback>(null);
  const [deletingSleepId, setDeletingSleepId] = useState<string | null>(null);
  const [isSleepPending, startSleepTransition] = useTransition();

  // Daily check-in state
  const [checkInDate, setCheckInDate] = useState(todayIso);
  const [energy, setEnergy] = useState(data.checkIn.today?.energy ?? 3);
  const [soreness, setSoreness] = useState(data.checkIn.today?.soreness ?? 2);
  const [stress, setStress] = useState(data.checkIn.today?.stress ?? 2);
  const [checkInNote, setCheckInNote] = useState(data.checkIn.today?.note ?? "");
  const [checkInFeedback, setCheckInFeedback] = useState<Feedback>(null);
  const [deletingCheckInId, setDeletingCheckInId] = useState<string | null>(null);
  const [isCheckInPending, startCheckInTransition] = useTransition();

  const existingCheckInForDate =
    data.checkIn.recentEntries.find((entry) => entry.date === checkInDate) ?? null;

  function handleCheckInDateChange(nextDate: string) {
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

  function handleWeightSubmit(e: React.FormEvent) {
    e.preventDefault();
    setWeightFeedback(null);
    const num = parseFiniteNumber(weightValue);
    if (num === null) {
      setWeightFeedback({ kind: "error", text: `Enter a valid weight in ${weightUnitLabel}.` });
      return;
    }
    const weightKg = unitSystem === "IMPERIAL" ? roundTo(lbToKg(num), 3) : roundTo(num, 3);
    startWeightTransition(async () => {
      const res = await logWeightAction({
        weightKg,
        loggedDate: weightDate,
        note: weightNote.trim() || null,
      });
      if (!res.ok) {
        setWeightFeedback({ kind: "error", text: res.error });
        return;
      }
      setWeightValue("");
      setWeightNote("");
      setWeightFeedback({
        kind: "ok",
        text: `Logged ${formatWeightDisplay(weightKg, unitSystem)}.`,
      });
    });
  }

  function handleDeleteWeight(id: string) {
    setWeightFeedback(null);
    setDeletingWeightId(id);
    startWeightTransition(async () => {
      const res = await deleteWeightLogAction({ id });
      setDeletingWeightId(null);
      if (!res.ok) {
        setWeightFeedback({ kind: "error", text: res.error });
        return;
      }
      setWeightFeedback({ kind: "ok", text: "Weight entry removed." });
    });
  }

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
      setWaterFeedback({
        kind: "ok",
        text: `Added ${formatWaterDisplay(amountMl, unitSystem)}.`,
      });
    });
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
      setWaterFeedback({ kind: "ok", text: "Water entry removed." });
    });
  }

  function handleSleepSubmit(e: React.FormEvent) {
    e.preventDefault();
    setSleepFeedback(null);
    const hrs = parseFiniteNumber(sleepHours) ?? 0;
    const mins = parseFiniteNumber(sleepMinutes) ?? 0;
    const durationMinutes = Math.round(hrs * 60 + mins);
    if (durationMinutes < 15 || durationMinutes > 1440) {
      setSleepFeedback({
        kind: "error",
        text: "Total sleep duration must be between 15 minutes and 24 hours.",
      });
      return;
    }
    startSleepTransition(async () => {
      const res = await logSleepAction({
        date: sleepDate,
        durationMinutes,
        quality: sleepQuality,
      });
      if (!res.ok) {
        setSleepFeedback({ kind: "error", text: res.error });
        return;
      }
      setSleepQuality(null);
      setSleepFeedback({
        kind: "ok",
        text: `Logged ${formatMinutesAsHoursMinutes(durationMinutes)} for ${formatShortDateLabel(sleepDate)}.`,
      });
    });
  }

  function handleDeleteSleep(id: string) {
    setSleepFeedback(null);
    setDeletingSleepId(id);
    startSleepTransition(async () => {
      const res = await deleteSleepLogAction({ id });
      setDeletingSleepId(null);
      if (!res.ok) {
        setSleepFeedback({ kind: "error", text: res.error });
        return;
      }
      setSleepFeedback({ kind: "ok", text: "Sleep entry removed." });
    });
  }

  function handleCheckInSubmit(e: React.FormEvent) {
    e.preventDefault();
    setCheckInFeedback(null);
    startCheckInTransition(async () => {
      const res = await upsertDailyCheckInAction({
        date: checkInDate,
        energy,
        soreness,
        stress,
        note: checkInNote.trim() || null,
      });
      if (!res.ok) {
        setCheckInFeedback({ kind: "error", text: res.error });
        return;
      }
      setCheckInFeedback({
        kind: "ok",
        text: `Saved check-in for ${formatShortDateLabel(checkInDate)}.`,
      });
    });
  }

  function handleDeleteCheckIn(id: string) {
    setCheckInFeedback(null);
    setDeletingCheckInId(id);
    startCheckInTransition(async () => {
      const res = await deleteDailyCheckInAction({ id });
      setDeletingCheckInId(null);
      if (!res.ok) {
        setCheckInFeedback({ kind: "error", text: res.error });
        return;
      }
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
        {/* Readiness Score */}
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

        {/* Adaptive TDEE */}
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

        {/* Weight Trend */}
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

        {/* Recovery Snapshot */}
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
          <div className="mb-4 flex items-center gap-2">
            <Scale className="h-4 w-4 text-viora-cyan" />
            <h2 className="text-base font-semibold">Log Weight</h2>
          </div>

          <form onSubmit={handleWeightSubmit} className="space-y-3">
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
                  required
                  value={weightValue}
                  onChange={(e) => setWeightValue(e.target.value)}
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
                  onChange={(e) => setWeightDate(e.target.value)}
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
                onChange={(e) => setWeightNote(e.target.value)}
                placeholder="e.g., Morning fasted, post-travel"
                className="h-10 w-full rounded-lg border border-input bg-background px-3 text-sm outline-none focus:border-ring focus:ring-2 focus:ring-ring/30"
              />
            </div>

            <StatusBanner feedback={weightFeedback} />

            <Button type="submit" disabled={isWeightPending} className="w-full sm:w-auto">
              <Plus className="mr-1.5 h-4 w-4" />
              {isWeightPending && !deletingWeightId ? "Saving..." : "Log weigh-in"}
            </Button>
          </form>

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
                    className="flex items-center justify-between gap-3 rounded-lg border border-border/70 bg-background/40 px-3 py-2 text-xs"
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
                      disabled={isWeightPending}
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
              {waterPct}% of daily goal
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
                    Custom ({waterUnitLabel})
                  </label>
                  <input
                    id="water-custom"
                    type="number"
                    step={unitSystem === "IMPERIAL" ? "0.5" : "50"}
                    inputMode="decimal"
                    value={waterCustom}
                    onChange={(e) => setWaterCustom(e.target.value)}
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

              <StatusBanner feedback={waterFeedback} />

              <Button type="submit" disabled={isWaterPending} className="w-full sm:w-auto">
                <Plus className="mr-1.5 h-4 w-4" />
                {isWaterPending && !deletingWaterId ? "Adding..." : "Add custom"}
              </Button>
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
            <span className="text-[11px] text-muted-foreground">
              Split entries on the same date sum automatically
            </span>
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

          <form onSubmit={handleSleepSubmit} className="space-y-3">
            <div className="flex flex-wrap gap-1.5">
              {SLEEP_PRESETS.map((preset) => (
                <button
                  key={preset.label}
                  type="button"
                  onClick={() => {
                    setSleepHours(preset.hours);
                    setSleepMinutes(preset.minutes);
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
                  onChange={(e) => setSleepDate(e.target.value)}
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
                  onChange={(e) => setSleepHours(e.target.value)}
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
                  onChange={(e) => setSleepMinutes(e.target.value)}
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
                    onClick={() => setSleepQuality(sleepQuality === q ? null : q)}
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

            <StatusBanner feedback={sleepFeedback} />

            <Button type="submit" disabled={isSleepPending} className="w-full sm:w-auto">
              <Plus className="mr-1.5 h-4 w-4" />
              {isSleepPending && !deletingSleepId ? "Saving..." : "Log sleep"}
            </Button>
          </form>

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
                    className="flex items-center justify-between gap-3 rounded-lg border border-border/70 bg-background/40 px-3 py-2 text-xs"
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
                      disabled={isSleepPending}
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
            {existingCheckInForDate ? (
              <span className="rounded-full border border-viora-emerald/40 bg-viora-emerald/10 px-2 py-0.5 font-mono text-[10px] text-viora-emerald">
                Logged
              </span>
            ) : null}
          </div>

          <form onSubmit={handleCheckInSubmit} className="space-y-4">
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
              onChange={setEnergy}
              accentClass="border-viora-emerald/50 bg-viora-emerald/20 text-viora-emerald"
            />

            <RatingScale
              idPrefix="soreness"
              label="Soreness"
              lowLabel="Fresh"
              highLabel="Very sore"
              value={soreness}
              onChange={setSoreness}
              accentClass="border-viora-amber/50 bg-viora-amber/20 text-viora-amber"
            />

            <RatingScale
              idPrefix="stress"
              label="Stress"
              lowLabel="Calm"
              highLabel="High stress"
              value={stress}
              onChange={setStress}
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
                onChange={(e) => setCheckInNote(e.target.value)}
                placeholder="e.g., Heavy legs after squats, travel day"
                className="h-10 w-full rounded-lg border border-input bg-background px-3 text-sm outline-none focus:border-ring focus:ring-2 focus:ring-ring/30"
              />
            </div>

            <StatusBanner feedback={checkInFeedback} />

            <div className="flex flex-wrap items-center gap-2">
              <Button type="submit" disabled={isCheckInPending}>
                {isCheckInPending && !deletingCheckInId
                  ? "Saving..."
                  : existingCheckInForDate
                    ? "Update check-in"
                    : "Save check-in"}
              </Button>
              {existingCheckInForDate ? (
                <Button
                  type="button"
                  variant="outline"
                  disabled={isCheckInPending}
                  onClick={() => handleDeleteCheckIn(existingCheckInForDate.id)}
                >
                  <Trash2 className="mr-1.5 h-3.5 w-3.5" />
                  Remove
                </Button>
              ) : null}
            </div>
          </form>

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
                    className="flex items-center justify-between gap-3 rounded-lg border border-border/70 bg-background/40 px-3 py-2 text-xs"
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
                      disabled={isCheckInPending}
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
