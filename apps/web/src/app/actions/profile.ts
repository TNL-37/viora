"use server";

import { revalidatePath } from "next/cache";
import { auth } from "@/auth";
import { prisma } from "@viora/db";
import { profileInputSchema } from "@/lib/onboarding";

export type SaveProfileMode = "onboarding" | "settings";

export type SaveProfileResult =
  | { ok: true; redirectTo: string }
  | { ok: false; error: string; fieldErrors?: Record<string, string> };

function parseUtcDateOnly(isoDate: string): Date | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(isoDate.trim());
  if (!match) return null;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const parsed = new Date(Date.UTC(year, month - 1, day));
  if (
    parsed.getUTCFullYear() !== year ||
    parsed.getUTCMonth() !== month - 1 ||
    parsed.getUTCDate() !== day
  ) {
    return null;
  }
  return parsed;
}

function sanitizeTimezone(raw: string): string {
  try {
    Intl.DateTimeFormat(undefined, { timeZone: raw });
    return raw;
  } catch {
    return "UTC";
  }
}

function isUniqueConstraintError(err: unknown): boolean {
  return (
    typeof err === "object" &&
    err !== null &&
    "code" in err &&
    (err as { code?: unknown }).code === "P2002"
  );
}

export async function saveProfileAction(
  rawInput: unknown,
  mode: SaveProfileMode = "onboarding",
): Promise<SaveProfileResult> {
  const session = await auth();
  const userId = session?.user?.id;
  if (!userId) {
    return { ok: false, error: "Please sign in to save your profile." };
  }

  const parsed = profileInputSchema.safeParse(rawInput);
  if (!parsed.success) {
    const fieldErrors: Record<string, string> = {};
    for (const issue of parsed.error.issues) {
      const key = issue.path[0];
      if (key !== undefined) {
        const name = String(key);
        if (!fieldErrors[name]) {
          fieldErrors[name] = issue.message;
        }
      }
    }
    const firstMessage =
      parsed.error.issues[0]?.message ??
      "Please check your inputs and try again.";
    return { ok: false, error: firstMessage, fieldErrors };
  }

  const data = parsed.data;
  const rawDob = data.dateOfBirth.trim();
  const dateOfBirth = rawDob ? parseUtcDateOnly(rawDob) : null;
  if (rawDob && !dateOfBirth) {
    return {
      ok: false,
      error: "Enter a valid date of birth.",
      fieldErrors: { dateOfBirth: "Enter a valid date of birth." },
    };
  }

  const timezone = sanitizeTimezone(data.timezone);
  const weeklyRateKg = data.goal === "MAINTAIN" ? 0 : data.weeklyRateKg;

  const profileFields = {
    sex: data.sex,
    unitSystem: data.unitSystem,
    timezone,
    heightCm: data.heightCm,
    startingWeightKg: data.startingWeightKg,
    targetWeightKg: data.targetWeightKg,
    activityLevel: data.activityLevel,
    goal: data.goal,
    weeklyRateKg,
    experienceLevel: data.experienceLevel,
    trainingDaysPerWeek: data.trainingDaysPerWeek,
    equipment: data.equipment,
    injuries: data.injuries,
    medicalNotes: data.medicalNotes,
    dietPreference: data.dietPreference,
    allergies: data.allergies,
    dislikedFoods: data.dislikedFoods,
    cuisinePreferences: data.cuisinePreferences,
    mealsPerDay: data.mealsPerDay,
    maxCookMinutes: data.maxCookMinutes,
    targetSleepHours: data.targetSleepHours,
    customWaterMl: data.customWaterMl,
  };

  try {
    await prisma.$transaction(
      async (tx) => {
        const existing = await tx.userProfile.findUnique({
          where: { userId },
          select: { onboardingCompletedAt: true },
        });
        const onboardingCompletedAt =
          existing?.onboardingCompletedAt ?? new Date();

        await tx.user.update({
          where: { id: userId },
          data: {
            name: data.name || null,
            username: data.username,
            dateOfBirth,
          },
        });

        await tx.userProfile.upsert({
          where: { userId },
          create: {
            userId,
            onboardingCompletedAt,
            ...profileFields,
          },
          update: {
            onboardingCompletedAt,
            ...profileFields,
          },
        });

        if (mode === "onboarding") {
        if (data.startingWeightKg !== null) {
          const weightCount = await tx.weightLog.count({ where: { userId } });
          if (weightCount === 0) {
            await tx.weightLog.create({
              data: {
                userId,
                weightKg: data.startingWeightKg,
                note: "Starting weight from onboarding",
              },
            });
          }
        }

        if (
          data.waistCm !== null ||
          data.neckCm !== null ||
          data.hipCm !== null ||
          data.shouldersCm !== null ||
          data.chestCm !== null ||
          data.leftArmCm !== null ||
          data.rightArmCm !== null ||
          data.leftForearmCm !== null ||
          data.rightForearmCm !== null ||
          data.leftThighCm !== null ||
          data.rightThighCm !== null ||
          data.leftCalfCm !== null ||
          data.rightCalfCm !== null
        ) {
          const measurementCount = await tx.bodyMeasurement.count({
            where: { userId },
          });
          if (measurementCount === 0) {
            await tx.bodyMeasurement.create({
              data: {
                userId,
                waistCm: data.waistCm,
                neckCm: data.neckCm,
                hipCm: data.hipCm,
                shouldersCm: data.shouldersCm,
                chestCm: data.chestCm,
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
          }
        }
        }
      },
      { maxWait: 10000, timeout: 15000 },
    );
  } catch (err) {
    if (isUniqueConstraintError(err)) {
      return {
        ok: false,
        error: "That username is already taken. Try a different one.",
        fieldErrors: { username: "Username is already taken." },
      };
    }
    console.error("saveProfileAction failed:", err);
    return {
      ok: false,
      error: "Could not save your profile right now. Please try again.",
    };
  }

  revalidatePath("/");
  revalidatePath("/onboarding");
  revalidatePath("/settings");
  revalidatePath("/logs");
  revalidatePath("/measurements");
  revalidatePath("/dashboard");
  revalidatePath("/nutrition");
  revalidatePath("/planner");
  revalidatePath("/workouts");
  revalidatePath("/coach");
  revalidatePath("/analytics");

  return {
    ok: true,
    redirectTo:
      mode === "onboarding" ? "/dashboard?welcome=1" : "/settings?saved=1",
  };
}

export async function skipOnboardingAction(
  rawTimezone?: string,
): Promise<SaveProfileResult> {
  const session = await auth();
  const userId = session?.user?.id;
  if (!userId) {
    return { ok: false, error: "Please sign in to continue." };
  }

  const timezone = sanitizeTimezone((rawTimezone ?? "UTC").trim() || "UTC");

  try {
    await prisma.$transaction(
      async (tx) => {
        const existing = await tx.userProfile.findUnique({
          where: { userId },
          select: { onboardingCompletedAt: true, timezone: true },
        });
        const onboardingCompletedAt =
          existing?.onboardingCompletedAt ?? new Date();
        const resolvedTimezone =
          existing?.timezone && existing.timezone !== "UTC"
            ? existing.timezone
            : timezone;

        await tx.userProfile.upsert({
          where: { userId },
          create: {
            userId,
            onboardingCompletedAt,
            timezone: resolvedTimezone,
          },
          update: {
            onboardingCompletedAt,
            timezone: resolvedTimezone,
          },
        });
      },
      { maxWait: 10000, timeout: 15000 },
    );
  } catch (err) {
    console.error("skipOnboardingAction failed:", err);
    return {
      ok: false,
      error: "Could not skip setup right now. Please try again.",
    };
  }

  revalidatePath("/");
  revalidatePath("/onboarding");
  revalidatePath("/settings");
  revalidatePath("/logs");
  revalidatePath("/measurements");
  revalidatePath("/dashboard");
  revalidatePath("/nutrition");
  revalidatePath("/planner");
  revalidatePath("/workouts");
  revalidatePath("/coach");
  revalidatePath("/analytics");

  return {
    ok: true,
    redirectTo: "/dashboard?welcome=1&skipped=1",
  };
}
