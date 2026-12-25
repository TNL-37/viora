import { filterSamplesInWindow } from "./smoothing";
import {
  MS_PER_DAY,
  clamp,
  parseIsoDateKey,
  roundTo,
  toIsoDateKey,
} from "./units";

export interface SleepSample {
  /** UTC calendar date key formatted as YYYY-MM-DD */
  date: string;
  hours: number;
  /** Optional subjective sleep quality rating on a 1-5 scale */
  quality?: number | null;
}

export interface WaterSample {
  /** UTC calendar date key formatted as YYYY-MM-DD */
  date: string;
  ml: number;
}

export interface WindowOptions {
  /** Inclusive UTC end date (YYYY-MM-DD). Defaults to latest valid sample date */
  endDate?: string;
  /** Lookback window length in calendar days. Default: 7 */
  windowDays?: number;
}

export interface SleepDebtResult {
  targetSleepHours: number;
  windowDays: number;
  windowStartDate: string;
  windowEndDate: string;
  loggedDays: number;
  daysMetTarget: number;
  avgSleepHours: number;
  avgSleepQuality: number | null;
  sleepDebtHours: number;
  netSleepBalanceHours: number;
}

export interface HydrationAdherenceResult {
  targetWaterMl: number;
  windowDays: number;
  windowStartDate: string;
  windowEndDate: string;
  loggedDays: number;
  daysMetTarget: number;
  avgDailyMl: number;
  avgCompletionPct: number;
  avgAdherenceRatio: number;
}

export interface ReadinessInput {
  sleepHours?: number | null;
  /** 1 (poor) to 5 (restorative) */
  sleepQuality?: number | null;
  /** 1 (fresh / no soreness) to 5 (very sore) */
  soreness?: number | null;
  /** 1 (calm / low stress) to 5 (high stress) */
  stress?: number | null;
  waterMl?: number | null;
  /** 1 (drained) to 5 (energized) */
  energy?: number | null;
  /** Target sleep hours per night. Default: 8 */
  targetSleepHours?: number;
  /** Target hydration per day (ml). Default: 2500 */
  targetWaterMl?: number;
  /** Optional accumulated sleep debt hours to penalize readiness (max -20) */
  sleepDebtHours?: number | null;
}

export type ReadinessTier = "PEAK" | "GOOD" | "MODERATE" | "LOW";
export type TrainingRecommendation =
  | "PUSH"
  | "NORMAL"
  | "REDUCE_VOLUME"
  | "RECOVERY";

export interface ReadinessResult {
  score: number;
  tier: ReadinessTier;
  recommendation: TrainingRecommendation;
  summary: string;
  sleepDebtPenalty: number;
  availableComponents: string[];
  componentScores: {
    sleepDuration: number | null;
    sleepQuality: number | null;
    soreness: number | null;
    stress: number | null;
    hydration: number | null;
    energy: number | null;
  };
}

/**
 * Normalizes sleep logs by summing split sleep/naps on the same UTC date
 * (capped at 24h), averaging valid 1-5 quality ratings, and sorting ascending.
 */
export function normalizeSleepSamples(
  samples: readonly SleepSample[],
): SleepSample[] {
  const buckets = new Map<
    string,
    { hours: number; qualitySum: number; qualityCount: number }
  >();

  for (const sample of samples) {
    if (
      !Number.isFinite(sample.hours) ||
      sample.hours <= 0 ||
      sample.hours > 24
    ) {
      continue;
    }
    const trimmedDate = sample.date.trim();
    if (!parseIsoDateKey(trimmedDate)) continue;

    const hasValidQuality =
      sample.quality !== null &&
      sample.quality !== undefined &&
      Number.isFinite(sample.quality) &&
      sample.quality >= 1 &&
      sample.quality <= 5;

    const current = buckets.get(trimmedDate);
    if (current) {
      current.hours = Math.min(24, current.hours + sample.hours);
      if (hasValidQuality && sample.quality !== null && sample.quality !== undefined) {
        current.qualitySum += sample.quality;
        current.qualityCount += 1;
      }
    } else {
      buckets.set(trimmedDate, {
        hours: sample.hours,
        qualitySum:
          hasValidQuality && sample.quality !== null && sample.quality !== undefined
            ? sample.quality
            : 0,
        qualityCount: hasValidQuality ? 1 : 0,
      });
    }
  }

  return Array.from(buckets.entries())
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([date, agg]) => ({
      date,
      hours: roundTo(agg.hours, 2),
      quality:
        agg.qualityCount > 0 ? roundTo(agg.qualitySum / agg.qualityCount, 2) : null,
    }));
}

/**
 * Normalizes water logs by summing multiple entries on the same UTC date and
 * sorting ascending.
 */
export function normalizeWaterSamples(
  samples: readonly WaterSample[],
): WaterSample[] {
  const buckets = new Map<string, number>();

  for (const sample of samples) {
    if (
      !Number.isFinite(sample.ml) ||
      sample.ml <= 0 ||
      sample.ml > 20_000
    ) {
      continue;
    }
    const trimmedDate = sample.date.trim();
    if (!parseIsoDateKey(trimmedDate)) continue;
    buckets.set(trimmedDate, (buckets.get(trimmedDate) ?? 0) + sample.ml);
  }

  return Array.from(buckets.entries())
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([date, totalMl]) => ({
      date,
      ml: Math.round(totalMl),
    }));
}

function resolveWindowEnd(
  explicitEndDate: string | undefined,
  normalized: readonly { date: string }[],
): string | null {
  if (explicitEndDate && parseIsoDateKey(explicitEndDate.trim())) {
    return explicitEndDate.trim();
  }
  return normalized[normalized.length - 1]?.date ?? null;
}

export function computeSleepDebt(
  samples: readonly SleepSample[],
  targetSleepHours = 8,
  options: WindowOptions = {},
): SleepDebtResult | null {
  if (
    !Number.isFinite(targetSleepHours) ||
    targetSleepHours <= 0 ||
    targetSleepHours > 16
  ) {
    return null;
  }

  const normalized = normalizeSleepSamples(samples);
  const endDateIso = resolveWindowEnd(options.endDate, normalized);
  if (!endDateIso) return null;

  const endDateObj = parseIsoDateKey(endDateIso);
  if (!endDateObj) return null;

  const windowDays = Math.round(clamp(options.windowDays ?? 7, 1, 90));
  const windowRows = filterSamplesInWindow(normalized, endDateIso, windowDays);
  if (windowRows.length === 0) return null;

  const windowStartDate = toIsoDateKey(
    new Date(endDateObj.getTime() - (windowDays - 1) * MS_PER_DAY),
  );

  let hoursSum = 0;
  let deficitSum = 0;
  let netSum = 0;
  let daysMetTarget = 0;
  let qualitySum = 0;
  let qualityCount = 0;

  for (const row of windowRows) {
    hoursSum += row.hours;
    const diff = row.hours - targetSleepHours;
    netSum += diff;
    if (diff < 0) {
      deficitSum += -diff;
    } else {
      daysMetTarget += 1;
    }
    if (row.quality !== null && row.quality !== undefined) {
      qualitySum += row.quality;
      qualityCount += 1;
    }
  }

  return {
    targetSleepHours: roundTo(targetSleepHours, 1),
    windowDays,
    windowStartDate,
    windowEndDate: endDateIso,
    loggedDays: windowRows.length,
    daysMetTarget,
    avgSleepHours: roundTo(hoursSum / windowRows.length, 2),
    avgSleepQuality:
      qualityCount > 0 ? roundTo(qualitySum / qualityCount, 2) : null,
    sleepDebtHours: roundTo(deficitSum, 1),
    netSleepBalanceHours: roundTo(netSum, 1),
  };
}

export function computeHydrationAdherence(
  samples: readonly WaterSample[],
  targetWaterMl: number,
  options: WindowOptions = {},
): HydrationAdherenceResult | null {
  if (!Number.isFinite(targetWaterMl) || targetWaterMl <= 0) {
    return null;
  }

  const normalized = normalizeWaterSamples(samples);
  const endDateIso = resolveWindowEnd(options.endDate, normalized);
  if (!endDateIso) return null;

  const endDateObj = parseIsoDateKey(endDateIso);
  if (!endDateObj) return null;

  const windowDays = Math.round(clamp(options.windowDays ?? 7, 1, 90));
  const windowRows = filterSamplesInWindow(normalized, endDateIso, windowDays);
  if (windowRows.length === 0) return null;

  const windowStartDate = toIsoDateKey(
    new Date(endDateObj.getTime() - (windowDays - 1) * MS_PER_DAY),
  );

  let totalMl = 0;
  let daysMetTarget = 0;
  for (const row of windowRows) {
    totalMl += row.ml;
    if (row.ml >= targetWaterMl) {
      daysMetTarget += 1;
    }
  }

  const avgDailyMl = Math.round(totalMl / windowRows.length);
  return {
    targetWaterMl: Math.round(targetWaterMl),
    windowDays,
    windowStartDate,
    windowEndDate: endDateIso,
    loggedDays: windowRows.length,
    daysMetTarget,
    avgDailyMl,
    avgCompletionPct: roundTo((avgDailyMl / targetWaterMl) * 100, 1),
    avgAdherenceRatio: roundTo(clamp(avgDailyMl / targetWaterMl, 0, 1), 2),
  };
}

function scoreRatingAscending(value: number | null | undefined): number | null {
  if (
    value === null ||
    value === undefined ||
    !Number.isFinite(value) ||
    value < 1 ||
    value > 5
  ) {
    return null;
  }
  return roundTo(((value - 1) / 4) * 100, 1);
}

function scoreRatingInverted(value: number | null | undefined): number | null {
  if (
    value === null ||
    value === undefined ||
    !Number.isFinite(value) ||
    value < 1 ||
    value > 5
  ) {
    return null;
  }
  return roundTo(((5 - value) / 4) * 100, 1);
}

/**
 * Computes a weighted 0-100 readiness score from any available daily check-in
 * signals and maps it to a training-load recommendation.
 */
export function computeReadinessScore(
  input: ReadinessInput,
): ReadinessResult | null {
  const targetSleepHours =
    input.targetSleepHours &&
    Number.isFinite(input.targetSleepHours) &&
    input.targetSleepHours > 0
      ? input.targetSleepHours
      : 8;
  const targetWaterMl =
    input.targetWaterMl &&
    Number.isFinite(input.targetWaterMl) &&
    input.targetWaterMl > 0
      ? input.targetWaterMl
      : 2500;

  let sleepDuration: number | null = null;
  if (
    input.sleepHours !== null &&
    input.sleepHours !== undefined &&
    Number.isFinite(input.sleepHours) &&
    input.sleepHours > 0 &&
    input.sleepHours <= 24
  ) {
    if (input.sleepHours >= targetSleepHours) {
      sleepDuration = 100;
    } else {
      const floorHours = Math.min(3, targetSleepHours - 1);
      sleepDuration = roundTo(
        clamp(
          (input.sleepHours - floorHours) / (targetSleepHours - floorHours),
          0,
          1,
        ) * 100,
        1,
      );
    }
  }

  const sleepQuality = scoreRatingAscending(input.sleepQuality);
  const soreness = scoreRatingInverted(input.soreness);
  const stress = scoreRatingInverted(input.stress);
  const energy = scoreRatingAscending(input.energy);

  let hydration: number | null = null;
  if (
    input.waterMl !== null &&
    input.waterMl !== undefined &&
    Number.isFinite(input.waterMl) &&
    input.waterMl >= 0
  ) {
    hydration = roundTo(clamp(input.waterMl / targetWaterMl, 0, 1) * 100, 1);
  }

  const weightedEntries: Array<{ key: string; weight: number; value: number }> = [];
  if (sleepDuration !== null) {
    weightedEntries.push({ key: "sleepDuration", weight: 0.35, value: sleepDuration });
  }
  if (sleepQuality !== null) {
    weightedEntries.push({ key: "sleepQuality", weight: 0.15, value: sleepQuality });
  }
  if (soreness !== null) {
    weightedEntries.push({ key: "soreness", weight: 0.15, value: soreness });
  }
  if (stress !== null) {
    weightedEntries.push({ key: "stress", weight: 0.15, value: stress });
  }
  if (hydration !== null) {
    weightedEntries.push({ key: "hydration", weight: 0.1, value: hydration });
  }
  if (energy !== null) {
    weightedEntries.push({ key: "energy", weight: 0.1, value: energy });
  }

  if (weightedEntries.length === 0) return null;

  let weightedSum = 0;
  let totalWeight = 0;
  for (const entry of weightedEntries) {
    weightedSum += entry.value * entry.weight;
    totalWeight += entry.weight;
  }

  const sleepDebtPenalty =
    input.sleepDebtHours !== null &&
    input.sleepDebtHours !== undefined &&
    Number.isFinite(input.sleepDebtHours) &&
    input.sleepDebtHours > 0
      ? Math.min(20, roundTo(input.sleepDebtHours * 2, 1))
      : 0;

  const rawScore = weightedSum / totalWeight - sleepDebtPenalty;
  const score = Math.round(clamp(rawScore, 0, 100));

  let tier: ReadinessTier;
  let recommendation: TrainingRecommendation;
  let summary: string;

  if (score >= 80) {
    tier = "PEAK";
    recommendation = "PUSH";
    summary = "Well recovered\u2014good day for progressive overload or higher-intensity sets.";
  } else if (score >= 65) {
    tier = "GOOD";
    recommendation = "NORMAL";
    summary = "Solid recovery\u2014stick to your planned training volume and loads.";
  } else if (score >= 45) {
    tier = "MODERATE";
    recommendation = "REDUCE_VOLUME";
    summary = "Moderate fatigue\u2014trim 1-2 working sets or keep 2-3 reps in reserve.";
  } else {
    tier = "LOW";
    recommendation = "RECOVERY";
    summary = "Low readiness\u2014prioritize sleep, hydration, mobility, or an easy walk today.";
  }

  return {
    score,
    tier,
    recommendation,
    summary,
    sleepDebtPenalty,
    availableComponents: weightedEntries.map((e) => e.key),
    componentScores: {
      sleepDuration,
      sleepQuality,
      soreness,
      stress,
      hydration,
      energy,
    },
  };
}
