import { z } from "zod";
import {
  cmToIn,
  kgToLb,
  mlToOz,
  parseIsoDateKey,
  roundTo,
  toIsoDateKey,
  type UnitSystem,
} from "@viora/engine";

export function sanitizeTimezone(raw: string | null | undefined): string {
  const candidate = raw?.trim();
  if (!candidate) return "UTC";
  try {
    Intl.DateTimeFormat(undefined, { timeZone: candidate });
    return candidate;
  } catch {
    return "UTC";
  }
}

export function getIsoDateInTimezone(date: Date, timeZone: string): string {
  const safeTz = sanitizeTimezone(timeZone);
  try {
    const parts = new Intl.DateTimeFormat("en-US", {
      timeZone: safeTz,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    }).formatToParts(date);
    const year = parts.find((p) => p.type === "year")?.value;
    const month = parts.find((p) => p.type === "month")?.value;
    const day = parts.find((p) => p.type === "day")?.value;
    if (year && month && day) {
      return `${year}-${month}-${day}`;
    }
  } catch {
    // Fall back to UTC date key below
  }
  return toIsoDateKey(date);
}

export function isoDateToUtcMidnight(isoDate: string): Date | null {
  return parseIsoDateKey(isoDate);
}

/**
 * Resolves an optional YYYY-MM-DD log date into a Date for timestamped logs.
 * Keeps the exact current timestamp when logging for today in the user's timezone,
 * and anchors backdated entries at 12:00 UTC to avoid crossing calendar days.
 */
export function resolveLogTimestamp(
  isoDate: string | null | undefined,
  timeZone: string,
  now: Date = new Date(),
): Date | null {
  if (!isoDate || !isoDate.trim()) return now;
  const trimmed = isoDate.trim();
  const parsed = parseIsoDateKey(trimmed);
  if (!parsed) return null;
  if (trimmed === getIsoDateInTimezone(now, timeZone)) {
    return now;
  }
  return new Date(parsed.getTime() + 12 * 3_600_000);
}

export function formatShortDateLabel(isoDate: string): string {
  const parsed = parseIsoDateKey(isoDate);
  if (!parsed) return isoDate;
  return new Intl.DateTimeFormat("en-US", {
    month: "short",
    day: "numeric",
    timeZone: "UTC",
  }).format(parsed);
}

export function formatWeightDisplay(
  weightKg: number,
  unitSystem: UnitSystem,
): string {
  if (unitSystem === "IMPERIAL") {
    return `${roundTo(kgToLb(weightKg), 1).toFixed(1)} lb`;
  }
  return `${roundTo(weightKg, 1).toFixed(1)} kg`;
}

export function formatWeightDeltaDisplay(
  deltaKg: number,
  unitSystem: UnitSystem,
): string {
  const value = unitSystem === "IMPERIAL" ? kgToLb(deltaKg) : deltaKg;
  const rounded = roundTo(value, 1);
  const sign = rounded > 0 ? "+" : "";
  const unit = unitSystem === "IMPERIAL" ? "lb" : "kg";
  return `${sign}${rounded.toFixed(1)} ${unit}`;
}

export function formatWaterDisplay(
  amountMl: number,
  unitSystem: UnitSystem,
): string {
  if (unitSystem === "IMPERIAL") {
    return `${roundTo(mlToOz(amountMl), 1).toFixed(1)} fl oz`;
  }
  return `${Math.round(amountMl).toLocaleString("en-US")} ml`;
}

export function formatLengthDisplay(
  cm: number,
  unitSystem: UnitSystem,
): string {
  if (unitSystem === "IMPERIAL") {
    return `${roundTo(cmToIn(cm), 1).toFixed(1)} in`;
  }
  return `${roundTo(cm, 1).toFixed(1)} cm`;
}

export function formatLengthDeltaDisplay(
  deltaCm: number,
  unitSystem: UnitSystem,
): string {
  const value = unitSystem === "IMPERIAL" ? cmToIn(deltaCm) : deltaCm;
  const rounded = roundTo(value, 1);
  const sign = rounded > 0 ? "+" : "";
  const unit = unitSystem === "IMPERIAL" ? "in" : "cm";
  return `${sign}${rounded.toFixed(1)} ${unit}`;
}

export function formatMinutesAsHoursMinutes(totalMinutes: number): string {
  const safe = Math.max(0, Math.round(totalMinutes));
  const hours = Math.floor(safe / 60);
  const minutes = safe % 60;
  if (hours === 0) return `${minutes}m`;
  if (minutes === 0) return `${hours}h`;
  return `${hours}h ${minutes}m`;
}

const isoDateField = z
  .string()
  .trim()
  .refine((val) => parseIsoDateKey(val) !== null, {
    error: "Enter a valid date (YYYY-MM-DD).",
  });

const optionalIsoDateField = z
  .string()
  .trim()
  .refine((val) => val === "" || parseIsoDateKey(val) !== null, {
    error: "Enter a valid date (YYYY-MM-DD).",
  })
  .nullable()
  .optional();

const optionalIsoDateTimeField = z
  .string()
  .trim()
  .refine((val) => val === "" || Number.isFinite(Date.parse(val)), {
    error: "Enter a valid timestamp.",
  })
  .nullable()
  .optional();

export const deleteLogSchema = z.object({
  id: z.string().trim().min(1, { error: "Missing log ID." }).max(64),
});

export const weightLogSchema = z.object({
  weightKg: z
    .number({ error: "Enter a valid weight." })
    .finite()
    .min(25, { error: "Weight must be at least 25 kg." })
    .max(350, { error: "Weight must be 350 kg or less." }),
  loggedDate: optionalIsoDateField,
  note: z
    .string()
    .trim()
    .max(200, { error: "Note must be 200 characters or fewer." })
    .nullable()
    .optional(),
});

export type WeightLogInput = z.infer<typeof weightLogSchema>;

export const waterLogSchema = z.object({
  amountMl: z
    .number({ error: "Enter a valid water amount." })
    .finite()
    .int({ error: "Water amount must be a whole number of ml." })
    .min(50, { error: "Log at least 50 ml." })
    .max(5000, { error: "Single water entry must be 5,000 ml or less." }),
  loggedDate: optionalIsoDateField,
});

export type WaterLogInput = z.infer<typeof waterLogSchema>;

export const sleepLogSchema = z.object({
  date: isoDateField,
  durationMinutes: z
    .number({ error: "Enter a valid sleep duration." })
    .finite()
    .int({ error: "Duration must be in whole minutes." })
    .min(15, { error: "Sleep duration must be at least 15 minutes." })
    .max(1440, { error: "Sleep duration cannot exceed 24 hours." }),
  quality: z
    .number({ error: "Quality must be between 1 and 5." })
    .int()
    .min(1, { error: "Quality must be between 1 and 5." })
    .max(5, { error: "Quality must be between 1 and 5." })
    .nullable()
    .optional(),
  bedtime: optionalIsoDateTimeField,
  wakeTime: optionalIsoDateTimeField,
});

export type SleepLogInput = z.infer<typeof sleepLogSchema>;

export const dailyCheckInSchema = z.object({
  date: isoDateField,
  energy: z
    .number({ error: "Rate energy from 1 to 5." })
    .int()
    .min(1, { error: "Energy must be between 1 and 5." })
    .max(5, { error: "Energy must be between 1 and 5." }),
  soreness: z
    .number({ error: "Rate soreness from 1 to 5." })
    .int()
    .min(1, { error: "Soreness must be between 1 and 5." })
    .max(5, { error: "Soreness must be between 1 and 5." }),
  stress: z
    .number({ error: "Rate stress from 1 to 5." })
    .int()
    .min(1, { error: "Stress must be between 1 and 5." })
    .max(5, { error: "Stress must be between 1 and 5." }),
  note: z
    .string()
    .trim()
    .max(300, { error: "Note must be 300 characters or fewer." })
    .nullable()
    .optional(),
});

export type DailyCheckInInput = z.infer<typeof dailyCheckInSchema>;

export const MEASUREMENT_FIELDS = [
  { key: "waistCm", label: "Waist", minCm: 40, maxCm: 200, group: "core" },
  { key: "neckCm", label: "Neck", minCm: 20, maxCm: 80, group: "core" },
  { key: "hipCm", label: "Hip", minCm: 50, maxCm: 200, group: "core" },
  { key: "chestCm", label: "Chest", minCm: 50, maxCm: 200, group: "upper" },
  { key: "shouldersCm", label: "Shoulders", minCm: 60, maxCm: 200, group: "upper" },
  { key: "leftArmCm", label: "Left arm", minCm: 15, maxCm: 70, group: "upper" },
  { key: "rightArmCm", label: "Right arm", minCm: 15, maxCm: 70, group: "upper" },
  { key: "leftForearmCm", label: "Left forearm", minCm: 12, maxCm: 50, group: "upper" },
  { key: "rightForearmCm", label: "Right forearm", minCm: 12, maxCm: 50, group: "upper" },
  { key: "leftThighCm", label: "Left thigh", minCm: 25, maxCm: 110, group: "lower" },
  { key: "rightThighCm", label: "Right thigh", minCm: 25, maxCm: 110, group: "lower" },
  { key: "leftCalfCm", label: "Left calf", minCm: 20, maxCm: 70, group: "lower" },
  { key: "rightCalfCm", label: "Right calf", minCm: 20, maxCm: 70, group: "lower" },
] as const;

export type MeasurementFieldKey = (typeof MEASUREMENT_FIELDS)[number]["key"];

function cmField(label: string, min: number, max: number) {
  return z
    .number({ error: `Enter a valid ${label.toLowerCase()} measurement.` })
    .finite()
    .min(min, { error: `${label} must be at least ${min} cm.` })
    .max(max, { error: `${label} must be ${max} cm or less.` })
    .nullable();
}

export const bodyMeasurementSchema = z
  .object({
    measuredDate: optionalIsoDateField,
    waistCm: cmField("Waist", 40, 200),
    neckCm: cmField("Neck", 20, 80),
    hipCm: cmField("Hip", 50, 200),
    chestCm: cmField("Chest", 50, 200),
  shouldersCm: cmField("Shoulders", 60, 200),
    leftArmCm: cmField("Left arm", 15, 70),
    rightArmCm: cmField("Right arm", 15, 70),
    leftForearmCm: cmField("Left forearm", 12, 50),
    rightForearmCm: cmField("Right forearm", 12, 50),
    leftThighCm: cmField("Left thigh", 25, 110),
    rightThighCm: cmField("Right thigh", 25, 110),
    leftCalfCm: cmField("Left calf", 20, 70),
    rightCalfCm: cmField("Right calf", 20, 70),
  })
  .refine(
    (data) => MEASUREMENT_FIELDS.some((field) => data[field.key] !== null),
    { error: "Enter at least one measurement before saving." },
  );

export type BodyMeasurementInput = z.infer<typeof bodyMeasurementSchema>;

export const WATER_QUICK_PRESETS_ML = [250, 500, 750] as const;
export const WATER_QUICK_PRESETS_OZ = [8, 16, 24] as const;
