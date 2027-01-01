import { MS_PER_DAY, parseIsoDateKey, roundTo, toIsoDateKey, type UnitSystem } from "@viora/engine";

export const ANALYTICS_RANGES = [14, 30, 90, 365] as const;
export type AnalyticsRangeDays = (typeof ANALYTICS_RANGES)[number];

export const ANALYTICS_RANGE_LABELS: Record<AnalyticsRangeDays, string> = {
  14: "14D",
  30: "30D",
  90: "90D",
  365: "1Y",
};

export const EXPORT_SCOPES = [
  "all",
  "weight",
  "measurements",
  "nutrition",
  "workouts",
  "recovery",
] as const;
export type ExportScope = (typeof EXPORT_SCOPES)[number];

export const EXPORT_FORMATS = ["json", "csv"] as const;
export type ExportFormat = (typeof EXPORT_FORMATS)[number];

export interface MeasurementFieldDef {
  key:
    | "waistCm"
    | "neckCm"
    | "hipCm"
    | "chestCm"
    | "shouldersCm"
    | "leftArmCm"
    | "rightArmCm"
    | "leftForearmCm"
    | "rightForearmCm"
    | "leftThighCm"
    | "rightThighCm"
    | "leftCalfCm"
    | "rightCalfCm";
  label: string;
}

export const ANALYTICS_MEASUREMENT_FIELDS: readonly MeasurementFieldDef[] = [
  { key: "waistCm", label: "Waist" },
  { key: "hipCm", label: "Hip" },
  { key: "chestCm", label: "Chest" },
  { key: "shouldersCm", label: "Shoulders" },
  { key: "neckCm", label: "Neck" },
  { key: "leftArmCm", label: "Left Arm" },
  { key: "rightArmCm", label: "Right Arm" },
  { key: "leftForearmCm", label: "Left Forearm" },
  { key: "rightForearmCm", label: "Right Forearm" },
  { key: "leftThighCm", label: "Left Thigh" },
  { key: "rightThighCm", label: "Right Thigh" },
  { key: "leftCalfCm", label: "Left Calf" },
  { key: "rightCalfCm", label: "Right Calf" },
];

export interface CalorieVsWeightPoint {
  date: string;
  calories: number | null;
  targetCalories: number | null;
  weightKg: number | null;
  trendWeightKg: number | null;
  proteinG: number | null;
  carbsG: number | null;
  fatG: number | null;
}

export interface RecoveryTrendPoint {
  date: string;
  sleepHours: number | null;
  sleepQuality: number | null;
  waterMl: number | null;
  waterTargetMl: number;
  readinessScore: number | null;
}

export interface ExerciseProgressPoint {
  date: string;
  e1rmKg: number;
  topSetWeightKg: number;
  topSetReps: number;
  volumeKg: number;
}

export interface ExerciseProgressSeries {
  exerciseKey: string;
  name: string;
  primaryMuscle: string;
  sessionCount: number;
  latestE1rmKg: number;
  bestE1rmKg: number;
  changeKg: number;
  points: ExerciseProgressPoint[];
}

export interface MuscleVolumeSummary {
  muscle: string;
  label: string;
  hardSets: number;
  volumeKg: number;
  pctOfTotal: number;
}

export interface MeasurementDeltaRow {
  key: string;
  label: string;
  earliestDate: string;
  earliestCm: number;
  latestDate: string;
  latestCm: number;
  deltaCm: number;
  sampleCount: number;
}

export interface AnalyticsSummaryStats {
  avgCalories: number | null;
  calorieLoggedDays: number;
  calorieOnTargetDays: number;
  avgProteinG: number | null;
  avgCarbsG: number | null;
  avgFatG: number | null;
  avgSleepHours: number | null;
  sleepLoggedDays: number;
  avgWaterMl: number | null;
  waterTargetDays: number;
  waterLoggedDays: number;
  avgReadiness: number | null;
  latestWeightKg: number | null;
  latestTrendWeightKg: number | null;
  weightDeltaKg: number | null;
  totalWorkouts: number;
  totalHardSets: number;
  totalVolumeKg: number;
  totalPrs: number;
  estimatedTdee: number | null;
  targetCalories: number | null;
  proteinTargetG: number | null;
  carbsTargetG: number | null;
  fatTargetG: number | null;
}

export interface AnalyticsPageData {
  todayIso: string;
  rangeDays: AnalyticsRangeDays;
  unitSystem: UnitSystem;
  goal: string;
  targetWeightKg: number | null;
  targetSleepHours: number;
  waterTargetMl: number;
  summary: AnalyticsSummaryStats;
  dailySeries: CalorieVsWeightPoint[];
  recoverySeries: RecoveryTrendPoint[];
  exerciseSeries: ExerciseProgressSeries[];
  muscleVolume: MuscleVolumeSummary[];
  measurementDeltas: MeasurementDeltaRow[];
}

export function parseAnalyticsRange(raw: string | undefined): AnalyticsRangeDays {
  const num = Number(raw);
  if (num === 14 || num === 30 || num === 90 || num === 365) {
    return num;
  }
  return 30;
}

export function buildDateAxis(endIso: string, days: number): string[] {
  const endDate = parseIsoDateKey(endIso);
  if (!endDate || days < 1) return [];
  const axis: string[] = [];
  for (let offset = days - 1; offset >= 0; offset -= 1) {
    axis.push(toIsoDateKey(new Date(endDate.getTime() - offset * MS_PER_DAY)));
  }
  return axis;
}

/**
 * Exponential moving average trend line over date-ordered daily weights.
 * Keeps gaps safe by carrying the prior trend only when a reading arrives.
 */
export function computeSimpleEmaTrend(
  entries: ReadonlyArray<{ date: string; weightKg: number }>,
  alpha = 0.25,
): Map<string, number> {
  const sorted = [...entries].sort((a, b) => a.date.localeCompare(b.date));
  const out = new Map<string, number>();
  let ema: number | null = null;
  const clampedAlpha = Math.min(1, Math.max(0.05, alpha));

  for (const entry of sorted) {
    if (!Number.isFinite(entry.weightKg) || entry.weightKg <= 0) continue;
    ema = ema === null ? entry.weightKg : clampedAlpha * entry.weightKg + (1 - clampedAlpha) * ema;
    out.set(entry.date, roundTo(ema, 2));
  }
  return out;
}

/**
 * Returns stored estimated 1RM when available, otherwise Epley estimate.
 */
export function computeE1rmFromSet(
  weightKg: number,
  reps: number,
  storedE1rmKg: number | null | undefined,
): number | null {
  if (typeof storedE1rmKg === "number" && Number.isFinite(storedE1rmKg) && storedE1rmKg > 0) {
    return roundTo(storedE1rmKg, 1);
  }
  if (!Number.isFinite(weightKg) || weightKg <= 0 || !Number.isFinite(reps) || reps <= 0) {
    return null;
  }
  if (reps === 1) return roundTo(weightKg, 1);
  return roundTo(weightKg * (1 + reps / 30), 1);
}

export type CsvCell = string | number | boolean | null | undefined;

/**
 * RFC 4180 CSV cell escaping with spreadsheet formula-injection neutralization
 * for untrusted text fields while preserving genuine numeric cells.
 */
export function escapeCsvCell(value: CsvCell): string {
  if (value === null || value === undefined) return "";
  if (typeof value === "number") {
    return Number.isFinite(value) ? String(value) : "";
  }
  if (typeof value === "boolean") {
    return value ? "true" : "false";
  }

  let str = String(value);
  if (/^[=+\-@\t\r]/.test(str)) {
    str = `'${str}`;
  }
  if (/[",\r\n]/.test(str)) {
    return `"${str.replaceAll('"', '""')}"`;
  }
  return str;
}

export function buildCsv(headers: readonly string[], rows: ReadonlyArray<ReadonlyArray<CsvCell>>): string {
  const lines: string[] = [headers.map((h) => escapeCsvCell(h)).join(",")];
  for (const row of rows) {
    lines.push(row.map((cell) => escapeCsvCell(cell)).join(","));
  }
  return `${lines.join("\n")}\n`;
}
