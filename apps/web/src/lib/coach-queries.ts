import { prisma } from "@viora/db";
import { MS_PER_DAY, parseIsoDateKey } from "@viora/engine";
import { getMondayIso } from "@/lib/planner";
import {
  buildCoachQuickPrompts,
  computeAgeYearsUtc,
  parseCoachMeta,
  type CoachMessageView,
  type CoachPageData,
  type CoachSnapshot,
} from "@/lib/coach";
import { isCoachAiConfigured } from "@/lib/coach-provider";
import { getLogsPageData } from "@/lib/logging-queries";
import { getNutritionPageData } from "@/lib/nutrition-queries";
import { getWorkoutsPageData } from "@/lib/workout-queries";

export interface CoachServerContext {
  snapshot: CoachSnapshot;
  medicalNotes: string | null;
}

export async function buildCoachContext(
  userId: string,
  now: Date = new Date(),
): Promise<CoachServerContext | null> {
  const logsPromise = getLogsPageData(userId, now);
  const nutritionPromise = logsPromise.then((resolvedLogs) =>
    resolvedLogs ? getNutritionPageData(userId, undefined, now, resolvedLogs) : null,
  );
  const activePlanPromise = logsPromise.then((resolvedLogs) => {
    if (!resolvedLogs) return null;
    const planWeekStartDate = parseIsoDateKey(getMondayIso(resolvedLogs.todayIso));
    return planWeekStartDate
      ? prisma.mealPlan.findUnique({
          where: { userId_weekStart: { userId, weekStart: planWeekStartDate } },
          select: {
            entries: {
              select: {
                dayIndex: true,
                mealType: true,
                name: true,
                calories: true,
                proteinG: true,
                loggedAt: true,
              },
            },
            groceryItems: {
              select: { checked: true },
            },
          },
        })
      : null;
  });

  const [logs, nutrition, workouts, userRow, profileRow, activePlan] = await Promise.all([
    logsPromise,
    nutritionPromise,
    getWorkoutsPageData(userId, undefined, now),
    prisma.user.findUnique({
      where: { id: userId },
      select: { dateOfBirth: true },
    }),
    prisma.userProfile.findUnique({
      where: { userId },
      select: {
        dietPreference: true,
        allergies: true,
        dislikedFoods: true,
        equipment: true,
        injuries: true,
        medicalNotes: true,
        targetSleepHours: true,
      },
    }),
    activePlanPromise,
  ]);

  if (!logs || !profileRow) return null;

  const ageYears = computeAgeYearsUtc(userRow?.dateOfBirth ?? null, now);
  const isMinor = ageYears !== null && ageYears < 18;

  const todayMealsSummary: string[] = [];
  if (nutrition && nutrition.dayTotals.calories > 0) {
    const fiberPart =
      nutrition.dayTotals.fiberG !== null
        ? `, Fiber ${Math.round(nutrition.dayTotals.fiberG)}g`
        : "";
    todayMealsSummary.push(
      `Today total: ${Math.round(nutrition.dayTotals.calories)} kcal (band ${Math.round(nutrition.dayTotals.caloriesMin)}-${Math.round(nutrition.dayTotals.caloriesMax)}), P ${Math.round(nutrition.dayTotals.proteinG)}g, C ${Math.round(nutrition.dayTotals.carbsG)}g, F ${Math.round(nutrition.dayTotals.fatG)}g${fiberPart}`,
    );
  }

  const recentWorkoutsSummary = (workouts?.history ?? [])
    .slice(0, 4)
    .map(
      (h) =>
        `${h.title} (${h.dateIso}, ${h.hardSets} sets, ${Math.round(h.totalVolumeKg)} kg${h.prCount > 0 ? `, ${h.prCount} PR` : ""})`,
    );

  const weekStartIso = getMondayIso(logs.todayIso);
  const weekStartDate = parseIsoDateKey(weekStartIso);

  const todayUtcMs = parseIsoDateKey(logs.todayIso)?.getTime() ?? 0;
  const weekStartMs = weekStartDate?.getTime() ?? 0;
  const todayDayIndex = Math.max(
    0,
    Math.min(6, Math.floor((todayUtcMs - weekStartMs) / MS_PER_DAY)),
  );
  const todayPlannedMealsSummary = (activePlan?.entries ?? [])
    .filter((e) => e.dayIndex === todayDayIndex)
    .map(
      (e) =>
        `${e.mealType}: ${e.name} (${Math.round(e.calories)} kcal, ${Math.round(e.proteinG)}g P)${e.loggedAt ? " [logged]" : ""}`,
    );
  const groceriesRemainingCount = (activePlan?.groceryItems ?? []).filter(
    (g) => !g.checked,
  ).length;

  const adaptive = logs.adaptiveTdee;
  const targets = nutrition?.targets ?? null;

  const snapshot: CoachSnapshot = {
    todayIso: logs.todayIso,
    unitSystem: logs.profile.unitSystem,
    goal: logs.profile.goal,
    ageYears,
    isMinor,
    latestWeightKg: logs.weight.latestKg,
    trendWeightKg: logs.weight.latestTrendKg,
    targetWeightKg: logs.profile.targetWeightKg,
    caloriesToday: Math.round(nutrition?.dayTotals.calories ?? 0),
    caloriesTodayMin: Math.round(nutrition?.dayTotals.caloriesMin ?? 0),
    caloriesTodayMax: Math.round(nutrition?.dayTotals.caloriesMax ?? 0),
    targetCalories: targets?.calories ?? adaptive?.recommendedCalories ?? null,
    estimatedTdee: targets?.estimatedTdee ?? adaptive?.estimatedTdee ?? null,
    adaptiveConfidence: targets?.confidenceTier ?? adaptive?.confidenceTier ?? null,
    proteinTodayG: Math.round(nutrition?.dayTotals.proteinG ?? 0),
    proteinTargetG: targets?.proteinG ?? adaptive?.macros?.proteinG ?? null,
    carbsTodayG: Math.round(nutrition?.dayTotals.carbsG ?? 0),
    carbsTargetG: targets?.carbsG ?? adaptive?.macros?.carbsG ?? null,
    fatTodayG: Math.round(nutrition?.dayTotals.fatG ?? 0),
    fatTargetG: targets?.fatG ?? adaptive?.macros?.fatG ?? null,
    waterTodayMl: logs.water.todayMl,
    waterTargetMl: logs.water.targetMl,
    sleepMinutesToday: logs.sleep.todayMinutes,
    sleepTargetHours: profileRow.targetSleepHours,
    readinessScore: workouts?.readiness?.score ?? logs.readiness?.score ?? null,
    readinessTier: workouts?.readiness?.tier ?? logs.readiness?.tier ?? null,
    workoutsThisWeek: workouts?.stats.workoutsThisWeek ?? 0,
    trainingDaysGoal: workouts?.profile.trainingDaysPerWeek ?? null,
    hardSetsThisWeek: workouts?.stats.hardSetsThisWeek ?? 0,
    volumeKgThisWeek: Math.round(workouts?.stats.volumeKgThisWeek ?? 0),
    prsLast30Days: workouts?.stats.prsLast30Days ?? 0,
    topMusclesThisWeek: (workouts?.weeklyVolume ?? [])
      .slice(0, 4)
      .map((item) => ({ label: item.label, sets: item.sets })),
    dietPreference: nutrition?.profile.dietPreference ?? profileRow.dietPreference,
    allergies: nutrition?.profile.allergies ?? profileRow.allergies,
    dislikedFoods: profileRow.dislikedFoods,
    equipment: workouts?.profile.equipment ?? profileRow.equipment,
    injuries: workouts?.profile.injuries ?? profileRow.injuries,
    medicalNotesPresent: Boolean(profileRow.medicalNotes?.trim()),
    todayPlannedMealsSummary,
    groceriesRemainingCount,
    todayMealsSummary,
    recentWorkoutsSummary,
  };

  return {
    snapshot,
    medicalNotes: profileRow.medicalNotes?.trim() || null,
  };
}

export async function getCoachPageData(
  userId: string,
  now: Date = new Date(),
): Promise<CoachPageData | null> {
  const [ctx, rows] = await Promise.all([
    buildCoachContext(userId, now),
    prisma.coachMessage.findMany({
      where: { userId },
      orderBy: { createdAt: "asc" },
      take: 60,
      select: {
        id: true,
        role: true,
        content: true,
        contextNote: true,
        createdAt: true,
      },
    }),
  ]);

  if (!ctx) return null;

  const messages: CoachMessageView[] = rows.map((row) => ({
    id: row.id,
    role: row.role,
    content: row.content,
    meta: parseCoachMeta(row.contextNote),
    createdAtIso: row.createdAt.toISOString(),
  }));

  return {
    aiEnabled: isCoachAiConfigured(),
    snapshot: ctx.snapshot,
    quickPrompts: buildCoachQuickPrompts(ctx.snapshot),
    messages,
  };
}
