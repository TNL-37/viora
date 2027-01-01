import { prisma } from "@viora/db";
import { MS_PER_DAY, parseIsoDateKey, roundTo, toIsoDateKey } from "@viora/engine";
import {
  ANALYTICS_MEASUREMENT_FIELDS,
  buildCsv,
  buildDateAxis,
  computeE1rmFromSet,
  computeSimpleEmaTrend,
  type AnalyticsPageData,
  type AnalyticsRangeDays,
  type CalorieVsWeightPoint,
  type ExerciseProgressSeries,
  type ExportScope,
  type MeasurementDeltaRow,
  type MuscleVolumeSummary,
  type RecoveryTrendPoint,
} from "@/lib/analytics";
import { getIsoDateInTimezone } from "@/lib/logging";
import { getLogsPageData } from "@/lib/logging-queries";
import { parseIngredientsJson } from "@/lib/planner";
import { MUSCLE_LABELS, computeCheckInReadiness, type MuscleGroup } from "@/lib/workouts";

function averageOf(values: number[]): number | null {
  if (values.length === 0) return null;
  return values.reduce((a, b) => a + b, 0) / values.length;
}

export async function getAnalyticsPageData(
  userId: string,
  rangeDays: AnalyticsRangeDays = 30,
  now: Date = new Date(),
): Promise<AnalyticsPageData | null> {
  const [logs, profileRow] = await Promise.all([
    getLogsPageData(userId, now),
    prisma.userProfile.findUnique({
      where: { userId },
      select: {
        targetSleepHours: true,
        customWaterMl: true,
      },
    }),
  ]);

  if (!logs || !profileRow) return null;

  const tz = logs.profile.timezone;
  const todayIso = logs.todayIso;
  const axis = buildDateAxis(todayIso, rangeDays);
  const startIso = axis[0] ?? todayIso;
  const startUtc = parseIsoDateKey(startIso) ?? new Date(now.getTime() - rangeDays * MS_PER_DAY);
  // Look back slightly earlier so EMA weight trend warms up cleanly at the left edge.
  const weightWarmupUtc = new Date(startUtc.getTime() - 21 * MS_PER_DAY);

  const [
    weightRows,
    waterRows,
    sleepRows,
    checkInRows,
    measurementRows,
    mealRows,
    workoutRows,
  ] = await Promise.all([
    prisma.weightLog.findMany({
      where: { userId, loggedAt: { gte: weightWarmupUtc } },
      orderBy: { loggedAt: "asc" },
      select: { weightKg: true, loggedAt: true },
      take: 1000,
    }),
    prisma.waterLog.findMany({
      where: { userId, loggedAt: { gte: new Date(startUtc.getTime() - MS_PER_DAY) } },
      select: { amountMl: true, loggedAt: true },
      take: 4000,
    }),
    prisma.sleepLog.findMany({
      where: { userId, date: { gte: startUtc } },
      select: { date: true, durationMinutes: true, quality: true },
      take: 600,
    }),
    prisma.dailyCheckIn.findMany({
      where: { userId, date: { gte: startUtc } },
      select: { date: true, energy: true, soreness: true, stress: true },
      take: 600,
    }),
    prisma.bodyMeasurement.findMany({
      where: { userId, measuredAt: { gte: new Date(startUtc.getTime() - MS_PER_DAY) } },
      orderBy: { measuredAt: "asc" },
      take: 400,
    }),
    prisma.mealLog.findMany({
      where: { userId, date: { gte: startUtc } },
      select: {
        date: true,
        items: {
          select: {
            calories: true,
            proteinG: true,
            carbsG: true,
            fatG: true,
          },
        },
      },
      take: 2000,
    }),
    prisma.workoutSession.findMany({
      where: { userId, date: { gte: startUtc }, completedAt: { not: null } },
      orderBy: { date: "asc" },
      select: {
        date: true,
        exercises: {
          select: {
            exerciseId: true,
            name: true,
            exercise: {
              select: { primaryMuscle: true },
            },
            sets: {
              where: { isCompleted: true },
              select: {
                weightKg: true,
                reps: true,
                isWarmup: true,
                isPr: true,
                estimated1RmKg: true,
              },
            },
          },
        },
      },
      take: 400,
    }),
  ]);

  const adaptive = logs.adaptiveTdee;
  const energy = logs.energyPlan;
  const targetCalories =
    adaptive && adaptive.confidenceTier !== "NONE"
      ? Math.round(adaptive.recommendedCalories)
      : energy
        ? Math.round(energy.targetCalories)
        : null;
  const estimatedTdee = adaptive ? Math.round(adaptive.estimatedTdee) : null;
  const proteinTargetG =
    adaptive?.macros?.proteinG !== undefined
      ? Math.round(adaptive.macros.proteinG)
      : energy
        ? Math.round(energy.proteinG)
        : null;
  const carbsTargetG =
    adaptive?.macros?.carbsG !== undefined
      ? Math.round(adaptive.macros.carbsG)
      : energy
        ? Math.round(energy.carbsG)
        : null;
  const fatTargetG =
    adaptive?.macros?.fatG !== undefined
      ? Math.round(adaptive.macros.fatG)
      : energy
        ? Math.round(energy.fatG)
        : null;
  const waterTargetMl = profileRow.customWaterMl ?? logs.water.targetMl;
  const targetSleepHours = profileRow.targetSleepHours ?? 8;

  // Weight aggregation (average multiple weigh-ins on same local day)
  const weightBuckets = new Map<string, number[]>();
  for (const row of weightRows) {
    const d = getIsoDateInTimezone(row.loggedAt, tz);
    const list = weightBuckets.get(d) ?? [];
    list.push(row.weightKg);
    weightBuckets.set(d, list);
  }
  const dailyWeightsAsc = Array.from(weightBuckets.entries())
    .sort((a, b) => a[0].localeCompare(b[0]))
    .map(([date, vals]) => ({
      date,
      weightKg: roundTo(vals.reduce((s, v) => s + v, 0) / vals.length, 2),
    }));
  const weightByDate = new Map(dailyWeightsAsc.map((w) => [w.date, w.weightKg]));
  const trendByDate = computeSimpleEmaTrend(dailyWeightsAsc, 0.25);

  // Meals aggregation
  const mealByDate = new Map<
    string,
    { calories: number; proteinG: number; carbsG: number; fatG: number }
  >();
  for (const meal of mealRows) {
    const d = toIsoDateKey(meal.date);
    if (d < startIso || d > todayIso) continue;
    const acc = mealByDate.get(d) ?? { calories: 0, proteinG: 0, carbsG: 0, fatG: 0 };
    for (const item of meal.items) {
      acc.calories += item.calories;
      acc.proteinG += item.proteinG;
      acc.carbsG += item.carbsG;
      acc.fatG += item.fatG;
    }
    mealByDate.set(d, acc);
  }

  // Water aggregation
  const waterByDate = new Map<string, number>();
  for (const row of waterRows) {
    const d = getIsoDateInTimezone(row.loggedAt, tz);
    if (d < startIso || d > todayIso) continue;
    waterByDate.set(d, (waterByDate.get(d) ?? 0) + row.amountMl);
  }

  // Sleep aggregation
  const sleepByDate = new Map<string, { minutes: number; qualities: number[] }>();
  for (const row of sleepRows) {
    const d = toIsoDateKey(row.date);
    if (d < startIso || d > todayIso) continue;
    const acc = sleepByDate.get(d) ?? { minutes: 0, qualities: [] };
    acc.minutes += row.durationMinutes;
    if (row.quality !== null) acc.qualities.push(row.quality);
    sleepByDate.set(d, acc);
  }

  // Check-ins (uses shared computeCheckInReadiness so /analytics matches /workouts & /dashboard)
  const readinessByDate = new Map<string, number>();
  for (const row of checkInRows) {
    const d = toIsoDateKey(row.date);
    if (d < startIso || d > todayIso) continue;
    const sleepMins = sleepByDate.get(d)?.minutes ?? 0;
    const summary = computeCheckInReadiness(row, sleepMins);
    if (summary) readinessByDate.set(d, summary.score);
  }

  // Build daily series & recovery series
  let lastTrend: number | null = null;
  for (const entry of dailyWeightsAsc) {
    if (entry.date < startIso) {
      lastTrend = trendByDate.get(entry.date) ?? lastTrend;
    }
  }

  const dailySeries: CalorieVsWeightPoint[] = [];
  const recoverySeries: RecoveryTrendPoint[] = [];

  for (const date of axis) {
    const meal = mealByDate.get(date);
    const wt = weightByDate.get(date) ?? null;
    const tr = trendByDate.get(date) ?? null;
    if (tr !== null) lastTrend = tr;

    dailySeries.push({
      date,
      calories: meal && meal.calories > 0 ? Math.round(meal.calories) : null,
      targetCalories,
      weightKg: wt,
      trendWeightKg: wt !== null ? tr : lastTrend,
      proteinG: meal && meal.calories > 0 ? Math.round(meal.proteinG) : null,
      carbsG: meal && meal.calories > 0 ? Math.round(meal.carbsG) : null,
      fatG: meal && meal.calories > 0 ? Math.round(meal.fatG) : null,
    });

    const sl = sleepByDate.get(date);
    const wtMl = waterByDate.get(date) ?? null;
    recoverySeries.push({
      date,
      sleepHours: sl && sl.minutes > 0 ? roundTo(sl.minutes / 60, 1) : null,
      sleepQuality: sl && sl.qualities.length > 0 ? roundTo(averageOf(sl.qualities) ?? 0, 1) : null,
      waterMl: wtMl !== null && wtMl > 0 ? Math.round(wtMl) : null,
      waterTargetMl,
      readinessScore: readinessByDate.get(date) ?? null,
    });
  }

  // Workout progression & muscle volume
  let totalHardSets = 0;
  let totalVolumeKg = 0;
  let totalPrs = 0;
  const muscleBuckets = new Map<string, { hardSets: number; volumeKg: number }>();
  const exerciseBuckets = new Map<
    string,
    {
      name: string;
      primaryMuscle: string;
      byDate: Map<string, { e1rmKg: number; topSetWeightKg: number; topSetReps: number; volumeKg: number }>;
    }
  >();

  for (const session of workoutRows) {
    const d = toIsoDateKey(session.date);
    if (d < startIso || d > todayIso) continue;

    for (const ex of session.exercises) {
      const muscleKey = ex.exercise?.primaryMuscle ?? "OTHER";
      const exKey = ex.exerciseId ?? ex.name.trim().toLowerCase();

      let exBestE1rm = 0;
      let exTopWeight = 0;
      let exTopReps = 0;
      let exSessionVol = 0;
      let hasWorkingSet = false;

      for (const s of ex.sets) {
        if (s.isWarmup) continue;
        hasWorkingSet = true;
        const setVol = s.weightKg > 0 && s.reps > 0 ? s.weightKg * s.reps : 0;
        totalHardSets += 1;
        totalVolumeKg += setVol;
        exSessionVol += setVol;
        if (s.isPr) totalPrs += 1;

        const mAcc = muscleBuckets.get(muscleKey) ?? { hardSets: 0, volumeKg: 0 };
        mAcc.hardSets += 1;
        mAcc.volumeKg += setVol;
        muscleBuckets.set(muscleKey, mAcc);

        const e1rm = computeE1rmFromSet(s.weightKg, s.reps, s.estimated1RmKg);
        if (e1rm !== null && e1rm > exBestE1rm) {
          exBestE1rm = e1rm;
          exTopWeight = s.weightKg;
          exTopReps = s.reps;
        }
      }

      if (hasWorkingSet && exBestE1rm > 0) {
        const exEntry = exerciseBuckets.get(exKey) ?? {
          name: ex.name,
          primaryMuscle: muscleKey,
          byDate: new Map(),
        };
        const prev = exEntry.byDate.get(d);
        if (!prev || exBestE1rm >= prev.e1rmKg) {
          exEntry.byDate.set(d, {
            e1rmKg: roundTo(exBestE1rm, 1),
            topSetWeightKg: roundTo(exTopWeight, 1),
            topSetReps: exTopReps,
            volumeKg: Math.round((prev?.volumeKg ?? 0) + exSessionVol),
          });
        } else {
          exEntry.byDate.set(d, { ...prev, volumeKg: Math.round(prev.volumeKg + exSessionVol) });
        }
        exerciseBuckets.set(exKey, exEntry);
      }
    }
  }

  const exerciseSeries: ExerciseProgressSeries[] = Array.from(exerciseBuckets.entries())
    .map(([exerciseKey, data]) => {
      const points = Array.from(data.byDate.entries())
        .sort((a, b) => a[0].localeCompare(b[0]))
        .map(([date, pt]) => ({ date, ...pt }));
      const first = points[0]?.e1rmKg ?? 0;
      const last = points[points.length - 1]?.e1rmKg ?? 0;
      const best = points.reduce((m, p) => Math.max(m, p.e1rmKg), 0);
      const label = MUSCLE_LABELS[data.primaryMuscle as MuscleGroup] ?? data.primaryMuscle;
      return {
        exerciseKey,
        name: data.name,
        primaryMuscle: label,
        sessionCount: points.length,
        latestE1rmKg: roundTo(last, 1),
        bestE1rmKg: roundTo(best, 1),
        changeKg: roundTo(last - first, 1),
        points,
      };
    })
    .filter((s) => s.points.length >= 1)
    .sort((a, b) => b.sessionCount - a.sessionCount || b.bestE1rmKg - a.bestE1rmKg)
    .slice(0, 12);

  const muscleVolume: MuscleVolumeSummary[] = Array.from(muscleBuckets.entries())
    .map(([muscle, stats]) => ({
      muscle,
      label: MUSCLE_LABELS[muscle as MuscleGroup] ?? muscle,
      hardSets: stats.hardSets,
      volumeKg: Math.round(stats.volumeKg),
      pctOfTotal: totalHardSets > 0 ? roundTo((stats.hardSets / totalHardSets) * 100, 1) : 0,
    }))
    .sort((a, b) => b.hardSets - a.hardSets);

  // Measurements deltas within window
  const filteredMeasurements = measurementRows.filter((m) => {
    const d = getIsoDateInTimezone(m.measuredAt, tz);
    return d >= startIso && d <= todayIso;
  });

  const measurementDeltas: MeasurementDeltaRow[] = [];
  for (const field of ANALYTICS_MEASUREMENT_FIELDS) {
    const samples: Array<{ date: string; val: number }> = [];
    for (const row of filteredMeasurements) {
      const val = row[field.key];
      if (typeof val === "number" && Number.isFinite(val)) {
        samples.push({ date: getIsoDateInTimezone(row.measuredAt, tz), val });
      }
    }
    if (samples.length === 0) continue;
    const first = samples[0]!;
    const last = samples[samples.length - 1]!;
    measurementDeltas.push({
      key: field.key,
      label: field.label,
      earliestDate: first.date,
      earliestCm: roundTo(first.val, 1),
      latestDate: last.date,
      latestCm: roundTo(last.val, 1),
      deltaCm: roundTo(last.val - first.val, 1),
      sampleCount: samples.length,
    });
  }

  // Summary KPIs
  const loggedCalDays = dailySeries.filter((p) => p.calories !== null);
  const avgCaloriesVal = averageOf(loggedCalDays.map((p) => p.calories as number));
  const calorieOnTargetDays =
    targetCalories !== null
      ? loggedCalDays.filter(
          (p) => p.calories !== null && Math.abs(p.calories - targetCalories) <= Math.max(150, targetCalories * 0.1),
        ).length
      : 0;
  const avgProteinVal = averageOf(loggedCalDays.map((p) => p.proteinG ?? 0));
  const avgCarbsVal = averageOf(loggedCalDays.map((p) => p.carbsG ?? 0));
  const avgFatVal = averageOf(loggedCalDays.map((p) => p.fatG ?? 0));

  const sleepLogged = recoverySeries.filter((p) => p.sleepHours !== null);
  const waterLogged = recoverySeries.filter((p) => p.waterMl !== null);
  const readinessLogged = recoverySeries.filter((p) => p.readinessScore !== null);

  const inWindowWeights = dailySeries.filter((p) => p.trendWeightKg !== null);
  const weightDeltaKg =
    inWindowWeights.length >= 2
      ? roundTo(
          (inWindowWeights[inWindowWeights.length - 1]!.trendWeightKg as number) -
            (inWindowWeights[0]!.trendWeightKg as number),
          2,
        )
      : null;

  return {
    todayIso,
    rangeDays,
    unitSystem: logs.profile.unitSystem,
    goal: logs.profile.goal,
    targetWeightKg: logs.profile.targetWeightKg,
    targetSleepHours,
    waterTargetMl,
    summary: {
      avgCalories: avgCaloriesVal !== null ? Math.round(avgCaloriesVal) : null,
      calorieLoggedDays: loggedCalDays.length,
      calorieOnTargetDays,
      avgProteinG: avgProteinVal !== null ? Math.round(avgProteinVal) : null,
      avgCarbsG: avgCarbsVal !== null ? Math.round(avgCarbsVal) : null,
      avgFatG: avgFatVal !== null ? Math.round(avgFatVal) : null,
      avgSleepHours:
        sleepLogged.length > 0
          ? roundTo(averageOf(sleepLogged.map((p) => p.sleepHours as number)) ?? 0, 1)
          : null,
      sleepLoggedDays: sleepLogged.length,
      avgWaterMl:
        waterLogged.length > 0
          ? Math.round(averageOf(waterLogged.map((p) => p.waterMl as number)) ?? 0)
          : null,
      waterTargetDays: waterLogged.filter((p) => (p.waterMl ?? 0) >= waterTargetMl).length,
      waterLoggedDays: waterLogged.length,
      avgReadiness:
        readinessLogged.length > 0
          ? Math.round(averageOf(readinessLogged.map((p) => p.readinessScore as number)) ?? 0)
          : null,
      latestWeightKg: logs.weight.latestKg,
      latestTrendWeightKg: logs.weight.latestTrendKg,
      weightDeltaKg,
      totalWorkouts: workoutRows.filter((w) => {
        const d = toIsoDateKey(w.date);
        return d >= startIso && d <= todayIso;
      }).length,
      totalHardSets,
      totalVolumeKg: Math.round(totalVolumeKg),
      totalPrs,
      estimatedTdee,
      targetCalories,
      proteinTargetG,
      carbsTargetG,
      fatTargetG,
    },
    dailySeries,
    recoverySeries,
    exerciseSeries,
    muscleVolume,
    measurementDeltas,
  };
}

/**
 * Generates strictly allow-listed user exports (no credentials/tokens/sessions).
 */
export async function buildUserExportJson(userId: string, scope: ExportScope) {
  const [user, profile, weights, measurements, meals, workouts, water, sleep, checkIns, mealPlans, coachMessages] =
    await Promise.all([
      prisma.user.findUnique({
        where: { id: userId },
        select: { name: true, username: true, email: true, dateOfBirth: true, createdAt: true },
      }),
      prisma.userProfile.findUnique({
        where: { userId },
        select: {
          sex: true,
          unitSystem: true,
          timezone: true,
          heightCm: true,
          startingWeightKg: true,
          targetWeightKg: true,
          activityLevel: true,
          goal: true,
          weeklyRateKg: true,
          dietPreference: true,
          allergies: true,
          dislikedFoods: true,
          cuisinePreferences: true,
          equipment: true,
          injuries: true,
          targetSleepHours: true,
          customWaterMl: true,
        },
      }),
      scope === "all" || scope === "weight"
        ? prisma.weightLog.findMany({
            where: { userId },
            orderBy: { loggedAt: "asc" },
            select: { loggedAt: true, weightKg: true, note: true },
          })
        : Promise.resolve([]),
      scope === "all" || scope === "measurements"
        ? prisma.bodyMeasurement.findMany({
            where: { userId },
            orderBy: { measuredAt: "asc" },
            select: {
              measuredAt: true,
              waistCm: true,
              neckCm: true,
              hipCm: true,
              chestCm: true,
              shouldersCm: true,
              leftArmCm: true,
              rightArmCm: true,
              leftForearmCm: true,
              rightForearmCm: true,
              leftThighCm: true,
              rightThighCm: true,
              leftCalfCm: true,
              rightCalfCm: true,
            },
          })
        : Promise.resolve([]),
      scope === "all" || scope === "nutrition"
        ? prisma.mealLog.findMany({
            where: { userId },
            orderBy: [{ date: "asc" }, { loggedAt: "asc" }],
            select: {
              date: true,
              mealType: true,
              note: true,
              items: {
                select: {
                  name: true,
                  servingLabel: true,
                  servings: true,
                  grams: true,
                  calories: true,
                  proteinG: true,
                  carbsG: true,
                  fatG: true,
                  fiberG: true,
                  confidence: true,
                  uncertaintyPct: true,
                },
              },
            },
          })
        : Promise.resolve([]),
      scope === "all" || scope === "workouts"
        ? prisma.workoutSession.findMany({
            where: { userId },
            orderBy: { date: "asc" },
            select: {
              title: true,
              date: true,
              durationMinutes: true,
              readinessScore: true,
              sessionRpe: true,
              notes: true,
              exercises: {
                orderBy: { orderIndex: "asc" },
                select: {
                  name: true,
                  sets: {
                    orderBy: { setNumber: "asc" },
                    select: {
                      setNumber: true,
                      weightKg: true,
                      reps: true,
                      rir: true,
                      isWarmup: true,
                      isCompleted: true,
                      isPr: true,
                      estimated1RmKg: true,
                    },
                  },
                },
              },
            },
          })
        : Promise.resolve([]),
      scope === "all" || scope === "recovery"
        ? prisma.waterLog.findMany({
            where: { userId },
            orderBy: { loggedAt: "asc" },
            select: { loggedAt: true, amountMl: true },
          })
        : Promise.resolve([]),
      scope === "all" || scope === "recovery"
        ? prisma.sleepLog.findMany({
            where: { userId },
            orderBy: { date: "asc" },
            select: { date: true, durationMinutes: true, quality: true },
          })
        : Promise.resolve([]),
      scope === "all" || scope === "recovery"
        ? prisma.dailyCheckIn.findMany({
            where: { userId },
            orderBy: { date: "asc" },
            select: { date: true, energy: true, soreness: true, stress: true, note: true },
          })
        : Promise.resolve([]),
      scope === "all"
        ? prisma.mealPlan.findMany({
            where: { userId },
            orderBy: { weekStart: "asc" },
            select: {
              weekStart: true,
              targetCalories: true,
              targetProteinG: true,
              targetCarbsG: true,
              targetFatG: true,
              dietPreference: true,
              summary: true,
              model: true,
              createdAt: true,
              updatedAt: true,
              entries: {
                orderBy: [{ dayIndex: "asc" }, { mealType: "asc" }],
                select: {
                  dayIndex: true,
                  mealType: true,
                  name: true,
                  cuisineRegion: true,
                  cookMinutes: true,
                  servingLabel: true,
                  servingGrams: true,
                  calories: true,
                  proteinG: true,
                  carbsG: true,
                  fatG: true,
                  fiberG: true,
                  dietType: true,
                  allergens: true,
                  ingredientsJson: true,
                  notes: true,
                  loggedAt: true,
                },
              },
              groceryItems: {
                orderBy: [{ category: "asc" }, { name: "asc" }],
                select: {
                  name: true,
                  quantityLabel: true,
                  category: true,
                  checked: true,
                  isCustom: true,
                },
              },
            },
          })
        : Promise.resolve([]),
      scope === "all"
        ? prisma.coachMessage.findMany({
            where: { userId },
            orderBy: { createdAt: "asc" },
            select: {
              role: true,
              content: true,
              contextNote: true,
              createdAt: true,
            },
          })
        : Promise.resolve([]),
    ]);

  return {
    exportedAt: new Date().toISOString(),
    app: "VIORA",
    scope,
    account: user,
    profile,
    weights,
    measurements,
    meals: meals.map((m) => ({ ...m, date: toIsoDateKey(m.date) })),
    workouts: workouts.map((w) => ({ ...w, date: toIsoDateKey(w.date) })),
    water,
    sleep: sleep.map((s) => ({ ...s, date: toIsoDateKey(s.date) })),
    checkIns: checkIns.map((c) => ({ ...c, date: toIsoDateKey(c.date) })),
    mealPlans: mealPlans.map((plan) => ({
      weekStart: toIsoDateKey(plan.weekStart),
      targetCalories: plan.targetCalories,
      targetProteinG: plan.targetProteinG,
      targetCarbsG: plan.targetCarbsG,
      targetFatG: plan.targetFatG,
      dietPreference: plan.dietPreference,
      summary: plan.summary,
      model: plan.model,
      createdAt: plan.createdAt.toISOString(),
      updatedAt: plan.updatedAt.toISOString(),
      entries: plan.entries.map((e) => ({
        dayIndex: e.dayIndex,
        mealType: e.mealType,
        name: e.name,
        cuisineRegion: e.cuisineRegion,
        cookMinutes: e.cookMinutes,
        servingLabel: e.servingLabel,
        servingGrams: e.servingGrams,
        calories: e.calories,
        proteinG: e.proteinG,
        carbsG: e.carbsG,
        fatG: e.fatG,
        fiberG: e.fiberG,
        dietType: e.dietType,
        allergens: e.allergens,
        ingredients: parseIngredientsJson(e.ingredientsJson),
        notes: e.notes,
        loggedAt: e.loggedAt ? e.loggedAt.toISOString() : null,
      })),
      groceryItems: plan.groceryItems,
    })),
    coachMessages: coachMessages.map((m) => ({
      role: m.role,
      content: m.content,
      contextNote: m.contextNote,
      createdAt: m.createdAt.toISOString(),
    })),
  };
}

export async function buildUserExportCsv(userId: string, scope: Exclude<ExportScope, "all">): Promise<string> {
  if (scope === "weight") {
    const rows = await prisma.weightLog.findMany({
      where: { userId },
      orderBy: { loggedAt: "asc" },
      select: { loggedAt: true, weightKg: true, note: true },
    });
    return buildCsv(
      ["logged_at_iso", "weight_kg", "note"],
      rows.map((r) => [r.loggedAt.toISOString(), r.weightKg, r.note ?? ""]),
    );
  }

  if (scope === "measurements") {
    const rows = await prisma.bodyMeasurement.findMany({
      where: { userId },
      orderBy: { measuredAt: "asc" },
    });
    return buildCsv(
      ["measured_at_iso", ...ANALYTICS_MEASUREMENT_FIELDS.map((f) => f.label)],
      rows.map((r) => [r.measuredAt.toISOString(), ...ANALYTICS_MEASUREMENT_FIELDS.map((f) => r[f.key])]),
    );
  }

  if (scope === "nutrition") {
    const rows = await prisma.mealLog.findMany({
      where: { userId },
      orderBy: [{ date: "asc" }, { loggedAt: "asc" }],
      select: {
        date: true,
        mealType: true,
        items: {
          select: {
            name: true,
            servingLabel: true,
            servings: true,
            grams: true,
            calories: true,
            proteinG: true,
            carbsG: true,
            fatG: true,
            fiberG: true,
            confidence: true,
            uncertaintyPct: true,
          },
        },
      },
    });
    const csvRows: Array<Array<string | number | null>> = [];
    for (const meal of rows) {
      const dateStr = toIsoDateKey(meal.date);
      for (const item of meal.items) {
        csvRows.push([
          dateStr,
          meal.mealType,
          item.name,
          item.servingLabel,
          item.servings,
          item.grams,
          item.calories,
          item.proteinG,
          item.carbsG,
          item.fatG,
          item.fiberG,
          item.confidence,
          item.uncertaintyPct,
        ]);
      }
    }
    return buildCsv(
      [
        "date",
        "meal_type",
        "item_name",
        "serving_label",
        "servings",
        "grams",
        "calories",
        "protein_g",
        "carbs_g",
        "fat_g",
        "fiber_g",
        "confidence",
        "uncertainty_pct",
      ],
      csvRows,
    );
  }

  if (scope === "workouts") {
    const rows = await prisma.workoutSession.findMany({
      where: { userId },
      orderBy: { date: "asc" },
      select: {
        title: true,
        date: true,
        sessionRpe: true,
        exercises: {
          orderBy: { orderIndex: "asc" },
          select: {
            name: true,
            sets: {
              orderBy: { setNumber: "asc" },
              select: {
                setNumber: true,
                weightKg: true,
                reps: true,
                rir: true,
                isWarmup: true,
                isCompleted: true,
                isPr: true,
                estimated1RmKg: true,
              },
            },
          },
        },
      },
    });
    const csvRows: Array<Array<string | number | boolean | null>> = [];
    for (const s of rows) {
      const d = toIsoDateKey(s.date);
      for (const ex of s.exercises) {
        for (const set of ex.sets) {
          csvRows.push([
            d,
            s.title,
            s.sessionRpe,
            ex.name,
            set.setNumber,
            set.weightKg,
            set.reps,
            set.rir,
            set.isWarmup,
            set.isCompleted,
            set.isPr,
            set.estimated1RmKg,
          ]);
        }
      }
    }
    return buildCsv(
      [
        "date",
        "session_title",
        "session_rpe",
        "exercise",
        "set_number",
        "weight_kg",
        "reps",
        "rir",
        "is_warmup",
        "is_completed",
        "is_pr",
        "estimated_1rm_kg",
      ],
      csvRows,
    );
  }

  // recovery
  const [water, sleep, checkIns] = await Promise.all([
    prisma.waterLog.findMany({ where: { userId }, orderBy: { loggedAt: "asc" }, select: { loggedAt: true, amountMl: true } }),
    prisma.sleepLog.findMany({ where: { userId }, orderBy: { date: "asc" }, select: { date: true, durationMinutes: true, quality: true } }),
    prisma.dailyCheckIn.findMany({ where: { userId }, orderBy: { date: "asc" }, select: { date: true, energy: true, soreness: true, stress: true, note: true } }),
  ]);
  const csvRows: Array<Array<string | number | null>> = [];
  for (const w of water) {
    csvRows.push(["WATER", w.loggedAt.toISOString(), w.amountMl, null, null, null, null, ""]);
  }
  for (const s of sleep) {
    csvRows.push(["SLEEP", toIsoDateKey(s.date), s.durationMinutes, s.quality, null, null, null, ""]);
  }
  for (const c of checkIns) {
    csvRows.push(["CHECK_IN", toIsoDateKey(c.date), null, null, c.energy, c.soreness, c.stress, c.note ?? ""]);
  }
  return buildCsv(
    ["type", "date_or_timestamp", "amount_or_minutes", "sleep_quality", "energy", "soreness", "stress", "note"],
    csvRows,
  );
}
