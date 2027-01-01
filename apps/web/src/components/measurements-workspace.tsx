"use client";

import { useCallback, useEffect, useMemo, useRef, useState, useTransition } from "react";
import {
  Activity,
  AlertCircle,
  AlertTriangle,
  CheckCircle2,
  Copy,
  Pencil,
  RotateCcw,
  Ruler,
  Scale,
  Trash2,
} from "lucide-react";
import {
  cmToIn,
  computeBodyComposition,
  computeNavyBodyFatPct,
  computeWaistToHeightRatio,
  computeWaistToHipRatio,
  inToCm,
  roundTo,
} from "@viora/engine";
import {
  deleteBodyMeasurementAction,
  logBodyMeasurementAction,
  updateBodyMeasurementAction,
} from "@/app/actions/logging";
import { SaveStatus } from "@/components/save-status";
import { useSync } from "@/components/sync-provider";
import { Button } from "@/components/ui/button";
import {
  MEASUREMENT_FIELDS,
  formatLengthDeltaDisplay,
  formatLengthDisplay,
  formatShortDateLabel,
  formatWeightDisplay,
  type MeasurementFieldKey,
} from "@/lib/logging";
import type {
  MeasurementEntryItem,
  MeasurementFieldSummary,
  MeasurementsPageData,
} from "@/lib/logging-queries";
import { readStoredDraft, useAutoSave } from "@/lib/use-auto-save";

type Feedback = { kind: "ok" | "error"; text: string } | null;

interface MeasurementPayload {
  measuredDate: string;
  waistCm: number | null;
  neckCm: number | null;
  hipCm: number | null;
  chestCm: number | null;
  shouldersCm: number | null;
  leftArmCm: number | null;
  rightArmCm: number | null;
  leftForearmCm: number | null;
  rightForearmCm: number | null;
  leftThighCm: number | null;
  rightThighCm: number | null;
  leftCalfCm: number | null;
  rightCalfCm: number | null;
}

const GROUPS = [
  {
    key: "core" as const,
    title: "Core Sites",
    description: "Waist, neck, and hip power U.S. Navy body-fat %, WHtR, and WHR.",
  },
  {
    key: "upper" as const,
    title: "Upper Body",
    description: "Track shoulders, chest, arms, and forearms.",
  },
  {
    key: "lower" as const,
    title: "Lower Body",
    description: "Monitor thigh and calf hypertrophy over time.",
  },
];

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

function createEmptyValues(): Record<MeasurementFieldKey, string> {
  return {
    waistCm: "",
    neckCm: "",
    hipCm: "",
    chestCm: "",
    shouldersCm: "",
    leftArmCm: "",
    rightArmCm: "",
    leftForearmCm: "",
    rightForearmCm: "",
    leftThighCm: "",
    rightThighCm: "",
    leftCalfCm: "",
    rightCalfCm: "",
  };
}

function parseToCm(
  raw: string,
  unitSystem: "METRIC" | "IMPERIAL",
): number | null {
  const cleaned = raw.trim().replaceAll(",", "");
  if (!cleaned) return null;
  const num = Number(cleaned);
  if (!Number.isFinite(num) || num <= 0) return null;
  return unitSystem === "IMPERIAL" ? roundTo(inToCm(num), 2) : roundTo(num, 1);
}

function getWhtrLabel(whtr: number): string {
  if (whtr < 0.5) return "Below 0.5 reference";
  if (whtr < 0.6) return "0.50-0.59 moderate";
  return "0.60+ elevated";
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

function getEntryMetrics(
  entry: MeasurementEntryItem,
): Array<{ label: string; cm: number }> {
  const items: Array<{ label: string; cm: number }> = [];
  for (const field of MEASUREMENT_FIELDS) {
    const val = entry[field.key];
    if (val !== null) {
      items.push({ label: field.label, cm: val });
    }
  }
  return items;
}

export function MeasurementsWorkspace({ data }: { data: MeasurementsPageData }) {
  const { profile, todayIso } = data;
  const { notifySync } = useSync();
  const unitSystem = profile.unitSystem;
  const lengthUnit = unitSystem === "IMPERIAL" ? "in" : "cm";
  const draftKey = `viora:draft:${profile.userId}:measurements`;

  const [measuredDate, setMeasuredDate] = useState(todayIso);
  const [values, setValues] = useState<Record<MeasurementFieldKey, string>>(
    createEmptyValues,
  );
  const [activeId, setActiveId] = useState<string | null>(null);
  const activeIdRef = useRef<string | null>(null);
  const epochRef = useRef(0);
  const recordHeadingRef = useRef<HTMLHeadingElement | null>(null);
  const [feedback, setFeedback] = useState<Feedback>(null);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [isDeleting, startDelete] = useTransition();

  const saveMeasurementFn = useCallback(async (payload: MeasurementPayload) => {
    const epoch = epochRef.current;
    const existingId = activeIdRef.current;
    const res = existingId
      ? await updateBodyMeasurementAction({ id: existingId, ...payload })
      : await logBodyMeasurementAction(payload);
    if (!res.ok) return res;
    if (epoch !== epochRef.current) {
      return { ok: true as const, data: undefined };
    }
    activeIdRef.current = res.id;
    return { ok: true as const, data: res.id };
  }, []);

  const autoSave = useAutoSave<MeasurementPayload, string>({
    saveFn: saveMeasurementFn,
    onSaved: (id) => {
      if (id) setActiveId(id);
      setFieldErrors({});
      setFeedback(null);
    },
    onError: (_err, errors) => {
      if (errors) setFieldErrors(errors);
    },
    debounceMs: 750,
    syncScope: "measurements",
    draftKey,
  });

  // Restore unsaved offline draft on mount
  const hydratedRef = useRef(false);
  useEffect(() => {
    if (hydratedRef.current) return;
    const t = setTimeout(() => {
      hydratedRef.current = true;
      const draft = readStoredDraft<MeasurementPayload>(draftKey);
      if (!draft) return;
      const next = createEmptyValues();
      let count = 0;
      for (const field of MEASUREMENT_FIELDS) {
        const cm = draft[field.key];
        if (cm !== null && Number.isFinite(cm)) {
          next[field.key] = String(
            unitSystem === "IMPERIAL" ? roundTo(cmToIn(cm), 1) : roundTo(cm, 1),
          );
          count += 1;
        }
      }
      if (count > 0) {
        setMeasuredDate(draft.measuredDate || todayIso);
        setValues(next);
        autoSave.schedule(draft, 400);
      }
    }, 0);
    return () => clearTimeout(t);
  }, [autoSave, draftKey, todayIso, unitSystem]);

  const summaryByKey = useMemo(() => {
    const map = new Map<MeasurementFieldKey, MeasurementFieldSummary>();
    for (const item of data.latestByField) {
      map.set(item.key, item);
    }
    return map;
  }, [data.latestByField]);

  const livePreview = useMemo(() => {
    const typedWaist = parseToCm(values.waistCm, unitSystem);
    const typedNeck = parseToCm(values.neckCm, unitSystem);
    const typedHip = parseToCm(values.hipCm, unitSystem);

    const hasAnyTypedCore =
      typedWaist !== null || typedNeck !== null || typedHip !== null;
    if (!hasAnyTypedCore) return null;

    const savedWaist = summaryByKey.get("waistCm")?.latestCm ?? null;
    const savedNeck = summaryByKey.get("neckCm")?.latestCm ?? null;
    const savedHip = summaryByKey.get("hipCm")?.latestCm ?? null;

    const waistCm = typedWaist ?? savedWaist;
    const neckCm = typedNeck ?? savedNeck;
    const hipCm = typedHip ?? savedHip;

    const usedSavedFallback =
      (typedWaist === null && savedWaist !== null) ||
      (typedNeck === null && savedNeck !== null) ||
      (profile.sex === "FEMALE" && typedHip === null && savedHip !== null);

    const navyBf =
      profile.sex && profile.heightCm
        ? computeNavyBodyFatPct({
            sex: profile.sex,
            heightCm: profile.heightCm,
            waistCm,
            neckCm,
            hipCm,
          })
        : null;

    const comp =
      navyBf !== null && data.latestWeightKg !== null
        ? computeBodyComposition(data.latestWeightKg, navyBf)
        : null;

    const whtr =
      waistCm !== null && profile.heightCm
        ? computeWaistToHeightRatio(waistCm, profile.heightCm)
        : null;

    const whr =
      waistCm !== null && hipCm !== null
        ? computeWaistToHipRatio(waistCm, hipCm)
        : null;

    if (navyBf === null && whtr === null && whr === null) return null;

    return { navyBf, comp, whtr, whr, usedSavedFallback };
  }, [
    values.waistCm,
    values.neckCm,
    values.hipCm,
    unitSystem,
    summaryByKey,
    profile.sex,
    profile.heightCm,
    data.latestWeightKg,
  ]);

  function queueMeasurements(
    nextDate: string,
    nextValues: Record<MeasurementFieldKey, string>,
    delay?: number,
  ) {
    setFeedback(null);
    const parsedByKey = {} as Record<MeasurementFieldKey, number | null>;
    let filledCount = 0;

    for (const field of MEASUREMENT_FIELDS) {
      const raw = nextValues[field.key].trim();
      if (!raw) {
        parsedByKey[field.key] = null;
        continue;
      }
      const cm = parseToCm(raw, unitSystem);
      if (cm === null || cm < field.minCm || cm > field.maxCm) {
        const minLabel =
          unitSystem === "IMPERIAL"
            ? roundTo(cmToIn(field.minCm), 1)
            : field.minCm;
        const maxLabel =
          unitSystem === "IMPERIAL"
            ? roundTo(cmToIn(field.maxCm), 1)
            : field.maxCm;
        autoSave.setHint(
          `Waiting for valid ${field.label.toLowerCase()} (${minLabel}-${maxLabel} ${lengthUnit})`,
        );
        return;
      }
      parsedByKey[field.key] = cm;
      filledCount += 1;
    }

    if (filledCount === 0) {
      if (activeIdRef.current === null) {
        autoSave.cancel();
      } else {
        autoSave.setHint("Keep at least 1 site or delete entry");
      }
      return;
    }

    autoSave.schedule(
      {
        measuredDate: nextDate || todayIso,
        waistCm: parsedByKey.waistCm,
        neckCm: parsedByKey.neckCm,
        hipCm: parsedByKey.hipCm,
        chestCm: parsedByKey.chestCm,
        shouldersCm: parsedByKey.shouldersCm,
        leftArmCm: parsedByKey.leftArmCm,
        rightArmCm: parsedByKey.rightArmCm,
        leftForearmCm: parsedByKey.leftForearmCm,
        rightForearmCm: parsedByKey.rightForearmCm,
        leftThighCm: parsedByKey.leftThighCm,
        rightThighCm: parsedByKey.rightThighCm,
        leftCalfCm: parsedByKey.leftCalfCm,
        rightCalfCm: parsedByKey.rightCalfCm,
      },
      delay,
    );
  }

  function handleFieldChange(key: MeasurementFieldKey, raw: string) {
    const next = { ...values, [key]: raw };
    setValues(next);
    if (fieldErrors[key]) {
      setFieldErrors((prev) => {
        const copy = { ...prev };
        delete copy[key];
        return copy;
      });
    }
    queueMeasurements(measuredDate, next);
  }

  function handlePrefillLatest() {
    const next = createEmptyValues();
    let count = 0;
    for (const field of MEASUREMENT_FIELDS) {
      const latestCm = summaryByKey.get(field.key)?.latestCm ?? null;
      if (latestCm !== null) {
        const displayVal =
          unitSystem === "IMPERIAL"
            ? roundTo(cmToIn(latestCm), 1)
            : roundTo(latestCm, 1);
        next[field.key] = String(displayVal);
        count += 1;
      }
    }
    epochRef.current += 1;
    activeIdRef.current = null;
    setActiveId(null);
    autoSave.cancel();
    setValues(next);
    setFieldErrors({});
    setFeedback(
      count > 0
        ? {
            kind: "ok",
            text: `Loaded ${count} latest saved value${count === 1 ? "" : "s"}. Edit any site to auto-save a new entry.`,
          }
        : { kind: "error", text: "No saved measurements to prefill yet." },
    );
  }

  function handleNewEntry() {
    epochRef.current += 1;
    autoSave.cancel();
    activeIdRef.current = null;
    setActiveId(null);
    setMeasuredDate(todayIso);
    setValues(createEmptyValues());
    setFieldErrors({});
    setFeedback(null);
  }

  function handleEditEntry(entry: MeasurementEntryItem) {
    const next = createEmptyValues();
    for (const field of MEASUREMENT_FIELDS) {
      const val = entry[field.key];
      if (val !== null) {
        const displayVal =
          unitSystem === "IMPERIAL"
            ? roundTo(cmToIn(val), 1)
            : roundTo(val, 1);
        next[field.key] = String(displayVal);
      }
    }
    epochRef.current += 1;
    autoSave.cancel();
    activeIdRef.current = entry.id;
    setActiveId(entry.id);
    setMeasuredDate(entry.measuredDate);
    setValues(next);
    setFieldErrors({});
    setFeedback({
      kind: "ok",
      text: `Editing ${formatShortDateLabel(entry.measuredDate)} — update existing sites or add any other body part to auto-save.`,
    });
    recordHeadingRef.current?.scrollIntoView({
      behavior: "smooth",
      block: "start",
    });
  }

  function handleDelete(id: string) {
    setFeedback(null);
    setDeletingId(id);
    if (id === activeIdRef.current) {
      epochRef.current += 1;
      autoSave.cancel();
      activeIdRef.current = null;
      setActiveId(null);
      setValues(createEmptyValues());
    }
    startDelete(async () => {
      const res = await deleteBodyMeasurementAction({ id });
      setDeletingId(null);
      if (!res.ok) {
        setFeedback({ kind: "error", text: res.error });
        return;
      }
      notifySync("measurements");
      setFeedback({ kind: "ok", text: "Measurement entry removed." });
    });
  }

  const symmetryItems = SYMMETRY_PAIRS.map((pair) => {
    const left = summaryByKey.get(pair.leftKey)?.latestCm ?? null;
    const right = summaryByKey.get(pair.rightKey)?.latestCm ?? null;
    if (left === null || right === null) return null;
    const diffCm = roundTo(left - right, 1);
    return { label: pair.label, left, right, diffCm };
  }).filter(
    (item): item is { label: string; left: number; right: number; diffCm: number } =>
      item !== null,
  );

  const hasAnySavedSite = data.latestByField.some((s) => s.latestCm !== null);
  const leanPct =
    data.navyBodyFatPct !== null
      ? Math.max(0, Math.min(100, 100 - data.navyBodyFatPct))
      : null;

  return (
    <div className="space-y-6">
      {/* Body Composition Summary Cards */}
      <section className="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
        <article className="rounded-2xl border border-border bg-card p-5">
          <div className="mb-3 flex items-center justify-between gap-2">
            <span className="inline-flex items-center gap-1.5 text-xs font-medium text-muted-foreground">
              <Ruler className="h-4 w-4 text-viora-emerald" />
              Navy Body Fat
            </span>
            {data.navyUsesMixedDates ? (
              <span className="inline-flex items-center gap-1 rounded-full border border-viora-amber/40 bg-viora-amber/10 px-2 py-0.5 font-mono text-[10px] text-viora-amber">
                <AlertTriangle className="h-3 w-3" />
                Mixed dates
              </span>
            ) : null}
          </div>
          {data.navyBodyFatPct !== null ? (
            <div className="space-y-2">
              <div className="flex items-baseline gap-1">
                <span className="font-mono text-3xl font-bold text-viora-emerald">
                  {data.navyBodyFatPct.toFixed(1)}
                </span>
                <span className="font-mono text-sm text-muted-foreground">%</span>
              </div>
              <p className="text-xs leading-relaxed text-muted-foreground">
                {data.navyUsesMixedDates
                  ? "Combines your latest waist/neck/hip from different dates. Log them together for highest precision."
                  : "Estimated from height and latest core circumferences."}
              </p>
            </div>
          ) : (
            <p className="text-xs leading-relaxed text-muted-foreground">
              {profile.sex === "OTHER"
                ? "U.S. Navy equations only define male/female offsets. You can still track all 13 sites, BMI, WHtR, and WHR."
                : profile.sex === "FEMALE"
                  ? "Log waist, neck, and hip measurements to estimate body-fat %."
                  : "Log waist and neck measurements to estimate body-fat %."}
            </p>
          )}
        </article>

        <article className="rounded-2xl border border-border bg-card p-5">
          <div className="mb-3 flex items-center gap-1.5 text-xs font-medium text-muted-foreground">
            <Activity className="h-4 w-4 text-viora-cyan" />
            Body Composition
          </div>
          {data.bodyComposition && leanPct !== null ? (
            <div className="space-y-2.5">
              <div className="flex justify-between gap-2 text-xs">
                <div>
                  <p className="text-[11px] text-muted-foreground">Lean mass</p>
                  <p className="font-mono text-lg font-bold text-viora-cyan">
                    {formatWeightDisplay(data.bodyComposition.leanMassKg, unitSystem)}
                  </p>
                </div>
                <div className="text-right">
                  <p className="text-[11px] text-muted-foreground">Fat mass</p>
                  <p className="font-mono text-lg font-bold text-viora-amber">
                    {formatWeightDisplay(data.bodyComposition.fatMassKg, unitSystem)}
                  </p>
                </div>
              </div>
              <div className="flex h-2 w-full overflow-hidden rounded-full bg-muted">
                <div className="h-full bg-viora-cyan" style={{ width: `${leanPct}%` }} />
                <div
                  className="h-full bg-viora-amber"
                  style={{ width: `${100 - leanPct}%` }}
                />
              </div>
              {data.latestWeightKg !== null ? (
                <p className="text-[11px] text-muted-foreground">
                  Based on {formatWeightDisplay(data.latestWeightKg, unitSystem)} latest weight.
                </p>
              ) : null}
            </div>
          ) : (
            <p className="text-xs leading-relaxed text-muted-foreground">
              Requires a valid U.S. Navy body-fat % estimate and at least one
              weight reading.
            </p>
          )}
        </article>

        <article className="rounded-2xl border border-border bg-card p-5">
          <div className="mb-3 flex items-center gap-1.5 text-xs font-medium text-muted-foreground">
            <Scale className="h-4 w-4 text-viora-emerald" />
            BMI &amp; Reference Range
          </div>
          {data.bmi !== null ? (
            <div className="space-y-2">
              <div className="flex items-baseline gap-2">
                <span className="font-mono text-3xl font-bold text-foreground">
                  {data.bmi.toFixed(1)}
                </span>
                {data.bmiCategoryLabel ? (
                  <span className="text-xs text-muted-foreground">
                    {data.bmiCategoryLabel}
                  </span>
                ) : null}
              </div>
              {data.healthyWeightRangeKg ? (
                <p className="text-xs text-muted-foreground">
                  Adult 18.5-24.9 BMI range:{" "}
                  <span className="font-mono text-foreground">
                    {formatWeightDisplay(data.healthyWeightRangeKg.minKg, unitSystem)}
                    {" - "}
                    {formatWeightDisplay(data.healthyWeightRangeKg.maxKg, unitSystem)}
                  </span>
                </p>
              ) : null}
            </div>
          ) : (
            <p className="text-xs text-muted-foreground">
              Add height and weight to calculate BMI.
            </p>
          )}
        </article>

        <article className="rounded-2xl border border-border bg-card p-5">
          <div className="mb-3 flex items-center gap-1.5 text-xs font-medium text-muted-foreground">
            <Activity className="h-4 w-4 text-viora-amber" />
            FFMI &amp; Health Ratios
          </div>
          <div className="space-y-2 text-xs">
            <div className="flex items-center justify-between">
              <span className="text-muted-foreground">Normalized FFMI</span>
              <span className="font-mono font-semibold text-foreground">
                {data.ffmi
                  ? `${data.ffmi.normalizedFfmi.toFixed(1)} (raw ${data.ffmi.ffmi.toFixed(1)})`
                  : "--"}
              </span>
            </div>
            <div className="flex items-center justify-between">
              <span className="text-muted-foreground">Waist / Height</span>
              <span className="font-mono font-semibold text-foreground">
                {data.waistToHeightRatio !== null
                  ? data.waistToHeightRatio.toFixed(2)
                  : "--"}
              </span>
            </div>
            {data.waistToHeightRatio !== null ? (
              <p className="text-right text-[11px] text-muted-foreground">
                {getWhtrLabel(data.waistToHeightRatio)}
              </p>
            ) : null}
            <div className="flex items-center justify-between border-t border-border pt-2">
              <span className="text-muted-foreground">Waist / Hip</span>
              <span className="font-mono font-semibold text-foreground">
                {data.waistToHipRatio !== null
                  ? data.waistToHipRatio.toFixed(2)
                  : "--"}
              </span>
            </div>
          </div>
        </article>
      </section>

      {/* Auto-Saving Measurements Form */}
      <section className="rounded-2xl border border-border bg-card p-5 sm:p-6">
        <div className="mb-5 flex flex-wrap items-start justify-between gap-3">
          <div className="space-y-1">
            <div className="flex flex-wrap items-center gap-2.5">
              <h2 ref={recordHeadingRef} className="text-base font-semibold tracking-tight">
                Record Measurements ({lengthUnit})
              </h2>
              <SaveStatus
                status={autoSave.status}
                lastSavedAt={autoSave.lastSavedAt}
                error={autoSave.error}
                pendingHint={autoSave.pendingHint}
                onRetry={() => void autoSave.retry()}
              />
            </div>
            <p className="text-xs text-muted-foreground">
              {activeId
                ? "All edits sync into this session row automatically. Click New entry when starting a different check-in."
                : "Type any valid measurement and it auto-saves to Neon in canonical cm."}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {hasAnySavedSite ? (
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={handlePrefillLatest}
                disabled={isDeleting}
              >
                <Copy className="mr-1.5 h-3.5 w-3.5" />
                Prefill latest
              </Button>
            ) : null}
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={handleNewEntry}
              disabled={isDeleting}
            >
              <RotateCcw className="mr-1.5 h-3.5 w-3.5" />
              {activeId ? "New entry" : "Clear"}
            </Button>
          </div>
        </div>

        <div className="space-y-6">
          <div className="max-w-xs space-y-1">
            <label
              htmlFor="measured-date"
              className="text-xs font-medium text-muted-foreground"
            >
              Date measured
            </label>
            <input
              id="measured-date"
              type="date"
              value={measuredDate}
              max={todayIso}
              onChange={(e) => {
                const next = e.target.value;
                setMeasuredDate(next);
                queueMeasurements(next, values, 200);
              }}
              className="h-10 w-full rounded-lg border border-input bg-background px-3 font-mono text-sm outline-none focus:border-ring focus:ring-2 focus:ring-ring/30"
            />
          </div>

          <div className="space-y-5">
            {GROUPS.map((group) => {
              const fields = MEASUREMENT_FIELDS.filter((f) => f.group === group.key);
              return (
                <div
                  key={group.key}
                  className="rounded-xl border border-border bg-background/40 p-4"
                >
                  <div className="mb-3">
                    <h3 className="text-sm font-semibold text-foreground">
                      {group.title}
                    </h3>
                    <p className="text-[11px] text-muted-foreground">
                      {group.description}
                    </p>
                  </div>
                  <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                    {fields.map((field) => {
                      const latestCm = summaryByKey.get(field.key)?.latestCm ?? null;
                      const placeholder =
                        latestCm !== null
                          ? formatLengthDisplay(latestCm, unitSystem).split(" ")[0]
                          : "--";
                      const err = fieldErrors[field.key];
                      return (
                        <div key={field.key} className="space-y-1">
                          <label
                            htmlFor={field.key}
                            className="flex items-center justify-between text-xs font-medium text-muted-foreground"
                          >
                            <span>
                              {field.label} ({lengthUnit})
                            </span>
                            {latestCm !== null ? (
                              <span className="font-mono text-[10px]">
                                last {formatLengthDisplay(latestCm, unitSystem)}
                              </span>
                            ) : null}
                          </label>
                          <input
                            id={field.key}
                            type="number"
                            step="0.1"
                            inputMode="decimal"
                            value={values[field.key]}
                            onChange={(e) => handleFieldChange(field.key, e.target.value)}
                            placeholder={placeholder}
                            className={`h-10 w-full rounded-lg border bg-background px-3 font-mono text-sm outline-none focus:ring-2 focus:ring-ring/30 ${
                              err
                                ? "border-viora-coral focus:border-viora-coral"
                                : "border-input focus:border-ring"
                            }`}
                          />
                          {err ? (
                            <p className="text-[11px] text-viora-coral">{err}</p>
                          ) : null}
                        </div>
                      );
                    })}
                  </div>
                </div>
              );
            })}
          </div>

          {livePreview ? (
            <div className="rounded-xl border border-viora-emerald/30 bg-viora-emerald/5 p-4 text-xs">
              <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                <span className="font-semibold text-viora-emerald">
                  Live Estimate Preview
                </span>
                {livePreview.usedSavedFallback ? (
                  <span className="text-[11px] text-muted-foreground">
                    Uses saved core values for blank fields
                  </span>
                ) : null}
              </div>
              <div className="flex flex-wrap gap-x-6 gap-y-2 font-mono">
                {livePreview.navyBf !== null ? (
                  <span>
                    <span className="text-muted-foreground">Navy BF: </span>
                    <strong className="text-foreground">
                      {livePreview.navyBf.toFixed(1)}%
                    </strong>
                  </span>
                ) : null}
                {livePreview.comp ? (
                  <>
                    <span>
                      <span className="text-muted-foreground">Lean: </span>
                      <strong className="text-viora-cyan">
                        {formatWeightDisplay(livePreview.comp.leanMassKg, unitSystem)}
                      </strong>
                    </span>
                    <span>
                      <span className="text-muted-foreground">Fat: </span>
                      <strong className="text-viora-amber">
                        {formatWeightDisplay(livePreview.comp.fatMassKg, unitSystem)}
                      </strong>
                    </span>
                  </>
                ) : null}
                {livePreview.whtr !== null ? (
                  <span>
                    <span className="text-muted-foreground">WHtR: </span>
                    <strong className="text-foreground">
                      {livePreview.whtr.toFixed(2)}
                    </strong>
                  </span>
                ) : null}
                {livePreview.whr !== null ? (
                  <span>
                    <span className="text-muted-foreground">WHR: </span>
                    <strong className="text-foreground">
                      {livePreview.whr.toFixed(2)}
                    </strong>
                  </span>
                ) : null}
              </div>
            </div>
          ) : null}

          <StatusBanner feedback={feedback} />
        </div>
      </section>

      {/* Latest By Site Grid & Bilateral Symmetry */}
      <section className="rounded-2xl border border-border bg-card p-5 sm:p-6">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-base font-semibold tracking-tight">
              Latest Site Readings &amp; Deltas
            </h2>
            <p className="text-xs text-muted-foreground">
              Compares each site&apos;s most recent reading against the previous
              entry for that site.
            </p>
          </div>
        </div>

        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {data.latestByField.map((site) => (
            <div
              key={site.key}
              className="rounded-xl border border-border bg-background/40 p-3.5"
            >
              <div className="mb-1.5 flex items-center justify-between gap-2 text-xs">
                <span className="font-medium text-muted-foreground">
                  {site.label}
                </span>
                {site.latestDate ? (
                  <span className="font-mono text-[10px] text-muted-foreground">
                    {formatShortDateLabel(site.latestDate)}
                  </span>
                ) : null}
              </div>
              <div className="flex items-baseline justify-between gap-2">
                <span className="font-mono text-lg font-bold text-foreground">
                  {site.latestCm !== null
                    ? formatLengthDisplay(site.latestCm, unitSystem)
                    : "--"}
                </span>
                {site.deltaCm !== null ? (
                  <span className="rounded bg-muted px-1.5 py-0.5 font-mono text-[11px] text-foreground">
                    {formatLengthDeltaDisplay(site.deltaCm, unitSystem)}
                  </span>
                ) : null}
              </div>
            </div>
          ))}
        </div>

        {symmetryItems.length > 0 ? (
          <div className="mt-4 border-t border-border pt-4">
            <h3 className="mb-2.5 text-xs font-semibold uppercase tracking-wider text-muted-foreground">
              Left / Right Symmetry Check
            </h3>
            <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
              {symmetryItems.map((item) => {
                const balanced = Math.abs(item.diffCm) < 0.5;
                return (
                  <div
                    key={item.label}
                    className="flex items-center justify-between rounded-lg border border-border/70 bg-background/30 px-3 py-2 text-xs"
                  >
                    <span className="text-muted-foreground">{item.label}</span>
                    <span
                      className={`font-mono font-medium ${
                        balanced ? "text-viora-emerald" : "text-viora-amber"
                      }`}
                    >
                      {Math.abs(item.diffCm) < 0.05
                        ? "Even"
                        : `${formatLengthDeltaDisplay(item.diffCm, unitSystem)} L-R`}
                    </span>
                  </div>
                );
              })}
            </div>
          </div>
        ) : null}
      </section>

      {/* Measurement History */}
      <section className="rounded-2xl border border-border bg-card p-5 sm:p-6">
        <div className="mb-4 flex items-center justify-between gap-2">
          <h2 className="text-base font-semibold tracking-tight">
            Measurement History
          </h2>
          <span className="font-mono text-xs text-muted-foreground">
            {data.history.length} entr{data.history.length === 1 ? "y" : "ies"}
          </span>
        </div>

        {data.history.length === 0 ? (
          <p className="text-sm text-muted-foreground">
            No measurement logs saved yet. Record your first check-in above.
          </p>
        ) : (
          <ul className="space-y-2.5">
            {data.history.map((entry) => {
              const chips = getEntryMetrics(entry);
              return (
                <li
                  key={entry.id}
                  className={`flex flex-wrap items-start justify-between gap-3 rounded-xl border p-3.5 ${
                    entry.id === activeId
                      ? "border-viora-emerald/40 bg-viora-emerald/10"
                      : "border-border bg-background/40"
                  }`}
                >
                  <div className="min-w-0 flex-1 space-y-2">
                    <div className="flex items-center gap-2">
                      <span className="font-mono text-xs font-semibold text-foreground">
                        {formatShortDateLabel(entry.measuredDate)}
                      </span>
                      <span className="font-mono text-[11px] text-muted-foreground">
                        ({entry.measuredDate})
                      </span>
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      {chips.map((chip) => (
                        <span
                          key={`${entry.id}-${chip.label}`}
                          className="rounded-md border border-border bg-card px-2 py-0.5 font-mono text-[11px] text-foreground"
                        >
                          <span className="text-muted-foreground">
                            {chip.label}:{" "}
                          </span>
                          {formatLengthDisplay(chip.cm, unitSystem)}
                        </span>
                      ))}
                    </div>
                  </div>

                  <div className="flex shrink-0 items-center gap-1.5">
  <button
    type="button"
    onClick={() => handleEditEntry(entry)}
    disabled={isDeleting}
    aria-label={`Edit or add measurements for ${formatShortDateLabel(entry.measuredDate)}`}
    className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1.5 text-xs font-medium transition-colors disabled:opacity-50 ${
      entry.id === activeId
        ? "border-viora-emerald/50 bg-viora-emerald/15 text-viora-emerald"
        : "border-border bg-background text-muted-foreground hover:text-foreground"
    }`}
  >
    <Pencil className="h-3.5 w-3.5" />
    <span>{entry.id === activeId ? "Editing" : "Edit / add"}</span>
  </button>
  <button
                    type="button"
                    onClick={() => handleDelete(entry.id)}
                    disabled={isDeleting && deletingId === entry.id}
                    aria-label={`Delete measurement entry from ${formatShortDateLabel(entry.measuredDate)}`}
                    className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-viora-coral/15 hover:text-viora-coral disabled:opacity-50"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
</div>
                </li>
              );
            })}
          </ul>
        )}
      </section>
    </div>
  );
}
