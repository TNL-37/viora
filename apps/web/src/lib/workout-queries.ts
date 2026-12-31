import { prisma } from "@viora/db";
import {
  MS_PER_DAY,
  computeHardSetsCount,
  computeSessionVolumeKg,
  computeWeeklyMuscleVolume,
  parseIsoDateKey,
  recommendNextProgression,
  roundTo,
  toIsoDateKey,
  type SetPerformance,
} from "@viora/engine";
import { shiftIsoDate } from "@/lib/dashboard";
import { getIsoDateInTimezone } from "@/lib/logging";
import {
  MUSCLE_GROUPS,
  MUSCLE_LABELS,
  checkExerciseInjurySafety,
  computeCheckInReadiness,
  isExerciseEquipmentCompatible,
  type ExerciseSubstitutionOption,
  type ExerciseView,
  type MuscleGroup,
  type WeeklyVolumeItem,
  type WorkoutHistoryItem,
  type WorkoutSessionView,
  type WorkoutTemplateView,
  type WorkoutsPageData,
} from "@/lib/workouts";

export async function getWorkoutsPageData(
  userId: string,
  requestedDateIso?: string,
  now: Date = new Date(),
): Promise<WorkoutsPageData | null> {
  const profile = await prisma.userProfile.findUnique({
    where: { userId },
    select: {
      unitSystem: true,
      timezone: true,
      equipment: true,
      injuries: true,
      trainingDaysPerWeek: true,
    },
  });
  if (!profile) return null;

  const tz = profile.timezone || "UTC";
  const todayIso = getIsoDateInTimezone(now, tz);
  const dateIso =
    requestedDateIso && parseIsoDateKey(requestedDateIso) !== null
      ? requestedDateIso
      : todayIso;

  const todayDateObj =
    parseIsoDateKey(todayIso) ?? new Date(`${todayIso}T00:00:00Z`);
  const targetDateObj =
    parseIsoDateKey(dateIso) ?? todayDateObj;
  const historySince =
    parseIsoDateKey(shiftIsoDate(todayIso, -41)) ??
    new Date(now.getTime() - 42 * MS_PER_DAY);

  const [
    todayCheckIn,
    todaySleepRows,
    exerciseRows,
    templateRows,
    dateSessionRows,
    completedSessionRows,
  ] = await Promise.all([
    prisma.dailyCheckIn.findUnique({
      where: { userId_date: { userId, date: todayDateObj } },
      select: { energy: true, soreness: true, stress: true },
    }),
    prisma.sleepLog.findMany({
      where: { userId, date: todayDateObj },
      select: { durationMinutes: true },
    }),
    prisma.exercise.findMany({
      where: {
        isArchived: false,
        OR: [{ userId: null }, { userId }],
      },
      orderBy: [{ primaryMuscle: "asc" }, { name: "asc" }],
    }),
    prisma.workoutTemplate.findMany({
      where: { userId },
      orderBy: [{ orderIndex: "asc" }, { createdAt: "asc" }],
      include: {
        exercises: {
          orderBy: { orderIndex: "asc" },
          include: {
            exercise: true,
          },
        },
      },
    }),
    prisma.workoutSession.findMany({
      where: { userId, date: targetDateObj },
      orderBy: { startedAt: "asc" },
      include: {
        exercises: {
          orderBy: { orderIndex: "asc" },
          include: {
            exercise: true,
            sets: { orderBy: { setNumber: "asc" } },
          },
        },
      },
    }),
    prisma.workoutSession.findMany({
      where: {
        userId,
        completedAt: { not: null },
        date: { gte: historySince },
      },
      orderBy: [{ date: "desc" }, { completedAt: "desc" }],
      take: 60,
      include: {
        exercises: {
          orderBy: { orderIndex: "asc" },
          include: {
            exercise: true,
            sets: { orderBy: { setNumber: "asc" } },
          },
        },
      },
    }),
  ]);

  const sleepMinutesToday = todaySleepRows.reduce(
    (acc, row) => acc + row.durationMinutes,
    0,
  );
  const readiness = computeCheckInReadiness(todayCheckIn, sleepMinutesToday);

  const exerciseById = new Map(exerciseRows.map((e) => [e.id, e]));
  const exerciseBySlug = new Map<string, (typeof exerciseRows)[number]>();
  for (const e of exerciseRows) {
    if (e.slug) exerciseBySlug.set(e.slug, e);
  }

  function buildSubstitutions(
    ex: (typeof exerciseRows)[number],
  ): ExerciseSubstitutionOption[] {
    const out: ExerciseSubstitutionOption[] = [];
    const seen = new Set<string>([ex.id]);
    for (const subSlug of ex.substitutionSlugs) {
      const target = exerciseBySlug.get(subSlug);
      if (!target || seen.has(target.id)) continue;
      seen.add(target.id);
      out.push({
        id: target.id,
        slug: target.slug,
        name: target.name,
        primaryMuscle: target.primaryMuscle,
        equipmentMatch: isExerciseEquipmentCompatible(
          target.equipment,
          profile!.equipment,
        ),
        injuryCheck: checkExerciseInjurySafety(
          target.injuryFlags,
          profile!.injuries,
        ),
      });
    }
    return out;
  }

  const exercises: ExerciseView[] = exerciseRows.map((ex) => ({
    id: ex.id,
    slug: ex.slug,
    name: ex.name,
    primaryMuscle: ex.primaryMuscle,
    secondaryMuscles: ex.secondaryMuscles,
    pattern: ex.pattern,
    equipment: ex.equipment,
    isCompound: ex.isCompound,
    isUnilateral: ex.isUnilateral,
    isBodyweight: ex.isBodyweight,
    injuryFlags: ex.injuryFlags,
    defaultRepMin: ex.defaultRepMin,
    defaultRepMax: ex.defaultRepMax,
    defaultSets: ex.defaultSets,
    defaultRestSeconds: ex.defaultRestSeconds,
    incrementKg: ex.incrementKg,
    instructions: ex.instructions,
    source: ex.source,
    equipmentMatch: isExerciseEquipmentCompatible(ex.equipment, profile.equipment),
    injuryCheck: checkExerciseInjurySafety(ex.injuryFlags, profile.injuries),
    substitutions: buildSubstitutions(ex),
  }));

  const templates: WorkoutTemplateView[] = templateRows.map((tpl) => {
    const mapped = tpl.exercises.map((te) => {
      const injuryCheck = checkExerciseInjurySafety(
        te.exercise.injuryFlags,
        profile.injuries,
      );
      return {
        id: te.id,
        exerciseId: te.exerciseId,
        name: te.exercise.name,
        primaryMuscle: te.exercise.primaryMuscle,
        targetSets: te.targetSets,
        targetRepMin: te.targetRepMin,
        targetRepMax: te.targetRepMax,
        targetRir: te.targetRir,
        restSeconds: te.restSeconds,
        injuryCheck,
      };
    });
    return {
      id: tpl.id,
      name: tpl.name,
      focus: tpl.focus,
      orderIndex: tpl.orderIndex,
      conflictCount: mapped.filter((m) => m.injuryCheck.matchingFlags.length > 0).length,
      exercises: mapped,
    };
  });

  // Compute weekly stats, PRs, muscle volume & history from completed sessions
  const weekStartIso = shiftIsoDate(todayIso, -6);
  const thirtyDaysAgoIso = shiftIsoDate(todayIso, -29);
  let workoutsThisWeek = 0;
  let hardSetsThisWeek = 0;
  let volumeKgThisWeek = 0;
  let prsLast30Days = 0;

  const volumeInputs: Array<{
    primaryMuscle: string;
    secondaryMuscles: string[];
    hardSets: number;
  }> = [];

  const history: WorkoutHistoryItem[] = [];

  for (const s of completedSessionRows) {
    const sDateIso = toIsoDateKey(s.date);
    let sessionVolumeKg = 0;
    let sessionHardSets = 0;
    let sessionPrs = 0;

    for (const we of s.exercises) {
      const perfSets: SetPerformance[] = we.sets.map((st) => ({
        weightKg: st.weightKg,
        reps: st.reps,
        rir: st.rir,
        isWarmup: st.isWarmup,
        isCompleted: st.isCompleted,
      }));
      const weHardSets = computeHardSetsCount(perfSets);
      sessionHardSets += weHardSets;
      sessionVolumeKg += computeSessionVolumeKg(perfSets);
      sessionPrs += we.sets.filter((st) => st.isCompleted && !st.isWarmup && st.isPr).length;

      if (sDateIso >= weekStartIso && sDateIso <= todayIso && weHardSets > 0 && we.exercise) {
        volumeInputs.push({
          primaryMuscle: we.exercise.primaryMuscle,
          secondaryMuscles: we.exercise.secondaryMuscles,
          hardSets: weHardSets,
        });
      }
    }

    sessionVolumeKg = roundTo(sessionVolumeKg, 1);

    if (sDateIso >= weekStartIso && sDateIso <= todayIso) {
      workoutsThisWeek += 1;
      hardSetsThisWeek += sessionHardSets;
      volumeKgThisWeek += sessionVolumeKg;
    }
    if (sDateIso >= thirtyDaysAgoIso && sDateIso <= todayIso) {
      prsLast30Days += sessionPrs;
    }

    if (history.length < 10) {
      history.push({
        id: s.id,
        title: s.title,
        dateIso: sDateIso,
        durationMinutes: s.durationMinutes,
        sessionRpe: s.sessionRpe,
        exerciseCount: s.exercises.length,
        hardSets: sessionHardSets,
        totalVolumeKg: sessionVolumeKg,
        prCount: sessionPrs,
      });
    }
  }

  const volumeMap = computeWeeklyMuscleVolume(volumeInputs);
  const weeklyVolume: WeeklyVolumeItem[] = MUSCLE_GROUPS.map((muscle: MuscleGroup) => ({
    muscle,
    label: MUSCLE_LABELS[muscle],
    sets: volumeMap[muscle] ?? 0,
  }))
    .filter((entry) => entry.sets > 0)
    .sort((a, b) => b.sets - a.sets);

  function getPriorForExercise(exerciseId: string | null, excludeSessionId: string) {
    if (!exerciseId) return { lastSets: [] as SetPerformance[], best1RmKg: 0 };
    let lastSets: SetPerformance[] | null = null;
    let best1RmKg = 0;

    for (const s of completedSessionRows) {
      if (s.id === excludeSessionId) continue;
      for (const we of s.exercises) {
        if (we.exerciseId !== exerciseId) continue;
        const working = we.sets.filter(
          (st) => !st.isWarmup && st.isCompleted && st.reps > 0,
        );
        if (working.length > 0 && lastSets === null) {
          lastSets = working.map((st) => ({
            weightKg: st.weightKg,
            reps: st.reps,
            rir: st.rir,
            isWarmup: false,
            isCompleted: true,
          }));
        }
        for (const st of working) {
          if (st.estimated1RmKg && st.estimated1RmKg > best1RmKg) {
            best1RmKg = st.estimated1RmKg;
          }
        }
      }
    }

    return { lastSets: lastSets ?? [], best1RmKg: roundTo(best1RmKg, 1) };
  }

  const dateSessions: WorkoutSessionView[] = dateSessionRows.map((s) => {
    let totalVolumeKg = 0;
    let hardSets = 0;
    let prCount = 0;

    const mappedExercises = s.exercises.map((we) => {
      const exMeta = we.exercise ?? (we.exerciseId ? exerciseById.get(we.exerciseId) ?? null : null);
      const perfSets: SetPerformance[] = we.sets.map((st) => ({
        weightKg: st.weightKg,
        reps: st.reps,
        rir: st.rir,
        isWarmup: st.isWarmup,
        isCompleted: st.isCompleted,
      }));
      totalVolumeKg += computeSessionVolumeKg(perfSets);
      hardSets += computeHardSetsCount(perfSets);
      prCount += we.sets.filter((st) => st.isCompleted && !st.isWarmup && st.isPr).length;

      const prior = getPriorForExercise(we.exerciseId, s.id);
      const progression = recommendNextProgression({
        lastWorkingSets: prior.lastSets,
        repMin: we.targetRepMin,
        repMax: we.targetRepMax,
        incrementKg: exMeta?.incrementKg ?? 2.5,
        targetRir: we.targetRir,
        isBodyweight: exMeta?.isBodyweight ?? false,
        readinessTier: readiness?.tier ?? null,
      });

      return {
        id: we.id,
        exerciseId: we.exerciseId,
        name: we.name,
        primaryMuscle: exMeta?.primaryMuscle ?? null,
        isBodyweight: exMeta?.isBodyweight ?? false,
        incrementKg: exMeta?.incrementKg ?? 2.5,
        defaultRestSeconds: exMeta?.defaultRestSeconds ?? 90,
        orderIndex: we.orderIndex,
        targetRepMin: we.targetRepMin,
        targetRepMax: we.targetRepMax,
        targetRir: we.targetRir,
        notes: we.notes,
        injuryCheck: checkExerciseInjurySafety(
          exMeta?.injuryFlags ?? [],
          profile.injuries,
        ),
        substitutions: exMeta ? buildSubstitutions(exMeta) : [],
        progression,
        best1RmKg: prior.best1RmKg,
        sets: we.sets.map((st) => ({
          id: st.id,
          setNumber: st.setNumber,
          weightKg: st.weightKg,
          reps: st.reps,
          rir: st.rir,
          isWarmup: st.isWarmup,
          isCompleted: st.isCompleted,
          isPr: st.isPr,
          estimated1RmKg: st.estimated1RmKg,
        })),
      };
    });

    return {
      id: s.id,
      templateId: s.templateId,
      title: s.title,
      dateIso: toIsoDateKey(s.date),
      startedAtIso: s.startedAt.toISOString(),
      completedAtIso: s.completedAt ? s.completedAt.toISOString() : null,
      durationMinutes: s.durationMinutes,
      readinessScore: s.readinessScore,
      sessionRpe: s.sessionRpe,
      notes: s.notes,
      totalVolumeKg: roundTo(totalVolumeKg, 1),
      hardSets,
      prCount,
      exercises: mappedExercises,
    };
  });

  return {
    dateIso,
    todayIso,
    profile: {
      unitSystem: profile.unitSystem,
      timezone: tz,
      equipment: profile.equipment,
      injuries: profile.injuries,
      trainingDaysPerWeek: profile.trainingDaysPerWeek,
    },
    readiness,
    stats: {
      workoutsThisWeek,
      hardSetsThisWeek,
      volumeKgThisWeek: roundTo(volumeKgThisWeek, 1),
      prsLast30Days,
    },
    exercises,
    templates,
    dateSessions,
    weeklyVolume,
    history,
  };
}
