"use server";

import { revalidatePath } from "next/cache";
import { auth } from "@/auth";
import { prisma } from "@viora/db";
import {
  bodyMeasurementSchema,
  dailyCheckInSchema,
  deleteLogSchema,
  isoDateToUtcMidnight,
  resolveLogTimestamp,
  sanitizeTimezone,
  sleepLogSchema,
  waterLogSchema,
  weightLogSchema,
} from "@/lib/logging";

export type LoggingActionResult =
  | { ok: true; id: string }
  | { ok: false; error: string; fieldErrors?: Record<string, string> };

function extractZodError(error: {
  issues: Array<{ path: PropertyKey[]; message: string }>;
}): { error: string; fieldErrors: Record<string, string> } {
  const fieldErrors: Record<string, string> = {};
  for (const issue of error.issues) {
    const key = issue.path[0];
    if (key !== undefined) {
      const name = String(key);
      if (!fieldErrors[name]) {
        fieldErrors[name] = issue.message;
      }
    }
  }
  const firstMessage =
    error.issues[0]?.message ?? "Please check your inputs and try again.";
  return { error: firstMessage, fieldErrors };
}

function parseOptionalDateTime(raw: string | null | undefined): Date | null {
  if (!raw || !raw.trim()) return null;
  const ms = Date.parse(raw.trim());
  return Number.isFinite(ms) ? new Date(ms) : null;
}

async function requireOnboardedUser(): Promise<
  | { ok: true; userId: string; timezone: string }
  | { ok: false; error: string }
> {
  const session = await auth();
  const userId = session?.user?.id;
  if (!userId) {
    return { ok: false, error: "Please sign in to save entries." };
  }

  const profile = await prisma.userProfile.findUnique({
    where: { userId },
    select: { timezone: true, onboardingCompletedAt: true },
  });

  if (!profile?.onboardingCompletedAt) {
    return {
      ok: false,
      error: "Complete onboarding before logging daily metrics.",
    };
  }

  return {
    ok: true,
    userId,
    timezone: sanitizeTimezone(profile.timezone),
  };
}

function revalidateTrackingPaths(): void {
  revalidatePath("/logs");
  revalidatePath("/measurements");
  revalidatePath("/dashboard");
}

export async function logWeightAction(
  rawInput: unknown,
): Promise<LoggingActionResult> {
  const ctx = await requireOnboardedUser();
  if (!ctx.ok) return ctx;

  const parsed = weightLogSchema.safeParse(rawInput);
  if (!parsed.success) {
    return { ok: false, ...extractZodError(parsed.error) };
  }

  const data = parsed.data;
  const loggedAt = resolveLogTimestamp(data.loggedDate, ctx.timezone);
  if (!loggedAt) {
    return {
      ok: false,
      error: "Enter a valid log date.",
      fieldErrors: { loggedDate: "Enter a valid date (YYYY-MM-DD)." },
    };
  }

  try {
    const row = await prisma.weightLog.create({
      data: {
        userId: ctx.userId,
        weightKg: data.weightKg,
        loggedAt,
        note: data.note && data.note.length > 0 ? data.note : null,
      },
      select: { id: true },
    });
    revalidateTrackingPaths();
    return { ok: true, id: row.id };
  } catch (err) {
    console.error("logWeightAction failed:", err);
    return {
      ok: false,
      error: "Could not save weight entry right now. Please try again.",
    };
  }
}

export async function updateWeightLogAction(
  rawInput: unknown,
): Promise<LoggingActionResult> {
  const ctx = await requireOnboardedUser();
  if (!ctx.ok) return ctx;

  const idParsed = deleteLogSchema.safeParse(rawInput);
  if (!idParsed.success) {
    return { ok: false, ...extractZodError(idParsed.error) };
  }

  const parsed = weightLogSchema.safeParse(rawInput);
  if (!parsed.success) {
    return { ok: false, ...extractZodError(parsed.error) };
  }

  const data = parsed.data;
  const loggedAt = resolveLogTimestamp(data.loggedDate, ctx.timezone);
  if (!loggedAt) {
    return {
      ok: false,
      error: "Enter a valid log date.",
      fieldErrors: { loggedDate: "Enter a valid date (YYYY-MM-DD)." },
    };
  }

  try {
    const updated = await prisma.weightLog.updateMany({
      where: { id: idParsed.data.id, userId: ctx.userId },
      data: {
        weightKg: data.weightKg,
        loggedAt,
        note: data.note && data.note.length > 0 ? data.note : null,
      },
    });
    if (updated.count === 0) {
      return { ok: false, error: "Weight entry not found." };
    }
    revalidateTrackingPaths();
    return { ok: true, id: idParsed.data.id };
  } catch (err) {
    console.error("updateWeightLogAction failed:", err);
    return {
      ok: false,
      error: "Could not update weight entry right now.",
    };
  }
}

export async function deleteWeightLogAction(
  rawInput: unknown,
): Promise<LoggingActionResult> {
  const ctx = await requireOnboardedUser();
  if (!ctx.ok) return ctx;

  const parsed = deleteLogSchema.safeParse(rawInput);
  if (!parsed.success) {
    return { ok: false, ...extractZodError(parsed.error) };
  }

  try {
    const deleted = await prisma.weightLog.deleteMany({
      where: { id: parsed.data.id, userId: ctx.userId },
    });
    if (deleted.count === 0) {
      return { ok: false, error: "Weight entry not found." };
    }
    revalidateTrackingPaths();
    return { ok: true, id: parsed.data.id };
  } catch (err) {
    console.error("deleteWeightLogAction failed:", err);
    return {
      ok: false,
      error: "Could not delete weight entry right now.",
    };
  }
}

export async function logWaterAction(
  rawInput: unknown,
): Promise<LoggingActionResult> {
  const ctx = await requireOnboardedUser();
  if (!ctx.ok) return ctx;

  const parsed = waterLogSchema.safeParse(rawInput);
  if (!parsed.success) {
    return { ok: false, ...extractZodError(parsed.error) };
  }

  const data = parsed.data;
  const loggedAt = resolveLogTimestamp(data.loggedDate, ctx.timezone);
  if (!loggedAt) {
    return {
      ok: false,
      error: "Enter a valid log date.",
      fieldErrors: { loggedDate: "Enter a valid date (YYYY-MM-DD)." },
    };
  }

  try {
    const row = await prisma.waterLog.create({
      data: {
        userId: ctx.userId,
        amountMl: data.amountMl,
        loggedAt,
      },
      select: { id: true },
    });
    revalidateTrackingPaths();
    return { ok: true, id: row.id };
  } catch (err) {
    console.error("logWaterAction failed:", err);
    return {
      ok: false,
      error: "Could not save water entry right now. Please try again.",
    };
  }
}

export async function deleteWaterLogAction(
  rawInput: unknown,
): Promise<LoggingActionResult> {
  const ctx = await requireOnboardedUser();
  if (!ctx.ok) return ctx;

  const parsed = deleteLogSchema.safeParse(rawInput);
  if (!parsed.success) {
    return { ok: false, ...extractZodError(parsed.error) };
  }

  try {
    const deleted = await prisma.waterLog.deleteMany({
      where: { id: parsed.data.id, userId: ctx.userId },
    });
    if (deleted.count === 0) {
      return { ok: false, error: "Water entry not found." };
    }
    revalidateTrackingPaths();
    return { ok: true, id: parsed.data.id };
  } catch (err) {
    console.error("deleteWaterLogAction failed:", err);
    return {
      ok: false,
      error: "Could not delete water entry right now.",
    };
  }
}

export async function logSleepAction(
  rawInput: unknown,
): Promise<LoggingActionResult> {
  const ctx = await requireOnboardedUser();
  if (!ctx.ok) return ctx;

  const parsed = sleepLogSchema.safeParse(rawInput);
  if (!parsed.success) {
    return { ok: false, ...extractZodError(parsed.error) };
  }

  const data = parsed.data;
  const date = isoDateToUtcMidnight(data.date);
  if (!date) {
    return {
      ok: false,
      error: "Enter a valid sleep date.",
      fieldErrors: { date: "Enter a valid date (YYYY-MM-DD)." },
    };
  }

  try {
    const row = await prisma.sleepLog.create({
      data: {
        userId: ctx.userId,
        date,
        durationMinutes: data.durationMinutes,
        quality: data.quality ?? null,
        bedtime: parseOptionalDateTime(data.bedtime),
        wakeTime: parseOptionalDateTime(data.wakeTime),
      },
      select: { id: true },
    });
    revalidateTrackingPaths();
    return { ok: true, id: row.id };
  } catch (err) {
    console.error("logSleepAction failed:", err);
    return {
      ok: false,
      error: "Could not save sleep entry right now. Please try again.",
    };
  }
}

export async function updateSleepLogAction(
  rawInput: unknown,
): Promise<LoggingActionResult> {
  const ctx = await requireOnboardedUser();
  if (!ctx.ok) return ctx;

  const idParsed = deleteLogSchema.safeParse(rawInput);
  if (!idParsed.success) {
    return { ok: false, ...extractZodError(idParsed.error) };
  }

  const parsed = sleepLogSchema.safeParse(rawInput);
  if (!parsed.success) {
    return { ok: false, ...extractZodError(parsed.error) };
  }

  const data = parsed.data;
  const date = isoDateToUtcMidnight(data.date);
  if (!date) {
    return {
      ok: false,
      error: "Enter a valid sleep date.",
      fieldErrors: { date: "Enter a valid date (YYYY-MM-DD)." },
    };
  }

  try {
    const updated = await prisma.sleepLog.updateMany({
      where: { id: idParsed.data.id, userId: ctx.userId },
      data: {
        date,
        durationMinutes: data.durationMinutes,
        quality: data.quality ?? null,
        bedtime: parseOptionalDateTime(data.bedtime),
        wakeTime: parseOptionalDateTime(data.wakeTime),
      },
    });
    if (updated.count === 0) {
      return { ok: false, error: "Sleep entry not found." };
    }
    revalidateTrackingPaths();
    return { ok: true, id: idParsed.data.id };
  } catch (err) {
    console.error("updateSleepLogAction failed:", err);
    return {
      ok: false,
      error: "Could not update sleep entry right now.",
    };
  }
}

export async function deleteSleepLogAction(
  rawInput: unknown,
): Promise<LoggingActionResult> {
  const ctx = await requireOnboardedUser();
  if (!ctx.ok) return ctx;

  const parsed = deleteLogSchema.safeParse(rawInput);
  if (!parsed.success) {
    return { ok: false, ...extractZodError(parsed.error) };
  }

  try {
    const deleted = await prisma.sleepLog.deleteMany({
      where: { id: parsed.data.id, userId: ctx.userId },
    });
    if (deleted.count === 0) {
      return { ok: false, error: "Sleep entry not found." };
    }
    revalidateTrackingPaths();
    return { ok: true, id: parsed.data.id };
  } catch (err) {
    console.error("deleteSleepLogAction failed:", err);
    return {
      ok: false,
      error: "Could not delete sleep entry right now.",
    };
  }
}

export async function upsertDailyCheckInAction(
  rawInput: unknown,
): Promise<LoggingActionResult> {
  const ctx = await requireOnboardedUser();
  if (!ctx.ok) return ctx;

  const parsed = dailyCheckInSchema.safeParse(rawInput);
  if (!parsed.success) {
    return { ok: false, ...extractZodError(parsed.error) };
  }

  const data = parsed.data;
  const date = isoDateToUtcMidnight(data.date);
  if (!date) {
    return {
      ok: false,
      error: "Enter a valid check-in date.",
      fieldErrors: { date: "Enter a valid date (YYYY-MM-DD)." },
    };
  }

  const note = data.note && data.note.length > 0 ? data.note : null;

  try {
    const row = await prisma.dailyCheckIn.upsert({
      where: {
        userId_date: {
          userId: ctx.userId,
          date,
        },
      },
      create: {
        userId: ctx.userId,
        date,
        energy: data.energy,
        soreness: data.soreness,
        stress: data.stress,
        note,
      },
      update: {
        energy: data.energy,
        soreness: data.soreness,
        stress: data.stress,
        note,
      },
      select: { id: true },
    });
    revalidateTrackingPaths();
    return { ok: true, id: row.id };
  } catch (err) {
    console.error("upsertDailyCheckInAction failed:", err);
    return {
      ok: false,
      error: "Could not save daily check-in right now. Please try again.",
    };
  }
}

export async function deleteDailyCheckInAction(
  rawInput: unknown,
): Promise<LoggingActionResult> {
  const ctx = await requireOnboardedUser();
  if (!ctx.ok) return ctx;

  const parsed = deleteLogSchema.safeParse(rawInput);
  if (!parsed.success) {
    return { ok: false, ...extractZodError(parsed.error) };
  }

  try {
    const deleted = await prisma.dailyCheckIn.deleteMany({
      where: { id: parsed.data.id, userId: ctx.userId },
    });
    if (deleted.count === 0) {
      return { ok: false, error: "Check-in entry not found." };
    }
    revalidateTrackingPaths();
    return { ok: true, id: parsed.data.id };
  } catch (err) {
    console.error("deleteDailyCheckInAction failed:", err);
    return {
      ok: false,
      error: "Could not delete check-in entry right now.",
    };
  }
}

export async function logBodyMeasurementAction(
  rawInput: unknown,
): Promise<LoggingActionResult> {
  const ctx = await requireOnboardedUser();
  if (!ctx.ok) return ctx;

  const parsed = bodyMeasurementSchema.safeParse(rawInput);
  if (!parsed.success) {
    return { ok: false, ...extractZodError(parsed.error) };
  }

  const data = parsed.data;
  const measuredAt = resolveLogTimestamp(data.measuredDate, ctx.timezone);
  if (!measuredAt) {
    return {
      ok: false,
      error: "Enter a valid measurement date.",
      fieldErrors: { measuredDate: "Enter a valid date (YYYY-MM-DD)." },
    };
  }

  try {
    const row = await prisma.bodyMeasurement.create({
      data: {
        userId: ctx.userId,
        measuredAt,
        waistCm: data.waistCm,
        neckCm: data.neckCm,
        hipCm: data.hipCm,
        chestCm: data.chestCm,
        shouldersCm: data.shouldersCm,
        leftArmCm: data.leftArmCm,
        rightArmCm: data.rightArmCm,
        leftForearmCm: data.leftForearmCm,
        rightForearmCm: data.rightForearmCm,
        leftThighCm: data.leftThighCm,
        rightThighCm: data.rightThighCm,
        leftCalfCm: data.leftCalfCm,
        rightCalfCm: data.rightCalfCm,
      },
      select: { id: true },
    });
    revalidateTrackingPaths();
    return { ok: true, id: row.id };
  } catch (err) {
    console.error("logBodyMeasurementAction failed:", err);
    return {
      ok: false,
      error: "Could not save measurements right now. Please try again.",
    };
  }
}

export async function updateBodyMeasurementAction(
  rawInput: unknown,
): Promise<LoggingActionResult> {
  const ctx = await requireOnboardedUser();
  if (!ctx.ok) return ctx;

  const idParsed = deleteLogSchema.safeParse(rawInput);
  if (!idParsed.success) {
    return { ok: false, ...extractZodError(idParsed.error) };
  }

  const parsed = bodyMeasurementSchema.safeParse(rawInput);
  if (!parsed.success) {
    return { ok: false, ...extractZodError(parsed.error) };
  }

  const data = parsed.data;
  const measuredAt = resolveLogTimestamp(data.measuredDate, ctx.timezone);
  if (!measuredAt) {
    return {
      ok: false,
      error: "Enter a valid measurement date.",
      fieldErrors: { measuredDate: "Enter a valid date (YYYY-MM-DD)." },
    };
  }

  try {
    const updated = await prisma.bodyMeasurement.updateMany({
      where: { id: idParsed.data.id, userId: ctx.userId },
      data: {
        measuredAt,
        waistCm: data.waistCm,
        neckCm: data.neckCm,
        hipCm: data.hipCm,
        chestCm: data.chestCm,
        shouldersCm: data.shouldersCm,
        leftArmCm: data.leftArmCm,
        rightArmCm: data.rightArmCm,
        leftForearmCm: data.leftForearmCm,
        rightForearmCm: data.rightForearmCm,
        leftThighCm: data.leftThighCm,
        rightThighCm: data.rightThighCm,
        leftCalfCm: data.leftCalfCm,
        rightCalfCm: data.rightCalfCm,
      },
    });
    if (updated.count === 0) {
      return { ok: false, error: "Measurement entry not found." };
    }
    revalidateTrackingPaths();
    return { ok: true, id: idParsed.data.id };
  } catch (err) {
    console.error("updateBodyMeasurementAction failed:", err);
    return {
      ok: false,
      error: "Could not update measurements right now.",
    };
  }
}

export async function deleteBodyMeasurementAction(
  rawInput: unknown,
): Promise<LoggingActionResult> {
  const ctx = await requireOnboardedUser();
  if (!ctx.ok) return ctx;

  const parsed = deleteLogSchema.safeParse(rawInput);
  if (!parsed.success) {
    return { ok: false, ...extractZodError(parsed.error) };
  }

  try {
    const deleted = await prisma.bodyMeasurement.deleteMany({
      where: { id: parsed.data.id, userId: ctx.userId },
    });
    if (deleted.count === 0) {
      return { ok: false, error: "Measurement entry not found." };
    }
    revalidateTrackingPaths();
    return { ok: true, id: parsed.data.id };
  } catch (err) {
    console.error("deleteBodyMeasurementAction failed:", err);
    return {
      ok: false,
      error: "Could not delete measurement entry right now.",
    };
  }
}
