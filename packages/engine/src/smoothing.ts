import { clamp, daysBetweenIsoDates, parseIsoDateKey, roundTo } from "./units";

export interface WeightSample {
  /** UTC calendar date key formatted as YYYY-MM-DD */
  date: string;
  weightKg: number;
}

export interface WeightTrendOptions {
  /** Daily EWMA smoothing factor in (0, 1]. Default: 0.1 */
  alpha?: number;
  /** Short-window jump from prior trend flagged as outlier (kg). Default: 2.0 */
  outlierThresholdKg?: number;
  /** Maximum gap (days) where sudden jumps are flagged as outliers. Default: 3 */
  outlierMaxGapDays?: number;
  /** Clamp outlier residual contribution when updating trend. Default: true */
  clampOutliers?: boolean;
}

export interface SmoothedWeightPoint {
  date: string;
  rawWeightKg: number;
  trendWeightKg: number;
  deltaFromTrendKg: number;
  isOutlier: boolean;
  daysSincePrev: number | null;
}

export interface WeightSlopeOptions {
  /** Minimum number of valid samples required for regression. Default: 2 */
  minPoints?: number;
}

export interface WeightSlopeResult {
  slopeKgPerDay: number;
  slopeKgPerWeek: number;
  interceptKg: number;
  rSquared: number;
  sampleCount: number;
  spanDays: number;
  startDate: string;
  endDate: string;
}

/**
 * Drops invalid dates/weights, averages duplicate entries on the same UTC date,
 * and returns samples sorted ascending by date.
 */
export function normalizeWeightSamples(
  samples: readonly WeightSample[],
): WeightSample[] {
  const buckets = new Map<string, { sum: number; count: number }>();

  for (const sample of samples) {
    if (!Number.isFinite(sample.weightKg) || sample.weightKg <= 0) continue;
    const trimmedDate = sample.date.trim();
    if (!parseIsoDateKey(trimmedDate)) continue;
    const current = buckets.get(trimmedDate);
    if (current) {
      current.sum += sample.weightKg;
      current.count += 1;
    } else {
      buckets.set(trimmedDate, { sum: sample.weightKg, count: 1 });
    }
  }

  return Array.from(buckets.entries())
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([date, agg]) => ({
      date,
      weightKg: roundTo(agg.sum / agg.count, 3),
    }));
}

/**
 * Computes gap-aware EWMA trend weights using alpha_eff = 1 - (1 - alpha)^gapDays.
 */
export function computeWeightTrend(
  samples: readonly WeightSample[],
  options: WeightTrendOptions = {},
): SmoothedWeightPoint[] {
  const normalized = normalizeWeightSamples(samples);
  if (normalized.length === 0) return [];

  const alpha = clamp(options.alpha ?? 0.1, 0.01, 1);
  const outlierThresholdKg = Math.max(0.1, options.outlierThresholdKg ?? 2.0);
  const outlierMaxGapDays = Math.max(1, options.outlierMaxGapDays ?? 3);
  const clampOutliers = options.clampOutliers ?? true;

  const result: SmoothedWeightPoint[] = [];
  let prevDate: string | null = null;
  let trend = 0;

  for (const sample of normalized) {
    if (prevDate === null) {
      trend = sample.weightKg;
      prevDate = sample.date;
      result.push({
        date: sample.date,
        rawWeightKg: sample.weightKg,
        trendWeightKg: roundTo(trend, 2),
        deltaFromTrendKg: 0,
        isOutlier: false,
        daysSincePrev: null,
      });
      continue;
    }

    const rawGap = daysBetweenIsoDates(prevDate, sample.date);
    const gapDays = rawGap !== null && rawGap > 0 ? rawGap : 1;
    const alphaEff = 1 - (1 - alpha) ** gapDays;
    const residual = sample.weightKg - trend;
    const isOutlier =
      gapDays <= outlierMaxGapDays && Math.abs(residual) > outlierThresholdKg;

    const effectiveResidual =
      isOutlier && clampOutliers
        ? clamp(residual, -outlierThresholdKg, outlierThresholdKg)
        : residual;

    trend += alphaEff * effectiveResidual;
    prevDate = sample.date;

    result.push({
      date: sample.date,
      rawWeightKg: sample.weightKg,
      trendWeightKg: roundTo(trend, 2),
      deltaFromTrendKg: roundTo(sample.weightKg - trend, 2),
      isOutlier,
      daysSincePrev: gapDays,
    });
  }

  return result;
}

export function detectWeightOutliers(
  samples: readonly WeightSample[],
  options: WeightTrendOptions = {},
): SmoothedWeightPoint[] {
  return computeWeightTrend(samples, options).filter((p) => p.isOutlier);
}

/**
 * Fits an ordinary least-squares line over UTC day offsets relative to the
 * earliest valid sample. Accepts raw or trend weights.
 */
export function computeWeightSlope(
  samples: readonly WeightSample[],
  options: WeightSlopeOptions = {},
): WeightSlopeResult | null {
  const minPoints = Math.max(2, options.minPoints ?? 2);
  const normalized = normalizeWeightSamples(samples);
  if (normalized.length < minPoints) return null;

  const first = normalized[0];
  const last = normalized[normalized.length - 1];
  if (!first || !last) return null;

  const points: Array<{ x: number; y: number }> = [];
  for (const sample of normalized) {
    const x = daysBetweenIsoDates(first.date, sample.date);
    if (x === null) continue;
    points.push({ x, y: sample.weightKg });
  }
  if (points.length < minPoints) return null;

  const n = points.length;
  let sumX = 0;
  let sumY = 0;
  for (const p of points) {
    sumX += p.x;
    sumY += p.y;
  }
  const meanX = sumX / n;
  const meanY = sumY / n;

  let sxx = 0;
  let sxy = 0;
  for (const p of points) {
    const dx = p.x - meanX;
    sxx += dx * dx;
    sxy += dx * (p.y - meanY);
  }
  if (sxx === 0) return null;

  const slopeKgPerDay = sxy / sxx;
  const interceptKg = meanY - slopeKgPerDay * meanX;

  let ssRes = 0;
  let ssTot = 0;
  for (const p of points) {
    const predicted = interceptKg + slopeKgPerDay * p.x;
    const err = p.y - predicted;
    const dev = p.y - meanY;
    ssRes += err * err;
    ssTot += dev * dev;
  }
  const rSquared =
    ssTot === 0 ? 1 : clamp(1 - ssRes / ssTot, 0, 1);
  const spanDays = daysBetweenIsoDates(first.date, last.date) ?? 0;

  return {
    slopeKgPerDay: roundTo(slopeKgPerDay, 4),
    slopeKgPerWeek: roundTo(slopeKgPerDay * 7, 3),
    interceptKg: roundTo(interceptKg, 3),
    rSquared: roundTo(rSquared, 3),
    sampleCount: n,
    spanDays,
    startDate: first.date,
    endDate: last.date,
  };
}

/**
 * Slices samples to an inclusive UTC calendar window ending on endDateIso.
 */
export function filterSamplesInWindow<T extends { date: string }>(
  samples: readonly T[],
  endDateIso: string,
  windowDays: number,
): T[] {
  if (!parseIsoDateKey(endDateIso) || windowDays <= 0) return [];
  const days = Math.floor(windowDays);
  return samples.filter((sample) => {
    const diff = daysBetweenIsoDates(sample.date, endDateIso);
    return diff !== null && diff >= 0 && diff < days;
  });
}
