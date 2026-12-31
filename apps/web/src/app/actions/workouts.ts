"use server";

import { revalidatePath } from "next/cache";
import { prisma } from "@viora/db";
import {
  computeSetVolumeKg,
  detectPersonalRecord,
  estimate1RmKg,
  parseIsoDateKey,
  recommendNextProgression,
  type PersonalRecordType,
  type SetPerformance,
} from "@viora/engine";
import { auth } from "@/auth";
import { getIsoDateInTimezone } from "@/lib/logging";
import {
  STARTER_SPLIT_BLUEPRINTS,
  addExerciseToSessionSchema,
  addSetSchema,
  checkExerciseInjurySafety,
  completeSessionSchema,
  computeCheckInReadiness,
  createCustomExerciseSchema,
  createStarterSplitSchema,
  createTemplateSchema,
  deleteSessionSchema,
  deleteSetSchema,
  deleteTemplateSchema,
  isExerciseEquipmentCompatible,
  removeSessionExerciseSchema,
  startSessionSchema,
  swapSessionExerciseSchema,
  updateSetSchema,
} from "@/lib/workouts";

type ActionResult<T = object> =
  | ({ ok: true } & T)
  | { ok: false; error: string };

function revalidateWorkoutRoutes() {
  revalidatePath("/workouts");
  revalidatePath("/dashboard");
}

async function getTodayReadiness(userId: string) {
  const profile = await prisma.userProfile.findUnique({
    where: { userId },
    select: { timezone: true, equipment: true, injuries: true },
  });
  if (!profile) return null;

  const todayIso = getIsoDateInTimezone(new Date(), profile.timezone || "UTC");
  const todayDate = parseIsoDateKey(todayIso);
  if (!todayDate) return { profile, readiness: null };

  const [checkIn, sleepRows] = await Promise.all([
    prisma.dailyCheckIn.findUnique({
      where: { userId_date: { userId, date: todayDate } },
      select: { energy: true, soreness: true, stress: true },
    }),
    prisma.sleepLog.findMany({
      where: { userId, date: todayDate },
      select: { durationMinutes: true },
    }),
  ]);
  const sleepMin = sleepRows.reduce((acc, r) => acc + r.durationMinutes, 0);
  return {
    profile,
    readiness: computeCheckInReadiness(checkIn, sleepMin),
  };
}

async function getLastCompletedWorkingSets(
  userId: string,
  exerciseId: string,
): Promise<SetPerformance[]> {
  const lastWe = await prisma.workoutExercise.findFirst({
    where: {
      exerciseId,
      session: { userId, completedAt: { not: null } },
    },
    orderBy: { session: { completedAt: "desc" } },
    include: {
      sets: {
        where: { isWarmup: false, isCompleted: true, reps: { gt: 0 } },
        orderBy: { setNumber: "asc" },
      },
    },
  });
  if (!lastWe) return [];
  return lastWe.sets.map((st) => ({
    weightKg: st.weightKg,
    reps: st.reps,
    rir: st.rir,
    isWarmup: false,
    isCompleted: true,
  }));
}

export async function createStarterSplitAction(
  rawInput: unknown,
): Promise<ActionResult<{ createdCount: number; swappedCount: number }>> {
  const session = await auth();
  const userId = session?.user?.id;
  if (!userId) return { ok: false, error: "Please sign in first." };

  const parsed = createStarterSplitSchema.safeParse(rawInput);
  if (!parsed.success) return { ok: false, error: "Select a valid workout split." };

  const blueprint = STARTER_SPLIT_BLUEPRINTS.find(
    (b) => b.preset === parsed.data.preset,
  );
  if (!blueprint) return { ok: false, error: "Split blueprint not found." };

  const [profile, curatedRows, existingCount] = await Promise.all([
    prisma.userProfile.findUnique({
      where: { userId },
      select: { equipment: true, injuries: true },
    }),
    prisma.exercise.findMany({
      where: { source: "CURATED", userId: null, isArchived: false },
    }),
    prisma.workoutTemplate.count({ where: { userId } }),
  ]);

  const bySlug = new Map<string, (typeof curatedRows)[number]>();
  for (const row of curatedRows) {
    if (row.slug) bySlug.set(row.slug, row);
  }

  let swappedCount = 0;
  let createdCount = 0;
  const userEquip = profile?.equipment ?? "COMMERCIAL_GYM";
  const userInjuries = profile?.injuries ?? [];

  for (let dayIdx = 0; dayIdx < blueprint.days.length; dayIdx += 1) {
    const day = blueprint.days[dayIdx];
    if (!day) continue;

    const chosenExercises: Array<(typeof curatedRows)[number]> = [];
    const usedIds = new Set<string>();

    for (const slug of day.exerciseSlugs) {
      let pick = bySlug.get(slug) ?? null;
      if (!pick) continue;

      const equipOk = isExerciseEquipmentCompatible(pick.equipment, userEquip);
      const injOk =
        checkExerciseInjurySafety(pick.injuryFlags, userInjuries).matchingFlags
          .length === 0;

      if (!equipOk || !injOk) {
        for (const subSlug of pick.substitutionSlugs) {
          const sub = bySlug.get(subSlug);
          if (!sub || usedIds.has(sub.id)) continue;
          const subEquipOk = isExerciseEquipmentCompatible(sub.equipment, userEquip);
          const subInjOk =
            checkExerciseInjurySafety(sub.injuryFlags, userInjuries).matchingFlags
              .length === 0;
          if (subEquipOk && subInjOk) {
            pick = sub;
            swappedCount += 1;
            break;
          }
        }
      }

      if (!usedIds.has(pick.id)) {
        usedIds.add(pick.id);
        chosenExercises.push(pick);
      }
    }

    if (chosenExercises.length === 0) continue;

    await prisma.workoutTemplate.create({
      data: {
        userId,
        name: day.name,
        focus: day.focus,
        orderIndex: existingCount + dayIdx,
        exercises: {
          create: chosenExercises.map((ex, idx) => ({
            exerciseId: ex.id,
            orderIndex: idx,
            targetSets: ex.defaultSets,
            targetRepMin: ex.defaultRepMin,
            targetRepMax: ex.defaultRepMax,
            targetRir: 2,
            restSeconds: ex.defaultRestSeconds,
          })),
        },
      },
    });
    createdCount += 1;
  }

  revalidateWorkoutRoutes();
  return { ok: true, createdCount, swappedCount };
}

export async function createCustomTemplateAction(
  rawInput: unknown,
): Promise<ActionResult<{ templateId: string }>> {
  const session = await auth();
  const userId = session?.user?.id;
  if (!userId) return { ok: false, error: "Please sign in first." };

  const parsed = createTemplateSchema.safeParse(rawInput);
  if (!parsed.success) {
    return {
      ok: false,
      error: parsed.error.issues[0]?.message ?? "Check your template details.",
    };
  }

  const requestedIds = parsed.data.exercises.map((e) => e.exerciseId);
  const validRows = await prisma.exercise.findMany({
    where: {
      id: { in: requestedIds },
      isArchived: false,
      OR: [{ userId: null }, { userId }],
    },
    select: { id: true },
  });
  const validSet = new Set(validRows.map((r) => r.id));
  const filtered = parsed.data.exercises.filter((e) => validSet.has(e.exerciseId));
  if (filtered.length === 0) {
    return { ok: false, error: "No valid exercises selected." };
  }

  const existingCount = await prisma.workoutTemplate.count({ where: { userId } });
  const created = await prisma.workoutTemplate.create({
    data: {
      userId,
      name: parsed.data.name,
      focus: parsed.data.focus || null,
      orderIndex: existingCount,
      exercises: {
        create: filtered.map((e, idx) => ({
          exerciseId: e.exerciseId,
          orderIndex: idx,
          targetSets: e.targetSets,
          targetRepMin: Math.min(e.targetRepMin, e.targetRepMax),
          targetRepMax: Math.max(e.targetRepMin, e.targetRepMax),
          targetRir: e.targetRir,
          restSeconds: e.restSeconds,
        })),
      },
    },
    select: { id: true },
  });

  revalidateWorkoutRoutes();
  return { ok: true, templateId: created.id };
}

export async function deleteTemplateAction(
  rawInput: unknown,
): Promise<ActionResult<{ deletedId: string }>> {
  const session = await auth();
  const userId = session?.user?.id;
  if (!userId) return { ok: false, error: "Please sign in first." };

  const parsed = deleteTemplateSchema.safeParse(rawInput);
  if (!parsed.success) return { ok: false, error: "Invalid template." };

  const existing = await prisma.workoutTemplate.findFirst({
    where: { id: parsed.data.templateId, userId },
    select: { id: true },
  });
  if (!existing) return { ok: false, error: "Template not found." };

  await prisma.workoutTemplate.delete({ where: { id: existing.id } });
  revalidateWorkoutRoutes();
  return { ok: true, deletedId: existing.id };
}

export async function startWorkoutSessionAction(
  rawInput: unknown,
): Promise<ActionResult<{ sessionId: string }>> {
  const session = await auth();
  const userId = session?.user?.id;
  if (!userId) return { ok: false, error: "Please sign in first." };

  const parsed = startSessionSchema.safeParse(rawInput);
  if (!parsed.success) return { ok: false, error: "Invalid workout session request." };

  const dateObj = parseIsoDateKey(parsed.data.date);
  if (!dateObj) return { ok: false, error: "Invalid date." };

  const ctx = await getTodayReadiness(userId);
  const readinessScore = ctx?.readiness?.score ?? null;
  const readinessTier = ctx?.readiness?.tier ?? null;

  if (parsed.data.templateId) {
    const tpl = await prisma.workoutTemplate.findFirst({
      where: { id: parsed.data.templateId, userId },
      include: {
        exercises: {
          orderBy: { orderIndex: "asc" },
          include: { exercise: true },
        },
      },
    });
    if (!tpl) return { ok: false, error: "Template not found." };

    const createdSession = await prisma.workoutSession.create({
      data: {
        userId,
        templateId: tpl.id,
        title: parsed.data.title || tpl.name,
        date: dateObj,
        readinessScore,
      },
      select: { id: true },
    });

    for (let i = 0; i < tpl.exercises.length; i += 1) {
      const te = tpl.exercises[i];
      if (!te) continue;
      const lastSets = await getLastCompletedWorkingSets(userId, te.exerciseId);
      const rec = recommendNextProgression({
        lastWorkingSets: lastSets,
        repMin: te.targetRepMin,
        repMax: te.targetRepMax,
        incrementKg: te.exercise.incrementKg,
        targetRir: te.targetRir,
        isBodyweight: te.exercise.isBodyweight,
        readinessTier,
      });

      const defaultWeight = te.exercise.isBodyweight
        ? 0
        : (rec.recommendedWeightKg ?? 0);
      const defaultReps = rec.recommendedRepMin || te.targetRepMin;

      await prisma.workoutExercise.create({
        data: {
          sessionId: createdSession.id,
          exerciseId: te.exerciseId,
          name: te.exercise.name,
          orderIndex: i,
          targetRepMin: te.targetRepMin,
          targetRepMax: te.targetRepMax,
          targetRir: te.targetRir,
          notes: te.notes,
          sets: {
            create: Array.from({ length: te.targetSets }, (_, sIdx) => ({
              setNumber: sIdx + 1,
              weightKg: defaultWeight,
              reps: defaultReps,
              rir: rec.targetRir,
              isWarmup: false,
              isCompleted: false,
              isPr: false,
            })),
          },
        },
      });
    }

    revalidateWorkoutRoutes();
    return { ok: true, sessionId: createdSession.id };
  }

  const createdSession = await prisma.workoutSession.create({
    data: {
      userId,
      title: parsed.data.title || "Custom Workout",
      date: dateObj,
      readinessScore,
    },
    select: { id: true },
  });

  if (parsed.data.exerciseIds && parsed.data.exerciseIds.length > 0) {
    const exRows = await prisma.exercise.findMany({
      where: {
        id: { in: parsed.data.exerciseIds },
        isArchived: false,
        OR: [{ userId: null }, { userId }],
      },
    });
    const exMap = new Map(exRows.map((e) => [e.id, e]));
    let orderIdx = 0;
    for (const exId of parsed.data.exerciseIds) {
      const ex = exMap.get(exId);
      if (!ex) continue;
      await prisma.workoutExercise.create({
        data: {
          sessionId: createdSession.id,
          exerciseId: ex.id,
          name: ex.name,
          orderIndex: orderIdx,
          targetRepMin: ex.defaultRepMin,
          targetRepMax: ex.defaultRepMax,
          targetRir: 2,
          sets: {
            create: Array.from({ length: ex.defaultSets }, (_, sIdx) => ({
              setNumber: sIdx + 1,
              weightKg: 0,
              reps: ex.defaultRepMin,
              rir: 2,
              isWarmup: false,
              isCompleted: false,
              isPr: false,
            })),
          },
        },
      });
      orderIdx += 1;
    }
  }

  revalidateWorkoutRoutes();
  return { ok: true, sessionId: createdSession.id };
}

export async function addExerciseToSessionAction(
  rawInput: unknown,
): Promise<ActionResult<{ workoutExerciseId: string }>> {
  const session = await auth();
  const userId = session?.user?.id;
  if (!userId) return { ok: false, error: "Please sign in first." };

  const parsed = addExerciseToSessionSchema.safeParse(rawInput);
  if (!parsed.success) return { ok: false, error: "Invalid exercise selection." };

  const [ws, ex, ctx] = await Promise.all([
    prisma.workoutSession.findFirst({
      where: { id: parsed.data.sessionId, userId },
      select: { id: true, _count: { select: { exercises: true } } },
    }),
    prisma.exercise.findFirst({
      where: {
        id: parsed.data.exerciseId,
        isArchived: false,
        OR: [{ userId: null }, { userId }],
      },
    }),
    getTodayReadiness(userId),
  ]);

  if (!ws) return { ok: false, error: "Workout session not found." };
  if (!ex) return { ok: false, error: "Exercise not found." };

  const lastSets = await getLastCompletedWorkingSets(userId, ex.id);
  const rec = recommendNextProgression({
    lastWorkingSets: lastSets,
    repMin: ex.defaultRepMin,
    repMax: ex.defaultRepMax,
    incrementKg: ex.incrementKg,
    targetRir: 2,
    isBodyweight: ex.isBodyweight,
    readinessTier: ctx?.readiness?.tier ?? null,
  });

  const created = await prisma.workoutExercise.create({
    data: {
      sessionId: ws.id,
      exerciseId: ex.id,
      name: ex.name,
      orderIndex: ws._count.exercises,
      targetRepMin: ex.defaultRepMin,
      targetRepMax: ex.defaultRepMax,
      targetRir: 2,
      sets: {
        create: [
          {
            setNumber: 1,
            weightKg: ex.isBodyweight ? 0 : (rec.recommendedWeightKg ?? 0),
            reps: rec.recommendedRepMin || ex.defaultRepMin,
            rir: rec.targetRir,
            isWarmup: false,
            isCompleted: false,
            isPr: false,
          },
        ],
      },
    },
    select: { id: true },
  });

  revalidateWorkoutRoutes();
  return { ok: true, workoutExerciseId: created.id };
}

export async function swapSessionExerciseAction(
  rawInput: unknown,
): Promise<ActionResult<{ workoutExerciseId: string }>> {
  const session = await auth();
  const userId = session?.user?.id;
  if (!userId) return { ok: false, error: "Please sign in first." };

  const parsed = swapSessionExerciseSchema.safeParse(rawInput);
  if (!parsed.success) return { ok: false, error: "Invalid swap request." };

  const [existing, target] = await Promise.all([
    prisma.workoutExercise.findFirst({
      where: { id: parsed.data.workoutExerciseId, session: { userId } },
      select: { id: true },
    }),
    prisma.exercise.findFirst({
      where: {
        id: parsed.data.newExerciseId,
        isArchived: false,
        OR: [{ userId: null }, { userId }],
      },
    }),
  ]);

  if (!existing) return { ok: false, error: "Exercise slot not found." };
  if (!target) return { ok: false, error: "Replacement exercise not found." };

  await prisma.workoutExercise.update({
    where: { id: existing.id },
    data: {
      exerciseId: target.id,
      name: target.name,
      targetRepMin: target.defaultRepMin,
      targetRepMax: target.defaultRepMax,
    },
  });

  revalidateWorkoutRoutes();
  return { ok: true, workoutExerciseId: existing.id };
}

export async function removeSessionExerciseAction(
  rawInput: unknown,
): Promise<ActionResult<{ deletedId: string }>> {
  const session = await auth();
  const userId = session?.user?.id;
  if (!userId) return { ok: false, error: "Please sign in first." };

  const parsed = removeSessionExerciseSchema.safeParse(rawInput);
  if (!parsed.success) return { ok: false, error: "Invalid exercise removal." };

  const existing = await prisma.workoutExercise.findFirst({
    where: { id: parsed.data.workoutExerciseId, session: { userId } },
    select: { id: true },
  });
  if (!existing) return { ok: false, error: "Exercise slot not found." };

  await prisma.workoutExercise.delete({ where: { id: existing.id } });
  revalidateWorkoutRoutes();
  return { ok: true, deletedId: existing.id };
}

export async function addSetToExerciseAction(
  rawInput: unknown,
): Promise<ActionResult<{ id: string }>> {
  const session = await auth();
  const userId = session?.user?.id;
  if (!userId) return { ok: false, error: "Please sign in first." };

  const parsed = addSetSchema.safeParse(rawInput);
  if (!parsed.success) return { ok: false, error: "Invalid set request." };

  const we = await prisma.workoutExercise.findFirst({
    where: { id: parsed.data.workoutExerciseId, session: { userId } },
    include: { sets: { orderBy: { setNumber: "desc" }, take: 1 } },
  });
  if (!we) return { ok: false, error: "Exercise slot not found." };

  const prev = we.sets[0] ?? null;
  const created = await prisma.workoutSet.create({
    data: {
      workoutExerciseId: we.id,
      setNumber: prev ? prev.setNumber + 1 : 1,
      weightKg: parsed.data.weightKg ?? prev?.weightKg ?? 0,
      reps: parsed.data.reps ?? prev?.reps ?? we.targetRepMin,
      rir: parsed.data.rir !== undefined ? parsed.data.rir : (prev?.rir ?? we.targetRir),
      isWarmup: parsed.data.isWarmup,
      isCompleted: false,
      isPr: false,
    },
    select: { id: true },
  });

  revalidateWorkoutRoutes();
  return { ok: true, id: created.id };
}

export async function updateWorkoutSetAction(
  rawInput: unknown,
): Promise<
  ActionResult<{
    id: string;
    estimated1RmKg: number | null;
    isPr: boolean;
    prTypes: PersonalRecordType[];
  }>
> {
  const session = await auth();
  const userId = session?.user?.id;
  if (!userId) return { ok: false, error: "Please sign in first." };

  const parsed = updateSetSchema.safeParse(rawInput);
  if (!parsed.success) return { ok: false, error: "Check weight/reps values." };

  const existing = await prisma.workoutSet.findFirst({
    where: { id: parsed.data.id, workoutExercise: { session: { userId } } },
    include: {
      workoutExercise: {
        select: { exerciseId: true, sessionId: true },
      },
    },
  });
  if (!existing) return { ok: false, error: "Set not found." };

  const d = parsed.data;
  const exId = existing.workoutExercise.exerciseId;
  let est1Rm: number | null = null;
  let isPr = false;
  let prTypes: PersonalRecordType[] = [];

  if (!d.isWarmup && d.isCompleted && d.reps > 0) {
    const computed1Rm = estimate1RmKg(d.weightKg, d.reps, d.rir);
    est1Rm = computed1Rm > 0 ? computed1Rm : null;

    if (exId) {
      const priorSets = await prisma.workoutSet.findMany({
        where: {
          id: { not: existing.id },
          isWarmup: false,
          isCompleted: true,
          reps: { gt: 0 },
          workoutExercise: {
            exerciseId: exId,
            sessionId: { not: existing.workoutExercise.sessionId },
            session: { userId, completedAt: { not: null } },
          },
        },
        select: { weightKg: true, reps: true, rir: true, estimated1RmKg: true },
        take: 300,
      });

      let max1RmKg = 0;
      let maxWeightKg = 0;
      let maxVolumeKg = 0;
      for (const ps of priorSets) {
        const ps1Rm = ps.estimated1RmKg ?? estimate1RmKg(ps.weightKg, ps.reps, ps.rir);
        const psVol = computeSetVolumeKg({
          weightKg: ps.weightKg,
          reps: ps.reps,
          isWarmup: false,
          isCompleted: true,
        });
        if (ps1Rm > max1RmKg) max1RmKg = ps1Rm;
        if (ps.weightKg > maxWeightKg) maxWeightKg = ps.weightKg;
        if (psVol > maxVolumeKg) maxVolumeKg = psVol;
      }

      const prCheck = detectPersonalRecord(
        {
          weightKg: d.weightKg,
          reps: d.reps,
          rir: d.rir,
          isWarmup: false,
          isCompleted: true,
        },
        { max1RmKg, maxWeightKg, maxVolumeKg },
      );
      isPr = prCheck.isPr;
      prTypes = prCheck.prTypes;
    }
  }

  await prisma.workoutSet.update({
    where: { id: existing.id },
    data: {
      weightKg: d.weightKg,
      reps: d.reps,
      rir: d.rir,
      isWarmup: d.isWarmup,
      isCompleted: d.isCompleted,
      estimated1RmKg: est1Rm,
      isPr,
    },
  });

  revalidateWorkoutRoutes();
  return { ok: true, id: existing.id, estimated1RmKg: est1Rm, isPr, prTypes };
}

export async function deleteWorkoutSetAction(
  rawInput: unknown,
): Promise<ActionResult<{ deletedId: string }>> {
  const session = await auth();
  const userId = session?.user?.id;
  if (!userId) return { ok: false, error: "Please sign in first." };

  const parsed = deleteSetSchema.safeParse(rawInput);
  if (!parsed.success) return { ok: false, error: "Invalid set." };

  const existing = await prisma.workoutSet.findFirst({
    where: { id: parsed.data.id, workoutExercise: { session: { userId } } },
    select: { id: true },
  });
  if (!existing) return { ok: false, error: "Set not found." };

  await prisma.workoutSet.delete({ where: { id: existing.id } });
  revalidateWorkoutRoutes();
  return { ok: true, deletedId: existing.id };
}

export async function completeWorkoutSessionAction(
  rawInput: unknown,
): Promise<ActionResult<{ sessionId: string }>> {
  const session = await auth();
  const userId = session?.user?.id;
  if (!userId) return { ok: false, error: "Please sign in first." };

  const parsed = completeSessionSchema.safeParse(rawInput);
  if (!parsed.success) return { ok: false, error: "Invalid completion input." };

  const existing = await prisma.workoutSession.findFirst({
    where: { id: parsed.data.sessionId, userId },
    select: { id: true, startedAt: true },
  });
  if (!existing) return { ok: false, error: "Session not found." };

  const now = new Date();
  const elapsedMin = Math.max(
    1,
    Math.min(300, Math.round((now.getTime() - existing.startedAt.getTime()) / 60_000)),
  );

  await prisma.workoutSession.update({
    where: { id: existing.id },
    data: {
      completedAt: now,
      durationMinutes: parsed.data.durationMinutes ?? elapsedMin,
      sessionRpe: parsed.data.sessionRpe ?? null,
      notes: parsed.data.notes || null,
    },
  });

  revalidateWorkoutRoutes();
  return { ok: true, sessionId: existing.id };
}

export async function deleteWorkoutSessionAction(
  rawInput: unknown,
): Promise<ActionResult<{ deletedId: string }>> {
  const session = await auth();
  const userId = session?.user?.id;
  if (!userId) return { ok: false, error: "Please sign in first." };

  const parsed = deleteSessionSchema.safeParse(rawInput);
  if (!parsed.success) return { ok: false, error: "Invalid session." };

  const existing = await prisma.workoutSession.findFirst({
    where: { id: parsed.data.sessionId, userId },
    select: { id: true },
  });
  if (!existing) return { ok: false, error: "Session not found." };

  await prisma.workoutSession.delete({ where: { id: existing.id } });
  revalidateWorkoutRoutes();
  return { ok: true, deletedId: existing.id };
}

export async function createCustomExerciseAction(
  rawInput: unknown,
): Promise<ActionResult<{ exerciseId: string }>> {
  const session = await auth();
  const userId = session?.user?.id;
  if (!userId) return { ok: false, error: "Please sign in first." };

  const parsed = createCustomExerciseSchema.safeParse(rawInput);
  if (!parsed.success) {
    return {
      ok: false,
      error: parsed.error.issues[0]?.message ?? "Check custom exercise fields.",
    };
  }

  const d = parsed.data;
  const created = await prisma.exercise.create({
    data: {
      userId,
      name: d.name,
      primaryMuscle: d.primaryMuscle,
      secondaryMuscles: [],
      pattern: d.pattern,
      equipment: d.equipment,
      isCompound: d.isCompound,
      isBodyweight: d.isBodyweight,
      injuryFlags: d.injuryFlags.map((f) => f.toLowerCase()),
      substitutionSlugs: [],
      defaultRepMin: Math.min(d.defaultRepMin, d.defaultRepMax),
      defaultRepMax: Math.max(d.defaultRepMin, d.defaultRepMax),
      defaultSets: 3,
      defaultRestSeconds: d.isCompound ? 120 : 75,
      incrementKg: d.incrementKg,
      instructions: d.instructions || null,
      source: "CUSTOM",
      isArchived: false,
    },
    select: { id: true },
  });

  revalidateWorkoutRoutes();
  return { ok: true, exerciseId: created.id };
}
