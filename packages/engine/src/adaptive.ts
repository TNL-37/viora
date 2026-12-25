import {
  CALORIE_BAND_HALF_WIDTH,
  MIN_CALORIE_RANGE_FLOOR,
  computeCalorieTarget,
  computeMacroTargets,
  getSafetyFloorKcal,
  type MacroTargetsResult,
} from "./energy";
import {
  computeWeightSlope,
  computeWeightTrend,
  filterSamplesInWindow,
  type WeightSample,
} from "./smoothing";
import type { BiologicalSex, GoalType } from "./types";
import {
  KCAL_PER_KG,
  MS_PER_DAY,
  clamp,
  parseIsoDateKey,
  roundTo,
  toIsoDateKey,
} from "./units";

export interface CalorieSample {
  /** UTC calendar date key formatted as YYYY-MM-DD (daily total intake) */
  date: string;
  calories: number;
}

export type AdaptiveConfidenceTier = "NONE" | "LOW" | "MEDIUM" | "HIGH";

export interface CalorieNormalizationOptions {
  /** Drop partial/incomplete daily totals below this threshold. Default: 500 */
  minValidCalories?: number;
  /** Drop implausible typo entries above this threshold. Default: 15000 */
  maxValidCalories?: number;
}

export interface AdaptiveTdeeInput {
  weightSamples: readonly WeightSample[];
  calorieSamples: readonly CalorieSample[];
  /** Static baseline TDEE (kcal/day) used as the prior anchor */
  baselineTdee: number;
  sex: BiologicalSex;
  goal: GoalType;
  weeklyRateKg: number | null | undefined;
  isMinor: boolean;
  /** Optional current target used to limit sudden step changes per check-in */
  currentTargetCalories?: number | null;
  /** Inclusive UTC end date (YYYY-MM-DD). Defaults to latest valid sample date */
  endDate?: string;
  /** Lookback window length in calendar days. Default: 28 */
  windowDays?: number;
  /** Minimum valid weigh-in days in window to enable adaptation. Default: 4 */
  minWeightDays?: number;
  /** Minimum valid calorie days in window to enable adaptation. Default: 7 */
  minCalorieDays?: number;
  /** Minimum span (days) between first and last window weigh-in. Default: 7 */
  minSpanDays?: number;
  /** EWMA smoothing factor passed to computeWeightTrend. Default: 0.1 */
  alpha?: number;
  /** Short-window jump flagged/clamped as water-weight outlier (kg). Default: 2.0 */
  outlierThresholdKg?: number;
  /** Max allowed shift from currentTargetCalories per cycle (kcal/day). Default: 150 */
  maxStepAdjustmentKcal?: number;
  /** Minimum valid daily calorie total included in mean intake. Default: 500 */
  minValidCalories?: number;
  /** Maximum valid daily calorie total included in mean intake. Default: 15000 */
  maxValidCalories?: number;
}

export interface AdaptiveTdeeResult {
  baselineTdee: number;
  observedTdee: number | null;
  estimatedTdee: number;
  adaptiveWeight: number;
  confidence: number;
  confidenceTier: AdaptiveConfidenceTier;
  windowDays: number;
  windowStartDate: string | null;
  windowEndDate: string | null;
  weightDayCount: number;
  calorieDayCount: number;
  spanDays: number;
  latestTrendWeightKg: number | null;
  avgDailyCalories: number | null;
  slopeKgPerWeek: number | null;
  recommendedCalories: number;
  calorieMin: number;
  calorieMax: number;
  dailyDelta: number;
  wasObservedTdeeClamped: boolean;
  wasClampedToFloor: boolean;
  wasStepClamped: boolean;
  safetyNote: string | null;
  macros: MacroTargetsResult | null;
  notes: string[];
}

/**
 * Filters invalid dates/entries, averages duplicate daily calorie totals on
 * the same UTC date, and returns samples sorted ascending by date.
 */
export function normalizeCalorieSamples(
  samples: readonly CalorieSample[],
  options: CalorieNormalizationOptions = {},
): CalorieSample[] {
  const minValidCalories = options.minValidCalories ?? 500;
  const maxValidCalories = options.maxValidCalories ?? 15000;
  const buckets = new Map<string, { sum: number; count: number }>();

  for (const sample of samples) {
    if (
      !Number.isFinite(sample.calories) ||
      sample.calories < minValidCalories ||
      sample.calories > maxValidCalories
    ) {
      continue;
    }
    const trimmedDate = sample.date.trim();
    if (!parseIsoDateKey(trimmedDate)) continue;
    const current = buckets.get(trimmedDate);
    if (current) {
      current.sum += sample.calories;
      current.count += 1;
    } else {
      buckets.set(trimmedDate, { sum: sample.calories, count: 1 });
    }
  }

  return Array.from(buckets.entries())
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([date, agg]) => ({
      date,
      calories: roundTo(agg.sum / agg.count, 1),
    }));
}

function getConfidenceTier(confidence: number): AdaptiveConfidenceTier {
  if (confidence >= 0.8) return "HIGH";
  if (confidence >= 0.5) return "MEDIUM";
  if (confidence > 0) return "LOW";
  return "NONE";
}

function resolveEndDate(
  explicitEndDate: string | undefined,
  weights: readonly WeightSample[],
  calories: readonly CalorieSample[],
): string | null {
  if (explicitEndDate && parseIsoDateKey(explicitEndDate.trim())) {
    return explicitEndDate.trim();
  }
  const latestWeight = weights[weights.length - 1]?.date ?? null;
  const latestCalorie = calories[calories.length - 1]?.date ?? null;
  if (latestWeight && latestCalorie) {
    return latestWeight.localeCompare(latestCalorie) >= 0
      ? latestWeight
      : latestCalorie;
  }
  return latestWeight ?? latestCalorie;
}

/**
 * Estimates adaptive TDEE from EWMA-smoothed weight trend slope and average
 * logged daily intake, Bayesian-blended against baselineTdee with safety
 * floors, under-18 maintenance protection, and optional step clamping.
 */
export function estimateAdaptiveTdee(
  input: AdaptiveTdeeInput,
): AdaptiveTdeeResult | null {
  if (!Number.isFinite(input.baselineTdee) || input.baselineTdee <= 0) {
    return null;
  }

  const baselineTdee = Math.round(input.baselineTdee);
  const windowDays = Math.round(clamp(input.windowDays ?? 28, 7, 90));
  const minWeightDays = Math.max(2, Math.floor(input.minWeightDays ?? 4));
  const minCalorieDays = Math.max(1, Math.floor(input.minCalorieDays ?? 7));
  const minSpanDays = Math.max(1, Math.floor(input.minSpanDays ?? 7));
  const maxStepAdjustmentKcal = Math.max(
    50,
    Math.round(input.maxStepAdjustmentKcal ?? 150),
  );

  // Smooth over full weight history first so the window start benefits from prior context.
  const trendHistory = computeWeightTrend(input.weightSamples, {
    alpha: input.alpha ?? 0.1,
    outlierThresholdKg: input.outlierThresholdKg ?? 2.0,
    clampOutliers: true,
  });
  const trendSamples: WeightSample[] = trendHistory.map((p) => ({
    date: p.date,
    weightKg: p.trendWeightKg,
  }));
  const calorieHistory = normalizeCalorieSamples(input.calorieSamples, {
    minValidCalories: input.minValidCalories,
    maxValidCalories: input.maxValidCalories,
  });

  const endDateIso = resolveEndDate(input.endDate, trendSamples, calorieHistory);
  const endDateObj = endDateIso ? parseIsoDateKey(endDateIso) : null;
  const windowStartDate =
    endDateObj !== null
      ? toIsoDateKey(new Date(endDateObj.getTime() - (windowDays - 1) * MS_PER_DAY))
      : null;

  const windowWeights =
    endDateIso !== null
      ? filterSamplesInWindow(trendSamples, endDateIso, windowDays)
      : [];
  const windowCalories =
    endDateIso !== null
      ? filterSamplesInWindow(calorieHistory, endDateIso, windowDays)
      : [];

  const slope = computeWeightSlope(windowWeights, { minPoints: 2 });
  const spanDays = slope?.spanDays ?? 0;
  const latestTrendWeightKg =
    windowWeights[windowWeights.length - 1]?.weightKg ??
    trendSamples[trendSamples.length - 1]?.weightKg ??
    null;

  const avgDailyCalories =
    windowCalories.length > 0
      ? roundTo(
          windowCalories.reduce((sum, row) => sum + row.calories, 0) /
            windowCalories.length,
          1,
        )
      : null;

  const notes: string[] = [];
  const hasEnoughWeights = windowWeights.length >= minWeightDays;
  const hasEnoughCalories = windowCalories.length >= minCalorieDays;
  const hasEnoughSpan = spanDays >= minSpanDays;

  if (!hasEnoughWeights) {
    notes.push(
      `Need at least ${minWeightDays} weigh-in days in the ${windowDays}-day window (${windowWeights.length} logged).`,
    );
  }
  if (!hasEnoughCalories) {
    notes.push(
      `Need at least ${minCalorieDays} calorie-logged days in the ${windowDays}-day window (${windowCalories.length} logged).`,
    );
  }
  if (hasEnoughWeights && !hasEnoughSpan) {
    notes.push(
      `Need weigh-ins spanning at least ${minSpanDays} days (${spanDays} days currently).`,
    );
  }

  let observedTdee: number | null = null;
  let estimatedTdee = baselineTdee;
  let adaptiveWeight = 0;
  let confidence = 0;
  let confidenceTier: AdaptiveConfidenceTier = "NONE";
  let wasObservedTdeeClamped = false;

  if (
    hasEnoughWeights &&
    hasEnoughCalories &&
    hasEnoughSpan &&
    slope !== null &&
    avgDailyCalories !== null
  ) {
    const rawObserved = avgDailyCalories - slope.slopeKgPerDay * KCAL_PER_KG;
    const minPlausible = Math.max(900, Math.round(baselineTdee * 0.5));
    const maxPlausible = Math.round(baselineTdee * 1.75);
    const clampedObserved = clamp(rawObserved, minPlausible, maxPlausible);
    wasObservedTdeeClamped = Math.abs(clampedObserved - rawObserved) > 0.5;
    if (wasObservedTdeeClamped) {
      notes.push(
        `Observed TDEE clamped to plausible range (${minPlausible}-${maxPlausible} kcal/day).`,
      );
    }
    observedTdee = Math.round(clampedObserved);

    const weightFactor = clamp(windowWeights.length / 14, 0, 1);
    const calorieFactor = clamp(windowCalories.length / 18, 0, 1);
    const spanFactor = clamp(spanDays / 21, 0, 1);
    confidence = roundTo(
      0.35 * weightFactor + 0.4 * calorieFactor + 0.25 * spanFactor,
      2,
    );
    confidenceTier = getConfidenceTier(confidence);
    adaptiveWeight = confidence;
    estimatedTdee = Math.round(
      baselineTdee * (1 - adaptiveWeight) + observedTdee * adaptiveWeight,
    );
  }

  const ideal = computeCalorieTarget({
    tdee: estimatedTdee,
    sex: input.sex,
    goal: input.goal,
    weeklyRateKg: input.weeklyRateKg,
    isMinor: input.isMinor,
  });

  let recommendedCalories = ideal.targetCalories;
  let wasClampedToFloor = ideal.wasClampedToFloor;
  let wasStepClamped = false;
  let safetyNote = ideal.safetyNote;

  const currentTarget =
    input.currentTargetCalories &&
    Number.isFinite(input.currentTargetCalories) &&
    input.currentTargetCalories > 0
      ? Math.round(input.currentTargetCalories / 10) * 10
      : null;

  if (
    currentTarget !== null &&
    !(input.isMinor && input.goal === "CUT")
  ) {
    const requestedShift = ideal.targetCalories - currentTarget;
    if (Math.abs(requestedShift) > maxStepAdjustmentKcal) {
      const clampedShift = clamp(
        requestedShift,
        -maxStepAdjustmentKcal,
        maxStepAdjustmentKcal,
      );
      recommendedCalories = Math.round((currentTarget + clampedShift) / 10) * 10;
      wasStepClamped = true;
      notes.push(
        `Target adjustment limited to \u00b1${maxStepAdjustmentKcal} kcal/day from prior target.`,
      );
    }
    if (!input.isMinor) {
      const floor = getSafetyFloorKcal(input.sex);
      if (recommendedCalories < floor) {
        recommendedCalories = floor;
        wasClampedToFloor = true;
        safetyNote = `Clamped to the ${floor} kcal/day safety floor for your selected rate.`;
      }
    }
  }

  const calorieMin = Math.max(
    MIN_CALORIE_RANGE_FLOOR,
    recommendedCalories - CALORIE_BAND_HALF_WIDTH,
  );
  const calorieMax = recommendedCalories + CALORIE_BAND_HALF_WIDTH;
  const dailyDelta = recommendedCalories - estimatedTdee;

  const macros =
    latestTrendWeightKg !== null
      ? computeMacroTargets({
          weightKg: latestTrendWeightKg,
          targetCalories: recommendedCalories,
          goal: input.goal,
        })
      : null;

  return {
    baselineTdee,
    observedTdee,
    estimatedTdee,
    adaptiveWeight,
    confidence,
    confidenceTier,
    windowDays,
    windowStartDate,
    windowEndDate: endDateIso,
    weightDayCount: windowWeights.length,
    calorieDayCount: windowCalories.length,
    spanDays,
    latestTrendWeightKg,
    avgDailyCalories,
    slopeKgPerWeek: slope?.slopeKgPerWeek ?? null,
    recommendedCalories,
    calorieMin,
    calorieMax,
    dailyDelta,
    wasObservedTdeeClamped,
    wasClampedToFloor,
    wasStepClamped,
    safetyNote,
    macros,
    notes,
  };
}
