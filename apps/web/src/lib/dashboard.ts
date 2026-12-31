import {
  MS_PER_DAY,
  parseIsoDateKey,
  roundTo,
  toIsoDateKey,
  type GoalType,
  type UnitSystem,
} from "@viora/engine";
import {
  MEASUREMENT_FIELDS,
  formatLengthDisplay,
  formatMinutesAsHoursMinutes,
  formatShortDateLabel,
  formatWaterDisplay,
  formatWeightDisplay,
  sanitizeTimezone,
} from "@/lib/logging";
import type {
  LogsPageData,
  MeasurementEntryItem,
  MeasurementsPageData,
} from "@/lib/logging-queries";

export interface StreakDayItem {
  date: string;
  dayLabel: string;
  hasLog: boolean;
  isToday: boolean;
}

export interface StreakSummary {
  currentStreakDays: number;
  longestStreakDays: number;
  loggedToday: boolean;
  isAtRisk: boolean;
  activeDaysLast7: number;
  last7Days: StreakDayItem[];
}

export interface GoalProgress {
  goal: GoalType;
  percent: number | null;
  remainingKg: number | null;
  deltaFromStartKg: number | null;
  statusLabel: string;
  directionMismatch: boolean;
}

export type ActivityKind =
  | "weight"
  | "water"
  | "sleep"
  | "checkin"
  | "measurement"
  | "nutrition"
  | "workout";

export interface ActivityFeedItem {
  id: string;
  kind: ActivityKind;
  date: string;
  sortTime: string;
  title: string;
  detail: string | null;
  href: string;
}

export interface DashboardPageData {
  greeting: string;
  dateLabel: string;
  logs: LogsPageData;
  measurements: MeasurementsPageData;
  streak: StreakSummary;
  goalProgress: GoalProgress | null;
  recentActivity: ActivityFeedItem[];
  todayChecklist: {
    weightLogged: boolean;
    waterLogged: boolean;
    waterTargetMet: boolean;
    sleepLogged: boolean;
    checkInLogged: boolean;
    completedCount: number;
    totalCount: number;
  };
  nutrition: {
    calories: number;
    caloriesMin: number;
    caloriesMax: number;
    targetCalories: number | null;
    proteinG: number;
    proteinTargetG: number | null;
    carbsG: number;
    fatG: number;
    confidenceTier: "NONE" | "LOW" | "MEDIUM" | "HIGH" | null;
    loggedToday: boolean;
  };
  workouts: {
    workoutsThisWeek: number;
    trainingDaysGoal: number | null;
    hardSetsThisWeek: number;
    volumeKgThisWeek: number;
    prsLast30Days: number;
    readinessScore: number | null;
    readinessTier: "PEAK" | "GOOD" | "MODERATE" | "LOW" | null;
    topMuscles: Array<{ label: string; sets: number }>;
  };
  planner: {
    hasPlan: boolean;
    weekStartIso: string;
    todayMealsCount: number;
    todayLoggedCount: number;
    nextMealName: string | null;
    nextMealType: string | null;
    groceriesRemaining: number;
    groceriesTotal: number;
  };
}

export function shiftIsoDate(isoDate: string, deltaDays: number): string {
  const parsed = parseIsoDateKey(isoDate);
  if (!parsed) return isoDate;
  return toIsoDateKey(new Date(parsed.getTime() + deltaDays * MS_PER_DAY));
}

export function formatRelativeDayLabel(isoDate: string, todayIso: string): string {
  if (isoDate === todayIso) return "Today";
  if (isoDate === shiftIsoDate(todayIso, -1)) return "Yesterday";
  return formatShortDateLabel(isoDate);
}

export function getGreetingForTimezone(now: Date, timeZone: string): string {
  const safeTz = sanitizeTimezone(timeZone);
  try {
    const hourStr = new Intl.DateTimeFormat("en-US", {
      timeZone: safeTz,
      hour: "2-digit",
      hourCycle: "h23",
    }).format(now);
    const hour = Number(hourStr);
    if (Number.isFinite(hour)) {
      if (hour >= 5 && hour < 12) return "Good morning";
      if (hour >= 12 && hour < 17) return "Good afternoon";
      if (hour >= 17 && hour < 22) return "Good evening";
    }
  } catch {
    // Fallback below
  }
  return "Welcome back";
}

export function formatFullDateLabel(isoDate: string): string {
  const parsed = parseIsoDateKey(isoDate);
  if (!parsed) return isoDate;
  return new Intl.DateTimeFormat("en-US", {
    weekday: "long",
    month: "short",
    day: "numeric",
    timeZone: "UTC",
  }).format(parsed);
}

export function computeStreakSummary(
  activeDates: Iterable<string>,
  todayIso: string,
): StreakSummary {
  const validDates = new Set<string>();
  for (const raw of activeDates) {
    if (raw <= todayIso && parseIsoDateKey(raw) !== null) {
      validDates.add(raw);
    }
  }

  const loggedToday = validDates.has(todayIso);
  const yesterdayIso = shiftIsoDate(todayIso, -1);

  let currentStreakDays = 0;
  let cursor: string | null = loggedToday
    ? todayIso
    : validDates.has(yesterdayIso)
      ? yesterdayIso
      : null;

  let guard = 0;
  while (cursor !== null && validDates.has(cursor) && guard < 366) {
    currentStreakDays += 1;
    cursor = shiftIsoDate(cursor, -1);
    guard += 1;
  }

  const sortedAsc = Array.from(validDates).sort();
  let longestStreakDays = 0;
  let run = 0;
  let prevMs: number | null = null;

  for (const d of sortedAsc) {
    const parsed = parseIsoDateKey(d);
    if (!parsed) continue;
    const ms = parsed.getTime();
    if (prevMs !== null && Math.round((ms - prevMs) / MS_PER_DAY) === 1) {
      run += 1;
    } else {
      run = 1;
    }
    if (run > longestStreakDays) longestStreakDays = run;
    prevMs = ms;
  }

  const dayFmt = new Intl.DateTimeFormat("en-US", {
    weekday: "short",
    timeZone: "UTC",
  });

  const last7Days: StreakDayItem[] = [];
  let activeDaysLast7 = 0;
  for (let offset = 6; offset >= 0; offset -= 1) {
    const date = shiftIsoDate(todayIso, -offset);
    const parsed = parseIsoDateKey(date);
    const hasLog = validDates.has(date);
    if (hasLog) activeDaysLast7 += 1;
    last7Days.push({
      date,
      dayLabel: parsed ? dayFmt.format(parsed) : date.slice(-2),
      hasLog,
      isToday: offset === 0,
    });
  }

  return {
    currentStreakDays,
    longestStreakDays,
    loggedToday,
    isAtRisk: !loggedToday && currentStreakDays > 0,
    activeDaysLast7,
    last7Days,
  };
}

export function computeGoalProgress(input: {
  goal: GoalType;
  startingWeightKg: number | null;
  currentWeightKg: number | null;
  targetWeightKg: number | null;
}): GoalProgress | null {
  const { goal, startingWeightKg, currentWeightKg, targetWeightKg } = input;
  if (currentWeightKg === null || targetWeightKg === null) return null;

  const deltaFromStartKg =
    startingWeightKg !== null
      ? roundTo(currentWeightKg - startingWeightKg, 1)
      : null;

  if (goal === "MAINTAIN") {
    const diff = currentWeightKg - targetWeightKg;
    const absDiff = Math.abs(diff);
    const statusLabel =
      absDiff <= 0.5
        ? "On maintenance target"
        : diff > 0
          ? "Slightly above target"
          : "Slightly below target";
    return {
      goal,
      percent: roundTo(Math.max(0, Math.min(100, 100 - Math.max(0, absDiff - 0.5) * 20)), 0),
      remainingKg: roundTo(absDiff, 1),
      deltaFromStartKg,
      statusLabel,
      directionMismatch: false,
    };
  }

  const start = startingWeightKg ?? currentWeightKg;
  if (goal === "CUT") {
    const total = start - targetWeightKg;
    const remaining = roundTo(Math.max(0, currentWeightKg - targetWeightKg), 1);
    if (total <= 0) {
      return {
        goal,
        percent: null,
        remainingKg: remaining,
        deltaFromStartKg,
        statusLabel:
          total < 0 ? "Adjust target below start weight" : "Target reached",
        directionMismatch: total < 0,
      };
    }
    const done = start - currentWeightKg;
    const percent = roundTo(Math.max(0, Math.min(100, (done / total) * 100)), 0);
    return {
      goal,
      percent,
      remainingKg: remaining,
      deltaFromStartKg,
      statusLabel:
        remaining === 0 ? "Target reached" : `${percent}% to target`,
      directionMismatch: false,
    };
  }

  // BULK
  const total = targetWeightKg - start;
  const remaining = roundTo(Math.max(0, targetWeightKg - currentWeightKg), 1);
  if (total <= 0) {
    return {
      goal,
      percent: null,
      remainingKg: remaining,
      deltaFromStartKg,
      statusLabel:
        total < 0 ? "Adjust target above start weight" : "Target reached",
      directionMismatch: total < 0,
    };
  }
  const done = currentWeightKg - start;
  const percent = roundTo(Math.max(0, Math.min(100, (done / total) * 100)), 0);
  return {
    goal,
    percent,
    remainingKg: remaining,
    deltaFromStartKg,
    statusLabel:
      remaining === 0 ? "Target reached" : `${percent}% to target`,
    directionMismatch: false,
  };
}

function summarizeMeasurementSites(
  entry: MeasurementEntryItem,
  unitSystem: UnitSystem,
): string {
  const parts: string[] = [];
  for (const field of MEASUREMENT_FIELDS) {
    const val = entry[field.key];
    if (val !== null) {
      parts.push(`${field.label} ${formatLengthDisplay(val, unitSystem)}`);
    }
    if (parts.length >= 3) break;
  }
  const totalSites = MEASUREMENT_FIELDS.reduce(
    (acc, field) => (entry[field.key] !== null ? acc + 1 : acc),
    0,
  );
  if (totalSites > 3) {
    parts.push(`+${totalSites - 3} more`);
  }
  return parts.join(" \u00B7 ");
}

export function buildRecentActivity(
  logs: LogsPageData,
  measurements: MeasurementsPageData,
  limit = 10,
): ActivityFeedItem[] {
  const unitSystem = logs.profile.unitSystem;
  const items: ActivityFeedItem[] = [];

  for (const entry of logs.weight.recentEntries.slice(0, 6)) {
    items.push({
      id: entry.id,
      kind: "weight",
      date: entry.localDate,
      sortTime: entry.loggedAtIso,
      title: `Weighed in at ${formatWeightDisplay(entry.weightKg, unitSystem)}`,
      detail: entry.note,
      href: "/logs",
    });
  }

  for (const entry of logs.water.recentEntries.slice(0, 6)) {
    items.push({
      id: entry.id,
      kind: "water",
      date: entry.localDate,
      sortTime: entry.loggedAtIso,
      title: `Logged ${formatWaterDisplay(entry.amountMl, unitSystem)} water`,
      detail: null,
      href: "/logs",
    });
  }

  for (const entry of logs.sleep.recentEntries.slice(0, 5)) {
    items.push({
      id: entry.id,
      kind: "sleep",
      date: entry.date,
      sortTime: `${entry.date}T08:00:00.000Z`,
      title: `Slept ${formatMinutesAsHoursMinutes(entry.durationMinutes)}`,
      detail: entry.quality !== null ? `Quality ${entry.quality}/5` : null,
      href: "/logs",
    });
  }

  for (const entry of logs.checkIn.recentEntries.slice(0, 5)) {
    items.push({
      id: entry.id,
      kind: "checkin",
      date: entry.date,
      sortTime: `${entry.date}T09:00:00.000Z`,
      title: `Check-in (E:${entry.energy} \u00B7 So:${entry.soreness} \u00B7 St:${entry.stress})`,
      detail: entry.note,
      href: "/logs",
    });
  }

  for (const entry of measurements.history.slice(0, 5)) {
    items.push({
      id: entry.id,
      kind: "measurement",
      date: entry.measuredDate,
      sortTime: entry.measuredAtIso,
      title: "Logged body measurements",
      detail: summarizeMeasurementSites(entry, unitSystem) || null,
      href: "/measurements",
    });
  }

  items.sort((a, b) => {
    const byDate = b.date.localeCompare(a.date);
    if (byDate !== 0) return byDate;
    return b.sortTime.localeCompare(a.sortTime);
  });

  return items.slice(0, limit);
}
